import React, { useState, useEffect } from 'react';
import {
  Clapperboard,
  GitBranch,
  Film,
  Package,
  Download,
  Plus,
  Menu,
  X,
  Trash2,
} from 'lucide-react';
import { DirectorPlanner } from './components/DirectorPlanner';
import { ParallelOrchestrator } from './components/ParallelOrchestrator';
import { AssemblyStudio } from './components/AssemblyStudio';
import { PluginWorkspace } from './components/PluginWorkspace';
import { DEFAULT_PLUGIN_CONFIG, DEFAULT_PRODUCTION_PLAN } from './data/defaultProduction';
import { downloadAntigravityPluginZip } from './lib/zipExporter';
import type { PluginConfig, ProductionPlan } from './types/orchestrator';

type StudioStage = 'planner' | 'parallel' | 'assembly' | 'plugin';

const STORAGE_PLANS_KEY = 'flowsync_productions_v1';
const STORAGE_CONFIG_KEY = 'flowsync_plugin_config_v1';

const NAV_ITEMS: Array<{ id: StudioStage; index: string; label: string; icon: React.ElementType }> = [
  { id: 'planner', index: '01', label: 'Director Planner', icon: Clapperboard },
  { id: 'parallel', index: '02', label: 'Parallel Execution', icon: GitBranch },
  { id: 'assembly', index: '03', label: 'Audio-Video Assembly', icon: Film },
  { id: 'plugin', index: '04', label: 'Antigravity Plugin', icon: Package },
];

