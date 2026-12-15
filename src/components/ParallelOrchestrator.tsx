import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  Clock,
  PauseCircle,
  Copy,
  Check,
  Terminal,
  Music2,
  Film,
  ChevronRight,
  Lock,
} from 'lucide-react';
import type {
  ConnectionMethod,
  PermissionMode,
  PluginConfig,
  ProductionPlan,
  StreamStepStatus,
  SubagentStep,
} from '../types/orchestrator';

interface ParallelOrchestratorProps {
  plan: ProductionPlan;
  config: PluginConfig;
  onUpdateConfig: (patch: Partial<PluginConfig>) => void;
  onProceedToAssembly: () => void;
}

function buildInitialSteps(plan: ProductionPlan, config: PluginConfig): SubagentStep[] {
  const audioTool =
    config.connectionMethod === 'pure-browser'
      ? '/browser https://www.flowmusic.app/'
      : 'mcp:flow-music.generate_track';
  const videoTool =
    config.connectionMethod === 'mcp-only'
      ? 'mcp:google-flow.batch_render'
      : config.connectionMethod === 'hybrid-mcp'
      ? 'plugin:antigravity-flow'
      : '/browser https://flow.google.com/';

  return [
    {
      id: 'a1',
      stream: 'audio',
      title: 'Verify Chrome session & open isolated Tab A',
      targetUrl: 'https://www.flowmusic.app/',
      toolOrCommand: audioTool,
      status: 'idle',
      detail: 'Connects to signed-in Chrome profile via CDP; pauses immediately on login screen.',
    },
    {
      id: 'a2',
      stream: 'audio',
      title: `Load ${plan.music.target_bpm} BPM style prompt & ${plan.music.structure.length} lyric sections`,
      targetUrl: 'https://www.flowmusic.app/',
      toolOrCommand: 'read ./production_plan.json -> music',
      status: 'idle',
      detail: `${plan.music.model_target} · ${plan.music.genre} · ${plan.music.instrumental_only ? 'Instrumental' : 'Vocals'}`,
    },
    {
      id: 'a3',
      stream: 'audio',
      title: 'Trigger Flow Music song render',
      targetUrl: 'https://www.flowmusic.app/',
      toolOrCommand: 'click Generate (credit-gated)',
      estimatedCredits: plan.estimated_credits.flow_music_credits,
      status: 'idle',
      detail: `Estimated ${plan.estimated_credits.flow_music_credits} credits for ${plan.total_duration_sec}s master track.`,
    },
    {
      id: 'a4',
      stream: 'audio',
      title: 'Download lossless audio asset',
      toolOrCommand: `save -> ${config.audioOutputDir}/track.wav`,
      outputPath: `${config.audioOutputDir}/track.wav`,
      status: 'idle',
      detail: 'Verifies non-empty audio file before handing off to Phase 4 assembler.',
    },
    {
      id: 'v1',
      stream: 'video',
      title: 'Verify Chrome session & open isolated Tab B',
      targetUrl: 'https://flow.google.com/',
      toolOrCommand: videoTool,
      status: 'idle',
      detail: 'Separate browser context from Flow Music to prevent tab/session collisions.',
    },
    {
      id: 'v2',
      stream: 'video',
      title: `Create project & seed ${plan.ingredients.length} consistency ingredients`,
      targetUrl: 'https://flow.google.com/',
      toolOrCommand: 'register ingredients[]',
      status: 'idle',
      detail: plan.ingredients.map((i) => i.name).join(' · ') || 'No ingredients locked',
    },
    {
      id: 'v3',
      stream: 'video',
      title: `Batch-render ${plan.scenes.length} storyboard shots (${plan.aspect_ratio})`,
      targetUrl: 'https://flow.google.com/',
      toolOrCommand: 'queue scenes[01..' + String(plan.scenes.length).padStart(2, '0') + '] (credit-gated)',
      estimatedCredits: plan.estimated_credits.flow_video_credits,
      status: 'idle',
      detail: `Estimated ${plan.estimated_credits.flow_video_credits} credits across ${plan.scenes.length} clips.`,
    },
    {
      id: 'v4',
      stream: 'video',
      title: 'Download sequential video clips',
      toolOrCommand: `save -> ${config.videoOutputDir}/scene_XX.mp4`,
      outputPath: `${config.videoOutputDir}/scene_01.mp4 .. scene_${String(plan.scenes.length).padStart(2, '0')}.mp4`,
      status: 'idle',
      detail: 'Validates all scene files exist before launching local FFmpeg assembly.',
    },
  ];
}

