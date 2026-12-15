import React, { useMemo, useState, useEffect } from 'react';
import {
  FileCode2,
  FolderTree,
  Download,
  Copy,
  Check,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Terminal,
  Loader2,
} from 'lucide-react';
import { generateWorkspaceFiles } from '../lib/pluginGenerator';
import { downloadAntigravityPluginZip } from '../lib/zipExporter';
import type { PluginConfig, ProductionPlan, ValidationCheck } from '../types/orchestrator';

interface PluginWorkspaceProps {
  plan: ProductionPlan;
  config: PluginConfig;
  onUpdateConfig: (patch: Partial<PluginConfig>) => void;
}

export function PluginWorkspace({ plan, config, onUpdateConfig }: PluginWorkspaceProps) {
  const generatedFiles = useMemo(() => generateWorkspaceFiles(config, plan), [config, plan]);
  const filePaths = useMemo(() => Object.keys(generatedFiles), [generatedFiles]);

  const [selectedPath, setSelectedPath] = useState<string>(filePaths[0] || 'production_plan.json');
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<ValidationCheck[]>([]);
  const [isValidating, setIsValidating] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!filePaths.includes(selectedPath) && filePaths.length > 0) {
      setSelectedPath(filePaths[0]);
    }
  }, [filePaths, selectedPath]);

  const runServerValidation = async () => {
    setIsValidating(true);
    try {
      const res = await fetch('/api/plugin/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          plan,
          customMcpJson: overrides['.agents/mcp_config.json'],
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.checks)) {
        setChecks(data.checks);
      }
    } catch {
      // Keep previous checks if network fails
    } finally {
      setIsValidating(false);
    }
  };

  useEffect(() => {
    void runServerValidation();
  }, [config, plan, overrides['.agents/mcp_config.json']]);

  const activeContent = overrides[selectedPath] ?? generatedFiles[selectedPath] ?? '';
  const hasOverride = selectedPath in overrides;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleDownloadZip = async () => {
    setIsExportingZip(true);
    try {
      await downloadAntigravityPluginZip(config, plan, overrides);
    } finally {
      setIsExportingZip(false);
    }
  };

  const installAndValidateCmds =
    config.connectionMethod === 'hybrid-mcp'
      ? `agy plugin install https://github.com/WeZZard/antigravity-flow\nagy plugin validate .agents/plugins/${config.pluginName} --strict`
      : `agy plugin validate .agents/plugins/${config.pluginName} --strict`;

  const errorCount = checks.filter((c) => c.severity === 'error').length;
  const warningCount = checks.filter((c) => c.severity === 'warning').length;

  return (
    <div className="space-y-6">
      {/* Header & Workspace Configuration */}
      <section className="rounded-lg border border-[#232834] bg-[#12151C] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F4F5F7]">
              Antigravity Plugin &amp; MCP Workspace
            </h1>
            <p className="mt-1 text-sm text-[#9BA3B0]">
              Customize, validate, and export the complete runnable folder structure for Google Antigravity.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={runServerValidation}
              disabled={isValidating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {isValidating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              )}
              Validate Strict
            </button>
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isExportingZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#E85D04] hover:bg-[#D45203] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {isExportingZip ? 'Packaging...' : `Download ${config.workspaceDir}.zip`}
            </button>
          </div>
        </div>

        {/* Plugin Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#1E2330] text-xs">
          <div>
            <label htmlFor="plugin-name" className="block text-[#9BA3B0] mb-1.5">
              Plugin Identifier
            </label>
            <input
              id="plugin-name"
              type="text"
              value={config.pluginName}
              onChange={(e) => onUpdateConfig({ pluginName: e.target.value })}
              className="w-full rounded border border-[#2A303E] bg-[#0B0D11] px-3 py-2 font-mono text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="workspace-dir" className="block text-[#9BA3B0] mb-1.5">
              Workspace Folder
            </label>
            <input
              id="workspace-dir"
              type="text"
              value={config.workspaceDir}
              onChange={(e) => onUpdateConfig({ workspaceDir: e.target.value })}
              className="w-full rounded border border-[#2A303E] bg-[#0B0D11] px-3 py-2 font-mono text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="npx-path" className="block text-[#9BA3B0] mb-1.5">
              Absolute npx Binary Path
            </label>
            <input
              id="npx-path"
              type="text"
              value={config.npxPath}
              disabled={!config.useAbsoluteNpx || config.connectionMethod === 'pure-browser'}
              onChange={(e) => onUpdateConfig({ npxPath: e.target.value })}
              placeholder="/usr/local/bin/npx"
              className="w-full rounded border border-[#2A303E] bg-[#0B0D11] px-3 py-2 font-mono text-[#F4F5F7] disabled:opacity-45 focus:border-[#E85D04] focus:outline-none"
            />
          </div>

          <div className="flex flex-col justify-end pb-1.5">
            <label className="flex items-center gap-2 text-xs text-[#C8CFD9] cursor-pointer">
              <input
                type="checkbox"
                checked={config.useAbsoluteNpx}
                disabled={config.connectionMethod === 'pure-browser'}
                onChange={(e) => onUpdateConfig({ useAbsoluteNpx: e.target.checked })}
                className="rounded border-[#343C4E] bg-[#0B0D11] text-[#E85D04]"
              />
              Use absolute npx path (isolated PATH fix)
            </label>
          </div>
        </div>
      </section>

      {/* Main Split: File Tree + Live Editable File Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Directory Tree */}
        <aside className="lg:col-span-4 rounded-lg border border-[#232834] bg-[#12151C] flex flex-col">
          <div className="px-4 py-3 border-b border-[#1E2330] flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#F4F5F7]">
              <FolderTree className="w-3.5 h-3.5 text-[#848D9E]" />
              {config.workspaceDir}/
            </span>
            <span className="text-xs font-mono tabular-nums text-[#68707E]">
              {filePaths.length} files
            </span>
          </div>
          <nav className="p-2 space-y-0.5 flex-1">
            {filePaths.map((pathStr) => {
              const active = pathStr === selectedPath;
              const modified = pathStr in overrides;
              return (
                <button
                  key={pathStr}
                  type="button"
                  onClick={() => setSelectedPath(pathStr)}
                  className={`w-full text-left px-3 py-2 rounded text-xs font-mono flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-[#222835] text-white'
                      : 'text-[#9BA3B0] hover:bg-[#191D26] hover:text-[#E2E6ED]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#68707E]" />
                    <span className="truncate">{pathStr}</span>
                  </span>
                  {modified && <span className="text-[10px] text-[#F97316] shrink-0">edited</span>}
                </button>
              );
            })}
          </nav>

          {/* CLI Quick Setup */}
          <div className="p-4 border-t border-[#1E2330] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C8CFD9]">
                <Terminal className="w-3.5 h-3.5 text-[#848D9E]" />
                CLI Setup &amp; Validation
              </span>
              <button
                type="button"
                onClick={() => copyText('cli-setup', installAndValidateCmds)}
                className="text-xs text-[#9BA3B0] hover:text-white inline-flex items-center gap-1"
              >
                {copiedKey === 'cli-setup' ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedKey === 'cli-setup' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="rounded border border-[#1E2330] bg-[#0B0D11] p-2.5 text-[11px] font-mono text-[#D1D7E0] overflow-x-auto leading-relaxed">
              {installAndValidateCmds}
            </pre>
          </div>
        </aside>

        {/* Editable Code Viewer */}
        <section className="lg:col-span-8 rounded-lg border border-[#232834] bg-[#12151C] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E2330] flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-[#E2E6ED] truncate">{selectedPath}</span>
            <div className="flex items-center gap-2 shrink-0">
              {hasOverride && (
                <button
                  type="button"
                  onClick={() => {
                    setOverrides((prev) => {
                      const next = { ...prev };
                      delete next[selectedPath];
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#C8CFD9] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset File
                </button>
              )}
              <button
                type="button"
                onClick={() => copyText(selectedPath, activeContent)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === selectedPath ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === selectedPath ? 'Copied' : 'Copy File'}
              </button>
            </div>
          </div>

          <textarea
            value={activeContent}
            onChange={(e) =>
              setOverrides((prev) => ({
                ...prev,
                [selectedPath]: e.target.value,
              }))
            }
            spellCheck={false}
            className="flex-1 min-h-[420px] w-full bg-[#0B0D11] p-4 font-mono text-xs leading-relaxed text-[#D8DEE9] focus:outline-none resize-none"
          />
        </section>
      </div>

      {/* Strict Validation Results Table */}
      <section className="rounded-lg border border-[#232834] bg-[#12151C] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2330] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F4F5F7]">
            Plugin Strict Validation Report
          </h2>
          <div className="text-xs font-mono tabular-nums text-[#848D9E]">
            {errorCount} errors · {warningCount} warnings · {checks.length} checks
          </div>
        </div>
        <div className="divide-y divide-[#1E2330]">
          {checks.map((check) => (
            <div
              key={check.id}
              className="px-5 py-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs"
            >
              <div className="md:col-span-2 flex items-center gap-1.5 font-medium">
                {check.severity === 'pass' && (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-emerald-400">Pass</span>
                  </>
                )}
                {check.severity === 'warning' && (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-amber-400">Warning</span>
                  </>
                )}
                {check.severity === 'error' && (
                  <>
                    <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                    <span className="text-red-400">Error</span>
                  </>
                )}
              </div>
              <div className="md:col-span-3 font-medium text-[#E2E6ED]">{check.rule}</div>
              <div className="md:col-span-3 font-mono text-[#68707E] truncate">{check.file}</div>
              <div className="md:col-span-4 text-[#C8CFD9]">{check.message}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