export default function App() {
  const [plans, setPlans] = useState<ProductionPlan[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PLANS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fall back to default production
    }
    return [DEFAULT_PRODUCTION_PLAN];
  });

  const [activePlanId, setActivePlanId] = useState<string>(() => plans[0]?.id || DEFAULT_PRODUCTION_PLAN.id);
  const [stage, setStage] = useState<StudioStage>('planner');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [config, setConfig] = useState<PluginConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CONFIG_KEY);
      if (saved) return { ...DEFAULT_PLUGIN_CONFIG, ...JSON.parse(saved) };
    } catch {
      // Ignore storage error
    }
    return DEFAULT_PLUGIN_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLANS_KEY, JSON.stringify(plans));
    } catch {
      // Ignore quota errors
    }
  }, [plans]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignore quota errors
    }
  }, [config]);

  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0] || DEFAULT_PRODUCTION_PLAN;

  const handleUpdatePlan = (updated: ProductionPlan) => {
    setPlans((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      if (exists) {
        return prev.map((p) => (p.id === updated.id ? updated : p));
      }
      return [updated, ...prev];
    });
    setActivePlanId(updated.id);
  };

  const handleCreateBlankProduction = () => {
    const id = `prod_${Date.now()}`;
    const newPlan: ProductionPlan = {
      ...DEFAULT_PRODUCTION_PLAN,
      id,
      project_title: `Untitled Production ${plans.length + 1}`,
      logline: 'Describe your music video concept in the Director Planner to generate beat-synced scenes and lyrics.',
      created_at: new Date().toISOString(),
    };
    setPlans((prev) => [newPlan, ...prev]);
    setActivePlanId(id);
    setStage('planner');
    setMobileMenuOpen(false);
  };

  const handleDeletePlan = (id: string) => {
    if (plans.length <= 1) return;
    const remaining = plans.filter((p) => p.id !== id);
    setPlans(remaining);
    if (activePlanId === id && remaining[0]) {
      setActivePlanId(remaining[0].id);
    }
  };

  const handleUpdateConfig = (patch: Partial<PluginConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleExportZip = async () => {
    setIsExporting(true);
    try {
      await downloadAntigravityPluginZip(config, activePlan);
    } finally {
      setIsExporting(false);
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === stage) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#0B0D11] text-[#F4F5F7] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Studio Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-[#1E2330] bg-[#0F1218] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 border-b border-[#1E2330] flex items-center justify-between">
          <span className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            FlowSync
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-[#848D9E] hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pipeline Stages */}
        <div className="px-3 py-5 flex-1 overflow-y-auto space-y-6">
          <div>
            <div className="px-2.5 mb-2 text-xs font-medium text-[#68707E]">
              Production Pipeline
            </div>
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = stage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setStage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#191D26] text-white'
                        : 'text-[#9BA3B0] hover:bg-[#141821] hover:text-[#E2E6ED]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F97316]' : 'text-[#68707E]'}`} />
                    <span className="truncate">
                      {item.index}. {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Saved Productions */}
          <div className="pt-4 border-t border-[#1E2330]">
            <div className="px-2.5 mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-[#68707E]">Productions</span>
              <button
                type="button"
                onClick={handleCreateBlankProduction}
                className="text-xs text-[#9BA3B0] hover:text-white inline-flex items-center gap-1"
                title="Create new production"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>
            <ul className="space-y-1">
              {plans.map((p) => {
                const isSelected = p.id === activePlan.id;
                return (
                  <li key={p.id} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePlanId(p.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex-1 min-w-0 text-left px-2.5 py-1.5 rounded text-xs transition-colors ${
                        isSelected
                          ? 'bg-[#191D26] text-[#F4F5F7] font-medium'
                          : 'text-[#848D9E] hover:text-[#D1D7E0] hover:bg-[#141821]'
                      }`}
                    >
                      <div className="truncate">{p.project_title}</div>
                      <div className="text-[11px] font-mono tabular-nums text-[#68707E]">
                        {p.music.target_bpm} BPM · {p.scenes.length} shots
                      </div>
                    </button>
                    {plans.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(p.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-[#68707E] hover:text-red-400 transition-opacity"
                        title="Delete production"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Quiet Sidebar Footer Metadata */}
        <div className="px-5 py-3.5 border-t border-[#1E2330] text-[11px] text-[#68707E] space-y-0.5">
          <div className="truncate">flow.google.com · flowmusic.app</div>
          <div className="font-mono tabular-nums">
            {config.targetResolution} · {config.targetFps}fps · {config.targetLufs} LUFS
          </div>
        </div>
      </aside>

      {/* Main Studio Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1-2 primary actions on right */}
        <header className="h-14 sticky top-0 z-20 border-b border-[#1E2330] bg-[#0B0D11]/95 backdrop-blur px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#9BA3B0] hover:text-white rounded border border-[#232834]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#848D9E] min-w-0">
              <span className="hidden sm:inline whitespace-nowrap shrink-0">Workspace</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-[#C8CFD9] truncate max-w-[200px] sm:max-w-[260px]">
                {activePlan.project_title}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-[#F4F5F7] font-medium whitespace-nowrap shrink-0">
                {activeNav.label}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleCreateBlankProduction}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Production
            </button>
            <button
              type="button"
              onClick={handleExportZip}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#E85D04] hover:bg-[#D45203] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {isExporting ? 'Packaging...' : 'Export Plugin .zip'}
            </button>
          </div>
        </header>

        {/* Active Stage Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 py-7">
          {stage === 'planner' && (
            <DirectorPlanner
              plan={activePlan}
              onUpdatePlan={handleUpdatePlan}
              onProceedToExecution={() => setStage('parallel')}
            />
          )}

          {stage === 'parallel' && (
            <ParallelOrchestrator
              plan={activePlan}
              config={config}
              onUpdateConfig={handleUpdateConfig}
              onProceedToAssembly={() => setStage('assembly')}
            />
          )}

          {stage === 'assembly' && (
            <AssemblyStudio
              plan={activePlan}
              config={config}
              onUpdateConfig={handleUpdateConfig}
            />
          )}

          {stage === 'plugin' && (
            <PluginWorkspace
              plan={activePlan}
              config={config}
              onUpdateConfig={handleUpdateConfig}
            />
          )}
        </main>
      </div>
    </div>
  );
}