export function ParallelOrchestrator({
  plan,
  config,
  onUpdateConfig,
  onProceedToAssembly,
}: ParallelOrchestratorProps) {
  const [steps, setSteps] = useState<SubagentStep[]>(() => buildInitialSteps(plan, config));
  const [isRunning, setIsRunning] = useState(false);
  const [eventLog, setEventLog] = useState<Array<{ time: string; stream: string; text: string }>>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timersRef = useRef<number[]>([]);

  // Reset steps if plan or connection method changes while idle
  useEffect(() => {
    if (!isRunning) {
      setSteps(buildInitialSteps(plan, config));
    }
  }, [plan, config.connectionMethod, config.audioOutputDir, config.videoOutputDir]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const appendLog = (stream: string, text: string) => {
    const now = new Date();
    const stamp = now.toTimeString().slice(0, 8);
    setEventLog((prev) => [{ time: stamp, stream, text }, ...prev].slice(0, 40));
  };

  const updateStepStatus = (id: string, status: StreamStepStatus) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
  };

  const schedule = (fn: () => void, delayMs: number) => {
    const id = window.setTimeout(fn, delayMs);
    timersRef.current.push(id);
  };

  const runStreamSequence = (stream: 'audio' | 'video', startIndex: number) => {
    const ids = stream === 'audio' ? ['a1', 'a2', 'a3', 'a4'] : ['v1', 'v2', 'v3', 'v4'];
    const label = stream === 'audio' ? 'Audio Subagent' : 'Video Subagent';

    const executeAt = (idx: number) => {
      if (idx >= ids.length) {
        appendLog(label, 'Stream completed and assets verified on disk.');
        return;
      }

      const stepId = ids[idx];
      const isCreditStep = stepId === 'a3' || stepId === 'v3';

      if (isCreditStep && config.permissionMode === 'checkpoint') {
        updateStepStatus(stepId, 'checkpoint');
        const creditEst =
          stream === 'audio'
            ? plan.estimated_credits.flow_music_credits
            : plan.estimated_credits.flow_video_credits;
        appendLog(
          label,
          `Paused at Credit Checkpoint (~${creditEst} credits). Awaiting manual approval.`
        );
        return;
      }

      updateStepStatus(stepId, 'running');
      appendLog(label, `Executing step ${stepId.toUpperCase()}...`);

      schedule(() => {
        updateStepStatus(stepId, 'completed');
        executeAt(idx + 1);
      }, 950);
    };

    executeAt(startIndex);
  };

  const handleStartParallelRun = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setSteps(buildInitialSteps(plan, config));
    setEventLog([]);
    setIsRunning(true);

    appendLog(
      'Orchestrator',
      `Dispatching parallel subagents in ${config.permissionMode === 'checkpoint' ? 'Checkpoint Mode' : 'Full-Auto Mode'} (${config.connectionMethod}).`
    );

    schedule(() => {
      runStreamSequence('audio', 0);
      runStreamSequence('video', 0);
    }, 200);
  };

  const handleApproveCheckpoint = (stream: 'audio' | 'video') => {
    const stepId = stream === 'audio' ? 'a3' : 'v3';
    const label = stream === 'audio' ? 'Audio Subagent' : 'Video Subagent';
    appendLog(label, 'Checkpoint approved by operator. Proceeding with credit render.');
    updateStepStatus(stepId, 'running');
    schedule(() => {
      updateStepStatus(stepId, 'completed');
      runStreamSequence(stream, 3);
    }, 1100);
  };

  const handleTriggerAuthPause = (stream: 'audio' | 'video') => {
    const stepId = stream === 'audio' ? 'a1' : 'v1';
    const label = stream === 'audio' ? 'Audio Subagent' : 'Video Subagent';
    updateStepStatus(stepId, 'auth-paused');
    appendLog(
      label,
      `Google Sign-In / CAPTCHA detected on ${stream === 'audio' ? 'flowmusic.app' : 'flow.google.com'}. Paused for manual browser login.`
    );
  };

  const handleResumeAuth = (stream: 'audio' | 'video') => {
    const stepId = stream === 'audio' ? 'a1' : 'v1';
    const label = stream === 'audio' ? 'Audio Subagent' : 'Video Subagent';
    updateStepStatus(stepId, 'completed');
    appendLog(label, 'Manual Chrome session confirmed. Resuming subagent stream.');
    runStreamSequence(stream, 1);
  };

  const handleReset = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setIsRunning(false);
    setSteps(buildInitialSteps(plan, config));
    setEventLog([]);
  };

  const audioSteps = steps.filter((s) => s.stream === 'audio');
  const videoSteps = steps.filter((s) => s.stream === 'video');
  const allCompleted = steps.every((s) => s.status === 'completed');

  const dispatchCommand = `/create-music-video --plan ./production_plan.json${
    config.permissionMode === 'full-auto' ? ' --full-auto' : ' --checkpoint'
  }`;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore restricted clipboard
    }
  };

  const renderStatusLabel = (status: StreamStepStatus) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Done
          </span>
        );
      case 'running':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#F97316]">
            <Clock className="w-3.5 h-3.5 animate-spin" />
            Running
          </span>
        );
      case 'checkpoint':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400">
            <ShieldAlert className="w-3.5 h-3.5" />
            Awaiting Approval
          </span>
        );
      case 'auth-paused':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-400">
            <PauseCircle className="w-3.5 h-3.5" />
            Auth Required
          </span>
        );
      default:
        return <span className="text-xs text-[#68707E]">Queued</span>;
    }
  };

  return (
    <div className="space-y-8">
      {/* Control Header */}
      <section className="rounded-lg border border-[#232834] bg-[#12151C] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F4F5F7]">
              Parallel Subagent Execution
            </h1>
            <p className="mt-1 text-sm text-[#9BA3B0]">
              Coordinate isolated Antigravity background sessions for <code className="text-[#E2E6ED]">flowmusic.app</code> and{' '}
              <code className="text-[#E2E6ED]">flow.google.com</code> with credit protection and auth-pause guardrails.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleStartParallelRun}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#E85D04] hover:bg-[#D45203] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              Test Parallel Run
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-[#C8CFD9] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
          </div>
        </div>

        {/* Connection Method & Permission Mode Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-[#1E2330]">
          <div className="lg:col-span-6 space-y-2">
            <span className="block text-xs font-medium text-[#9BA3B0]">Connection Architecture</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-[#0B0D11] border border-[#232834] rounded-md">
              {[
                { id: 'hybrid-mcp', label: 'Hybrid MCP + Flow' },
                { id: 'pure-browser', label: 'Pure /browser' },
                { id: 'mcp-only', label: 'Dual MCP Servers' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ connectionMethod: opt.id as ConnectionMethod })}
                  className={`px-2.5 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    config.connectionMethod === opt.id
                      ? 'bg-[#222835] text-white'
                      : 'text-[#848D9E] hover:text-[#E2E6ED]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-2">
            <span className="block text-xs font-medium text-[#9BA3B0]">Credit Safety Mode</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0D11] border border-[#232834] rounded-md">
              {[
                { id: 'checkpoint', label: 'Checkpoint Mode' },
                { id: 'full-auto', label: 'Full-Auto' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ permissionMode: opt.id as PermissionMode })}
                  className={`px-2.5 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    config.permissionMode === opt.id
                      ? 'bg-[#222835] text-white'
                      : 'text-[#848D9E] hover:text-[#E2E6ED]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-2">
            <label htmlFor="budget-cap" className="block text-xs font-medium text-[#9BA3B0]">
              Credit Cap
            </label>
            <input
              id="budget-cap"
              type="number"
              min={20}
              max={1000}
              step={10}
              value={config.maxCreditBudget}
              onChange={(e) =>
                onUpdateConfig({ maxCreditBudget: Math.max(20, Number(e.target.value) || 100) })
              }
              className="w-full rounded-md border border-[#232834] bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Dual-Stream Parallel Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Stream A: Audio Subagent */}
        <section className="rounded-lg border border-[#232834] bg-[#12151C] flex flex-col">
          <div className="px-5 py-4 border-b border-[#1E2330] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Music2 className="w-4 h-4 text-[#F97316] shrink-0" />
                <h2 className="text-base font-semibold text-[#F4F5F7] truncate">
                  Subagent A · Google Flow Music
                </h2>
              </div>
              <p className="mt-0.5 text-xs font-mono text-[#848D9E] truncate">
                Tab 1 · flowmusic.app · ~{plan.estimated_credits.flow_music_credits} credits
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleTriggerAuthPause('audio')}
              className="px-2.5 py-1 text-xs font-medium text-[#C8CFD9] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
            >
              Test Auth Pause
            </button>
          </div>

          <div className="divide-y divide-[#1E2330] flex-1">
            {audioSteps.map((step, idx) => (
              <div key={step.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F4F5F7]">
                      <span className="font-mono text-xs text-[#68707E] mr-2">0{idx + 1}.</span>
                      {step.title}
                    </div>
                    <div className="mt-1 text-xs text-[#848D9E]">{step.detail}</div>
                  </div>
                  <div className="shrink-0">{renderStatusLabel(step.status)}</div>
                </div>
                <div className="text-xs font-mono text-[#68707E] truncate">{step.toolOrCommand}</div>

                {step.status === 'checkpoint' && (
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2330]">
                    <span className="text-xs text-amber-300">
                      Confirm ~{step.estimatedCredits} Flow Music credits before clicking Generate.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleApproveCheckpoint('audio')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#E85D04] hover:bg-[#D45203] rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Approve Audio Render
                    </button>
                  </div>
                )}

                {step.status === 'auth-paused' && (
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2330]">
                    <span className="text-xs text-red-300">
                      Sign into flowmusic.app in Chrome, then resume.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleResumeAuth('audio')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#222835] hover:bg-[#2C3445] border border-[#3A4357] rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Confirm Logged In
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Stream B: Video Subagent */}
        <section className="rounded-lg border border-[#232834] bg-[#12151C] flex flex-col">
          <div className="px-5 py-4 border-b border-[#1E2330] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-[#F97316] shrink-0" />
                <h2 className="text-base font-semibold text-[#F4F5F7] truncate">
                  Subagent B · Google Flow Video
                </h2>
              </div>
              <p className="mt-0.5 text-xs font-mono text-[#848D9E] truncate">
                Tab 2 · flow.google.com · ~{plan.estimated_credits.flow_video_credits} credits ({plan.scenes.length} shots)
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleTriggerAuthPause('video')}
              className="px-2.5 py-1 text-xs font-medium text-[#C8CFD9] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
            >
              Test Auth Pause
            </button>
          </div>

          <div className="divide-y divide-[#1E2330] flex-1">
            {videoSteps.map((step, idx) => (
              <div key={step.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F4F5F7]">
                      <span className="font-mono text-xs text-[#68707E] mr-2">0{idx + 1}.</span>
                      {step.title}
                    </div>
                    <div className="mt-1 text-xs text-[#848D9E]">{step.detail}</div>
                  </div>
                  <div className="shrink-0">{renderStatusLabel(step.status)}</div>
                </div>
                <div className="text-xs font-mono text-[#68707E] truncate">{step.toolOrCommand}</div>

                {step.status === 'checkpoint' && (
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2330]">
                    <span className="text-xs text-amber-300">
                      Confirm ~{step.estimatedCredits} Google Flow credits for {plan.scenes.length} clips.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleApproveCheckpoint('video')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#E85D04] hover:bg-[#D45203] rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Approve Video Batch
                    </button>
                  </div>
                )}

                {step.status === 'auth-paused' && (
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2330]">
                    <span className="text-xs text-red-300">
                      Sign into flow.google.com in Chrome, then resume.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleResumeAuth('video')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#222835] hover:bg-[#2C3445] border border-[#3A4357] rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Confirm Logged In
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Antigravity Dispatch Command + Orchestration Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-lg border border-[#232834] bg-[#12151C] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#9BA3B0]" />
              <h3 className="text-sm font-semibold text-[#F4F5F7]">Antigravity Dispatch Command</h3>
            </div>
            <button
              type="button"
              onClick={() => copyText('dispatch', dispatchCommand)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === 'dispatch' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'dispatch' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="rounded border border-[#1E2330] bg-[#0B0D11] p-3.5 text-xs font-mono text-[#E2E6ED] overflow-x-auto">
            {dispatchCommand}
          </pre>
          <div className="text-xs text-[#848D9E] leading-relaxed">
            Run inside your exported <code className="text-[#C8CFD9]">{config.workspaceDir}/</code> folder after signing into both platforms in Chrome.
          </div>

          {allCompleted && (
            <div className="pt-2 flex items-center justify-between gap-3 border-t border-[#1E2330]">
              <span className="text-xs font-medium text-emerald-400">
                Both streams verified. Ready for Phase 4 Audio-Video Assembly.
              </span>
              <button
                type="button"
                onClick={onProceedToAssembly}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#E85D04] hover:bg-[#D45203] rounded transition-colors whitespace-nowrap shrink-0"
              >
                Open Assembler
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 rounded-lg border border-[#232834] bg-[#12151C] p-5 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-[#1E2330]">
            <h3 className="text-sm font-semibold text-[#F4F5F7]">Orchestration Activity</h3>
            <span className="text-xs font-mono tabular-nums text-[#68707E]">
              {eventLog.length} events
            </span>
          </div>
          {eventLog.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-[#68707E]">
              Click &ldquo;Test Parallel Run&rdquo; above to step through dual-tab checkpoints and auth guardrails.
            </div>
          ) : (
            <ul className="mt-3 space-y-2 max-h-44 overflow-y-auto text-xs font-mono">
              {eventLog.map((entry, idx) => (
                <li key={`${entry.time}-${idx}`} className="flex items-start gap-2.5 text-[#C8CFD9]">
                  <span className="text-[#68707E] tabular-nums shrink-0">{entry.time}</span>
                  <span className="text-[#F97316] shrink-0">{entry.stream}</span>
                  <span className="text-[#D1D7E0] font-sans">{entry.text}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
