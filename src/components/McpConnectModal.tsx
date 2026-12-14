import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Plug,
  RefreshCw,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';

interface McpInfoResponse {
  serverInfo: {
    name: string;
    version: string;
    title: string;
    description: string;
  };
  protocolVersion: string;
  endpointPath: string;
  transport: string;
  authProtected: boolean;
  tools: Array<{ name: string; description: string }>;
}

interface McpConnectModalProps {
  open: boolean;
  onClose: () => void;
  onSyncWorkspaceProjects: () => Promise<number>;
}

type ClientTab = 'claude' | 'chatgpt' | 'desktop';

export const McpConnectModal: React.FC<McpConnectModalProps> = ({
  open,
  onClose,
  onSyncWorkspaceProjects,
}) => {
  const [info, setInfo] = useState<McpInfoResponse | null>(null);
  const [clientTab, setClientTab] = useState<ClientTab>('claude');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    summary: string;
    detail?: string;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncSummary, setSyncSummary] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const isPrivatePreviewHost =
    typeof window !== 'undefined' && /^ais-(dev|pre)-/i.test(window.location.hostname);
  const mcpUrl = `${origin}/api/mcp`;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch('/api/mcp/info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: McpInfoResponse | null) => {
        if (!cancelled && data) setInfo(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const desktopConfigJson = JSON.stringify(
    {
      mcpServers: {
        'shortcraft-studio': {
          command: 'npx',
          args: ['-y', 'mcp-remote', mcpUrl],
        },
      },
    },
    null,
    2
  );

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownloadConfig = () => {
    const blob = new Blob([desktopConfigJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shortcraft-mcp-config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTestHandshake = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const initRes = await fetch('/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'shortcraft-studio-tester', version: '1.0.0' },
          },
        }),
      });
      if (initRes.status === 401) {
        setTestResult({
          ok: false,
          summary: 'Protected by MCP_AUTH_TOKEN',
          detail:
            'Your server requires a Bearer token (configured in Settings > Secrets). Pass Authorization: Bearer <MCP_AUTH_TOKEN> in Claude or ChatGPT.',
        });
        return;
      }
      const initJson = (await initRes.json()) as {
        result?: { protocolVersion?: string; serverInfo?: { name?: string; version?: string } };
        error?: { message?: string };
      };
      if (!initRes.ok || initJson.error) {
        throw new Error(initJson.error?.message || 'MCP initialize failed.');
      }

      const listRes = await fetch('/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        }),
      });
      const listJson = (await listRes.json()) as {
        result?: { tools?: Array<{ name: string }> };
      };
      const count = listJson.result?.tools?.length ?? 0;

      setTestResult({
        ok: true,
        summary: `Connected · ${initJson.result?.serverInfo?.name || 'shortcraft-studio-mcp'} v${initJson.result?.serverInfo?.version || '1.0.0'}`,
        detail: `Protocol ${initJson.result?.protocolVersion || '2025-03-26'} · ${count} tools ready for Claude & ChatGPT.`,
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      setTestResult({
        ok: false,
        summary: 'MCP handshake check failed',
        detail: e.message || 'Could not reach /api/mcp.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncClick = async () => {
    setSyncing(true);
    setSyncSummary(null);
    try {
      const imported = await onSyncWorkspaceProjects();
      setSyncSummary(
        imported > 0
          ? `Synced ${imported} project${imported === 1 ? '' : 's'} from MCP workspace.`
          : 'Workspace is already up to date with all MCP projects.'
      );
    } catch {
      setSyncSummary('Could not sync projects from workspace.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Connect Claude and ChatGPT via MCP"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Plug className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ShortCraft Studio MCP Server
              </h2>
              <p className="text-xs text-slate-500">
                Connect your Claude or ChatGPT account directly to draft scripts, generate neural voiceovers, and auto-fill music.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MCP modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Endpoint URL Bar */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Streamable HTTP MCP Endpoint URL
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                MCP {info?.protocolVersion || '2025-03-26'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-md text-xs font-mono text-slate-800 truncate">
                {mcpUrl}
              </code>
              <button
                type="button"
                onClick={() => void copyText('url', mcpUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'url' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy URL
                  </>
                )}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500">
                {info?.authProtected
                  ? 'Bearer token auth enabled via MCP_AUTH_TOKEN in Settings > Secrets.'
                  : 'Optional: set MCP_AUTH_TOKEN in Settings > Secrets to require Bearer auth.'}
              </span>
              <button
                type="button"
                disabled={testing}
                onClick={handleTestHandshake}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer disabled:opacity-50"
              >
                <Terminal className={`w-3.5 h-3.5 ${testing ? 'animate-pulse' : ''}`} />
                {testing ? 'Testing...' : 'Test MCP Handshake'}
              </button>
            </div>
            {isPrivatePreviewHost && (
              <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="font-semibold">
                  Preview URL is private — deploy or redeploy to connect Claude.ai or ChatGPT
                </div>
                <p className="text-[11px] leading-relaxed">
                  Google AI Studio preview URLs (<code>ais-dev-*</code>) require your browser login cookie. Click <strong>Deploy / Update app</strong> so your public URL (e.g. <code>https://shortcraft-studio-engine.ai.studio/api/mcp</code>) serves the latest MCP backend.
                </p>
              </div>
            )}
            {info?.authProtected && (
              <div className="p-3 rounded-md bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
                <div className="font-semibold">
                  MCP_AUTH_TOKEN is currently active
                </div>
                <p className="text-[11px] leading-relaxed">
                  Because <code>MCP_AUTH_TOKEN</code> is set in <strong>Settings &gt; Secrets</strong>, requests without a Bearer token receive <code>401 Unauthorized</code>. If you connect Claude or ChatGPT using <strong>No authentication</strong>, remove <code>MCP_AUTH_TOKEN</code> from Settings &gt; Secrets and redeploy.
                </p>
              </div>
            )}
            {testResult && (
              <div
                className={`p-2.5 rounded-md text-xs border ${
                  testResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="font-semibold">{testResult.summary}</div>
                {testResult.detail && <div className="text-[11px] mt-0.5">{testResult.detail}</div>}
              </div>
            )}
          </div>

          {/* Client Setup Instructions */}
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'claude', label: 'Claude.ai' },
                  { id: 'chatgpt', label: 'ChatGPT' },
                  { id: 'desktop', label: 'Claude Desktop / Cursor JSON' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setClientTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    clientTab === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {clientTab === 'claude' && (
              <div className="p-4 rounded-lg border border-slate-200 bg-white space-y-2 text-xs text-slate-700 leading-relaxed">
                <div className="font-semibold text-slate-900">Connect your Claude account</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Open <strong>Claude.ai → Settings → Connectors</strong> and click <strong>Add custom connector</strong>.</li>
                  <li>Name it <strong>ShortCraft Studio</strong> and paste the MCP Endpoint URL above.</li>
                  <li>Start a chat in Claude and ask: <em>"Create a 60-second Hinglish YouTube Short about Chakravyuha in ShortCraft Studio, generate a human voiceover, and auto-fill background music."</em></li>
                  <li>Come back here and click <strong>Sync MCP Projects</strong> below to open, preview, and render it.</li>
                </ol>
              </div>
            )}

            {clientTab === 'chatgpt' && (
              <div className="p-4 rounded-lg border border-slate-200 bg-white space-y-2 text-xs text-slate-700 leading-relaxed">
                <div className="font-semibold text-slate-900">Connect your ChatGPT account</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>In <strong>ChatGPT → Settings → Apps &amp; Connectors (Developer Mode)</strong>, click <strong>Create</strong>.</li>
                  <li>Paste your deployed public MCP URL (<code>https://&lt;your-deployed-url&gt;/api/mcp</code>).</li>
                  <li><strong>Important:</strong> Change the <strong>Authentication</strong> dropdown from <strong>OAuth</strong> to <strong>No auth</strong> (leaving it on OAuth causes ChatGPT to fail looking for OAuth discovery metadata).</li>
                  <li>Check <em>&ldquo;I understand and want to continue&rdquo;</em>, click <strong>Create</strong>, and click <strong>Sync MCP Projects</strong> here after ChatGPT creates a project.</li>
                </ol>
              </div>
            )}

            {clientTab === 'desktop' && (
              <div className="p-4 rounded-lg border border-slate-200 bg-white space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    claude_desktop_config.json / mcp.json
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText('json', desktopConfigJson)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      {copiedKey === 'json' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'json' ? 'Copied' : 'Copy JSON'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadConfig}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      Download
                    </button>
                  </div>
                </div>
                <pre className="p-3 rounded-md bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {desktopConfigJson}
                </pre>
              </div>
            )}
          </div>

          {/* Available MCP Tools */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-blue-600" />
              Exposed MCP Tools ({info?.tools.length || 8})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(info?.tools || []).map((tool) => (
                <div
                  key={tool.name}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1"
                >
                  <div className="text-xs font-mono font-semibold text-slate-900">
                    {tool.name}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    {tool.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            {syncSummary || 'Projects created by Claude or ChatGPT save straight to your workspace.'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync MCP Projects'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
