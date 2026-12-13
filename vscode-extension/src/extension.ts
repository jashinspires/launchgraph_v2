import * as vscode from "vscode";

class LaunchGraphSidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "launchgraph.sidebarView";
  private _view?: vscode.WebviewView;

  constructor(private readonly _extensionUri: vscode.Uri) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this._view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    const config = vscode.workspace.getConfiguration("launchgraph");
    const serverUrl = config.get<string>("serverUrl") || "http://localhost:3000";
    const workspaceId =
      config.get<string>("workspaceId") || "11111111-1111-1111-1111-111111111111";

    webviewView.webview.html = this._getHtml(serverUrl, workspaceId);

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      if (msg.type === "scanActiveEditor") {
        await this.scanActiveEditor();
      } else if (msg.type === "queryMemory") {
        await this.queryMemory();
      }
    });
  }

  public async scanActiveEditor(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    const content = editor ? editor.document.getText() : "";
    const fileName = editor ? editor.document.fileName : "PR Draft";
    const config = vscode.workspace.getConfiguration("launchgraph");
    const serverUrl = config.get<string>("serverUrl") || "http://localhost:3000";

    try {
      const response = await fetch(`${serverUrl}/api/preflight/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: fileName.split(/[\\/]/).pop() || "Active Editor Buffer",
          body: content,
          source_type: "GITHUB",
        }),
      });
      const report = await response.json();
      this._view?.webview.postMessage({ type: "preflightResult", report });
    } catch (err) {
      vscode.window.showErrorMessage(
        `LaunchGraph scan failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  public async queryMemory(): Promise<void> {
    const query = await vscode.window.showInputBox({
      prompt: "Search LaunchGraph Mem0 long-term launch memory",
      placeHolder: "e.g., SAML2 SSO, webhook HMAC audit export...",
    });
    if (!query || !query.trim()) return;

    const config = vscode.workspace.getConfiguration("launchgraph");
    const serverUrl = config.get<string>("serverUrl") || "http://localhost:3000";
    try {
      const response = await fetch(
        `${serverUrl}/api/mem0/search?q=${encodeURIComponent(query.trim())}&limit=5`
      );
      const data = await response.json();
      this._view?.webview.postMessage({ type: "mem0Result", data });
    } catch (err) {
      vscode.window.showErrorMessage(
        `LaunchGraph Mem0 search failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  public refresh(): void {
    this._view?.webview.postMessage({ type: "refreshAll" });
  }

  private _getHtml(serverUrl: string, workspaceId: string): string {
    const safeUrl = serverUrl.replace(/[<>"']/g, "");
    const safeWs = workspaceId.replace(/[<>"']/g, "").slice(0, 8);
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 12px; margin: 0; font-size: 13px; }
    button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; width: 100%; margin-bottom: 8px; }
    button:hover { background: var(--vscode-button-hoverBackground); }
    .section { border-top: 1px solid var(--vscode-panel-border); padding-top: 10px; margin-top: 10px; white-space: pre-wrap; }
    .mono { font-family: var(--vscode-editor-font-family); font-size: 12px; }
  </style>
</head>
<body>
  <strong>LaunchGraph Sidebar</strong>
  <p class="mono">API: ${safeUrl}<br/>Workspace: ${safeWs}...</p>
  <button id="scanBtn">Scan Active Editor (Pre-Flight)</button>
  <button id="refreshBtn">Refresh Review &amp; Launches</button>
  <button id="memBtn">Search Mem0 Launch Memory</button>
  <div id="output" class="section">Open the Workbench view or run a pre-flight scan.</div>
  <script>
    const vscode = acquireVsCodeApi();
    document.getElementById("scanBtn").addEventListener("click", () => {
      vscode.postMessage({ type: "scanActiveEditor" });
    });
    document.getElementById("memBtn").addEventListener("click", () => {
      vscode.postMessage({ type: "queryMemory" });
    });
    document.getElementById("refreshBtn").addEventListener("click", async () => {
      const [candRes, launchRes] = await Promise.all([
        fetch("${safeUrl}/api/candidates"),
        fetch("${safeUrl}/api/launches")
      ]);
      const cands = await candRes.json();
      const launches = await launchRes.json();
      document.getElementById("output").innerText =
        "Review Queue: " + (cands.count ?? 0) +
        "\\nFinalized Records: " + ((launches.records && launches.records.length) ?? 0);
    });
    window.addEventListener("message", (event) => {
      if (event.data.type === "preflightResult") {
        const r = event.data.report;
        document.getElementById("output").innerText =
          "Ready: " + r.ready_for_push + "\\nRedactions: " + r.secrets.redaction_count +
          "\\nAnchor: " + r.references.predicted_anchor_ref;
      } else if (event.data.type === "mem0Result") {
        const d = event.data.data;
        const lines = (d.results || []).map((h) => h.anchor_ref + " (" + h.tier + "): " + h.title);
        document.getElementById("output").innerText =
          "Mem0 hits (" + (d.latency_ms ?? 0) + "ms):\\n" + (lines.length ? lines.join("\\n") : "No matching past launches.");
      }
    });
  </script>
</body>
</html>`;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new LaunchGraphSidebarProvider(context.extensionUri);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      LaunchGraphSidebarProvider.viewType,
      provider
    ),
    vscode.commands.registerCommand("launchgraph.runPreflight", () =>
      provider.scanActiveEditor()
    ),
    vscode.commands.registerCommand("launchgraph.refresh", () =>
      provider.refresh()
    ),
    vscode.commands.registerCommand("launchgraph.queryMemory", () =>
      provider.queryMemory()
    )
  );
}

export function deactivate(): void {}
