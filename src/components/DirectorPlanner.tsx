import React, { useState } from 'react';
import {
  Wand2,
  Copy,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  Film,
  Music2,
  Layers,
  AlertCircle,
  Loader2,
  ChevronRight,
} from 'lucide-react';
import { PRESET_PROMPTS } from '../data/defaultProduction';
import { buildProductionPlanJson } from '../lib/pluginGenerator';
import type { AspectRatio, ProductionPlan, StoryboardScene } from '../types/orchestrator';

interface DirectorPlannerProps {
  plan: ProductionPlan;
  onUpdatePlan: (plan: ProductionPlan) => void;
  onProceedToExecution: () => void;
}

export function DirectorPlanner({
  plan,
  onUpdatePlan,
  onProceedToExecution,
}: DirectorPlannerProps) {
  const [prompt, setPrompt] = useState(plan.logline);
  const [genre, setGenre] = useState(plan.music.genre);
  const [visualStyle, setVisualStyle] = useState(plan.visual_style);
  const [durationSec, setDurationSec] = useState(plan.total_duration_sec);
  const [bpm, setBpm] = useState(plan.music.target_bpm);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(plan.aspect_ratio);
  const [instrumentalOnly, setInstrumentalOnly] = useState(plan.music.instrumental_only);
  const [sceneCount, setSceneCount] = useState(plan.scenes.length);

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'storyboard' | 'music' | 'ingredients' | 'json'>('storyboard');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [refiningSceneId, setRefiningSceneId] = useState<string | null>(null);
  const [refineNote, setRefineNote] = useState('');
  const [isRefining, setIsRefining] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsGenerating(true);

    try {
      const res = await fetch('/api/plan/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          durationSec,
          bpm,
          genre,
          visualStyle,
          instrumentalOnly,
          aspectRatio,
          sceneCount,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate production plan.');
      }
      onUpdatePlan(data.plan);
      setActiveSubTab('storyboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unexpected generation error.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplyPreset = (preset: (typeof PRESET_PROMPTS)[number]) => {
    setPrompt(preset.prompt);
    setGenre(preset.genre);
    setBpm(preset.bpm);
    setDurationSec(preset.durationSec);
    setVisualStyle(preset.visualStyle);
    setInstrumentalOnly(preset.instrumentalOnly);
    setSceneCount(Math.max(4, Math.round(preset.durationSec / 8)));
  };

  const handleSceneChange = (sceneId: string, patch: Partial<StoryboardScene>) => {
    const updatedScenes = plan.scenes.map((sc) =>
      sc.id === sceneId ? { ...sc, ...patch } : sc
    );
    // Recompute sequential timestamps
    let cursor = 0;
    const retimed = updatedScenes.map((sc) => {
      const start = cursor;
      const end = cursor + sc.duration_sec;
      cursor = end;
      return { ...sc, start_sec: start, end_sec: end };
    });

    onUpdatePlan({
      ...plan,
      scenes: retimed,
      estimated_credits: {
        ...plan.estimated_credits,
        flow_video_credits: retimed.length * 20,
        total_shots: retimed.length,
      },
    });
  };

  const handleAddScene = () => {
    const lastEnd = plan.scenes.length > 0 ? plan.scenes[plan.scenes.length - 1].end_sec : 0;
    const nextIdx = plan.scenes.length + 1;
    const newScene: StoryboardScene = {
      id: `scene_${String(nextIdx).padStart(2, '0')}`,
      title: `Scene ${nextIdx}`,
      section_ref: plan.music.structure[plan.music.structure.length - 1]?.section || 'Outro',
      start_sec: lastEnd,
      end_sec: lastEnd + 8,
      duration_sec: 8,
      prompt: `Wide cinematic shot continuing ${plan.visual_style}.`,
      camera_movement: 'Slow dolly forward',
      lighting: 'Natural balanced nocturnal contrast',
      transition: 'crossfade',
      ingredient_refs: plan.ingredients.slice(0, 1).map((i) => i.name),
    };
    const nextScenes = [...plan.scenes, newScene];
    onUpdatePlan({
      ...plan,
      scenes: nextScenes,
      estimated_credits: {
        ...plan.estimated_credits,
        flow_video_credits: nextScenes.length * 20,
        total_shots: nextScenes.length,
      },
    });
  };

  const handleDeleteScene = (sceneId: string) => {
    if (plan.scenes.length <= 1) return;
    let cursor = 0;
    const remaining = plan.scenes
      .filter((s) => s.id !== sceneId)
      .map((s, idx) => {
        const start = cursor;
        const end = cursor + s.duration_sec;
        cursor = end;
        return {
          ...s,
          id: `scene_${String(idx + 1).padStart(2, '0')}`,
          start_sec: start,
          end_sec: end,
        };
      });
    onUpdatePlan({
      ...plan,
      scenes: remaining,
      estimated_credits: {
        ...plan.estimated_credits,
        flow_video_credits: remaining.length * 20,
        total_shots: remaining.length,
      },
    });
  };

  const handleRefineScene = async (scene: StoryboardScene) => {
    if (!refineNote.trim()) return;
    setIsRefining(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/plan/refine-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scene,
          instruction: refineNote.trim(),
          visualStyle: plan.visual_style,
          ingredients: plan.ingredients,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Refinement failed.');
      handleSceneChange(scene.id, {
        title: data.title,
        prompt: data.prompt,
        camera_movement: data.camera_movement,
        lighting: data.lighting,
      });
      setRefiningSceneId(null);
      setRefineNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not refine scene.');
    } finally {
      setIsRefining(false);
    }
  };

  const totalStoryboardDuration = plan.scenes.reduce((acc, s) => acc + s.duration_sec, 0);
  const beatIntervalMs = Math.round((60 / Math.max(1, plan.music.target_bpm)) * 1000);

  return (
    <div className="space-y-8">
      {/* Unified Brief Form */}
      <section className="rounded-lg border border-[#232834] bg-[#12151C] p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4 pb-5 border-b border-[#1E2330]">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F4F5F7]">
              Director Planner
            </h1>
            <p className="mt-1 text-sm text-[#9BA3B0]">
              Generate a unified <code className="text-[#E2E6ED]">production_plan.json</code> driving Google Flow Music and Google Flow simultaneously.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#68707E]">Templates:</span>
            {PRESET_PROMPTS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="px-2.5 py-1 text-xs font-medium text-[#C8CFD9] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleGeneratePlan} className="mt-5 space-y-5">
          <div>
            <label htmlFor="director-prompt" className="block text-xs font-medium text-[#C8CFD9] mb-2">
              Creative Concept
            </label>
            <textarea
              id="director-prompt"
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the song mood, story arc, setting, and pacing..."
              className="w-full rounded-md border border-[#2A303E] bg-[#0B0D11] px-3.5 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#5B6372] focus:border-[#E85D04] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div className="lg:col-span-2">
              <label htmlFor="genre-input" className="block text-xs font-medium text-[#C8CFD9] mb-1.5">
                Music Genre
              </label>
              <input
                id="genre-input"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full rounded-md border border-[#2A303E] bg-[#0B0D11] px-3 py-2 text-sm text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="style-input" className="block text-xs font-medium text-[#C8CFD9] mb-1.5">
                Visual Style
              </label>
              <input
                id="style-input"
                type="text"
                value={visualStyle}
                onChange={(e) => setVisualStyle(e.target.value)}
                className="w-full rounded-md border border-[#2A303E] bg-[#0B0D11] px-3 py-2 text-sm text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="duration-input" className="block text-xs font-medium text-[#C8CFD9] mb-1.5">
                Duration (sec)
              </label>
              <input
                id="duration-input"
                type="number"
                min={16}
                max={180}
                step={4}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full rounded-md border border-[#2A303E] bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bpm-input" className="block text-xs font-medium text-[#C8CFD9] mb-1.5">
                Tempo (BPM)
              </label>
              <input
                id="bpm-input"
                type="number"
                min={60}
                max={180}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-full rounded-md border border-[#2A303E] bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#9BA3B0]">Aspect Ratio</span>
                <div className="flex items-center gap-1 p-0.5 bg-[#0B0D11] border border-[#232834] rounded-md">
                  {(['16:9', '9:16', '1:1'] as AspectRatio[]).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                        aspectRatio === ratio
                          ? 'bg-[#222835] text-white'
                          : 'text-[#848D9E] hover:text-[#D1D7E0]'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="shots-input" className="text-xs text-[#9BA3B0]">
                  Shots
                </label>
                <input
                  id="shots-input"
                  type="number"
                  min={4}
                  max={12}
                  value={sceneCount}
                  onChange={(e) => setSceneCount(Number(e.target.value))}
                  className="w-16 rounded-md border border-[#2A303E] bg-[#0B0D11] px-2.5 py-1 text-xs font-mono tabular-nums text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#C8CFD9] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={instrumentalOnly}
                  onChange={(e) => setInstrumentalOnly(e.target.checked)}
                  className="rounded border-[#343C4E] bg-[#0B0D11] text-[#E85D04] focus:ring-[#E85D04]"
                />
                Instrumental only (no vocals)
              </label>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={isGenerating}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#E85D04] hover:bg-[#D45203] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating Plan...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    Generate Plan with AI
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onProceedToExecution}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Dispatch Agents
                <ChevronRight className="w-4 h-4 text-[#848D9E]" />
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-sm text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </form>
      </section>

      {/* Active Production Summary Strip (unboxed clean tabular metrics) */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4 border-y border-[#1E2330] py-4">
        <div>
          <div className="text-xs text-[#68707E]">Active Production</div>
          <div className="mt-1 text-sm font-semibold text-[#F4F5F7] truncate">{plan.project_title}</div>
        </div>
        <div>
          <div className="text-xs text-[#68707E]">Audio Spec</div>
          <div className="mt-1 text-sm font-mono tabular-nums text-[#E2E6ED]">
            {plan.music.target_bpm} BPM · {plan.music.musical_key}
          </div>
          <div className="text-xs text-[#68707E] font-mono tabular-nums">
            1 beat = {beatIntervalMs}ms · {plan.music.model_target}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#68707E]">Storyboard Coverage</div>
          <div className="mt-1 text-sm font-mono tabular-nums text-[#E2E6ED]">
            {totalStoryboardDuration}s / {plan.total_duration_sec}s
          </div>
          <div className="text-xs text-[#68707E] tabular-nums">
            {plan.scenes.length} shots · {plan.aspect_ratio}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#68707E]">Locked Ingredients</div>
          <div className="mt-1 text-sm font-mono tabular-nums text-[#E2E6ED]">
            {plan.ingredients.length} references
          </div>
          <div className="text-xs text-[#68707E] truncate">
            {plan.ingredients.map((i) => i.name).join(' · ') || 'None'}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#68707E]">Estimated Credits</div>
          <div className="mt-1 text-sm font-mono tabular-nums text-[#F97316]">
            {plan.estimated_credits.flow_music_credits + plan.estimated_credits.flow_video_credits} total
          </div>
          <div className="text-xs text-[#68707E] font-mono tabular-nums">
            {plan.estimated_credits.flow_music_credits} audio · {plan.estimated_credits.flow_video_credits} video
          </div>
        </div>
      </section>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#12151C] border border-[#232834] rounded-md">
          {[
            { id: 'storyboard', label: `Storyboard (${plan.scenes.length})`, icon: Film },
            { id: 'music', label: `Music & Lyrics (${plan.music.structure.length})`, icon: Music2 },
            { id: 'ingredients', label: `Flow Ingredients (${plan.ingredients.length})`, icon: Layers },
            { id: 'json', label: 'production_plan.json', icon: Copy },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id as typeof activeSubTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#222835] text-white'
                    : 'text-[#8B93A3] hover:text-[#E2E6ED]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeSubTab === 'storyboard' && (
          <button
            type="button"
            onClick={handleAddScene}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Shot
          </button>
        )}
      </div>

      {/* Tab Content: Storyboard */}
      {activeSubTab === 'storyboard' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {plan.scenes.map((scene) => {
            const imgFailed = failedImages[scene.id];
            const isEditingRefine = refiningSceneId === scene.id;

            return (
              <article
                key={scene.id}
                className="rounded-lg border border-[#232834] bg-[#12151C] overflow-hidden flex flex-col"
              >
                {/* Frame Preview */}
                <div className="relative aspect-video bg-[#0B0D11] border-b border-[#1E2330] overflow-hidden">
                  {scene.preview_image && !imgFailed ? (
                    <img
                      src={scene.preview_image}
                      alt={`${scene.title} storyboard reference`}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((prev) => ({ ...prev, [scene.id]: true }))}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#131722] via-[#0E1118] to-[#171B26] px-6 text-center">
                      <Film className="w-7 h-7 text-[#4B5363] mb-2" />
                      <span className="text-xs font-mono text-[#848D9E]">{scene.id}.mp4</span>
                      <span className="mt-1 text-xs text-[#68707E] max-w-xs line-clamp-2">
                        {scene.camera_movement}
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 py-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-mono tabular-nums text-[#D4D9E2]">
                        {scene.id} · {scene.section_ref} · {scene.start_sec}s–{scene.end_sec}s ({scene.duration_sec}s)
                      </div>
                      <h3 className="text-base font-semibold text-white truncate">{scene.title}</h3>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyText(scene.id, scene.prompt)}
                        className="p-1.5 rounded bg-black/60 hover:bg-black/80 text-[#E2E6ED] border border-white/10 transition-colors"
                        title="Copy Flow visual prompt"
                      >
                        {copiedKey === scene.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteScene(scene.id)}
                        disabled={plan.scenes.length <= 1}
                        className="p-1.5 rounded bg-black/60 hover:bg-red-950/80 text-[#C8CFD9] hover:text-red-300 disabled:opacity-30 border border-white/10 transition-colors"
                        title="Remove shot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Editable Flow Prompt & Shot Spec */}
                <div className="p-4 space-y-3 flex-1 flex flex-col">
                  <textarea
                    rows={3}
                    value={scene.prompt}
                    onChange={(e) => handleSceneChange(scene.id, { prompt: e.target.value })}
                    className="w-full rounded border border-[#232834] bg-[#0B0D11] px-3 py-2 text-xs leading-relaxed text-[#E2E6ED] focus:border-[#E85D04] focus:outline-none"
                  />

                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="block text-[#68707E] mb-1">Camera</span>
                      <input
                        type="text"
                        value={scene.camera_movement}
                        onChange={(e) => handleSceneChange(scene.id, { camera_movement: e.target.value })}
                        className="w-full rounded border border-[#232834] bg-[#0B0D11] px-2 py-1 text-xs text-[#D1D7E0] focus:border-[#E85D04] focus:outline-none"
                      />
                    </div>
                    <div>
                      <span className="block text-[#68707E] mb-1">Duration (s)</span>
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={scene.duration_sec}
                        onChange={(e) =>
                          handleSceneChange(scene.id, { duration_sec: Math.max(2, Number(e.target.value) || 4) })
                        }
                        className="w-full rounded border border-[#232834] bg-[#0B0D11] px-2 py-1 text-xs font-mono tabular-nums text-[#D1D7E0] focus:border-[#E85D04] focus:outline-none"
                      />
                    </div>
                    <div>
                      <span className="block text-[#68707E] mb-1">Transition</span>
                      <select
                        value={scene.transition}
                        onChange={(e) =>
                          handleSceneChange(scene.id, {
                            transition: e.target.value as StoryboardScene['transition'],
                          })
                        }
                        className="w-full rounded border border-[#232834] bg-[#0B0D11] px-2 py-1 text-xs text-[#D1D7E0] focus:border-[#E85D04] focus:outline-none"
                      >
                        <option value="cut">Cut</option>
                        <option value="crossfade">Crossfade</option>
                        <option value="match-cut">Match Cut</option>
                        <option value="dip-to-black">Dip to Black</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#1E2330] flex flex-wrap items-center justify-between gap-2 text-xs text-[#848D9E]">
                    <span className="truncate">
                      Ingredients: {scene.ingredient_refs.length > 0 ? scene.ingredient_refs.join(' · ') : 'None'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRefiningSceneId(isEditingRefine ? null : scene.id);
                        setRefineNote('');
                      }}
                      className="inline-flex items-center gap-1 text-[#F97316] hover:text-[#FB923C] font-medium whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      {isEditingRefine ? 'Cancel' : 'Refine with AI'}
                    </button>
                  </div>

                  {isEditingRefine && (
                    <div className="pt-2 flex items-center gap-2">
                      <input
                        type="text"
                        value={refineNote}
                        onChange={(e) => setRefineNote(e.target.value)}
                        placeholder="e.g. Make camera push faster and emphasize wet reflections"
                        className="flex-1 rounded border border-[#2A303E] bg-[#0B0D11] px-2.5 py-1.5 text-xs text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isRefining || !refineNote.trim()}
                        onClick={() => handleRefineScene(scene)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#E85D04] hover:bg-[#D45203] disabled:opacity-50 rounded whitespace-nowrap shrink-0"
                      >
                        {isRefining ? 'Updating...' : 'Apply'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Tab Content: Music & Lyrics */}
      {activeSubTab === 'music' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-[#232834] bg-[#12151C] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#F4F5F7]">Google Flow Music Prompt</h2>
                <p className="text-xs text-[#848D9E] mt-0.5">
                  {plan.music.model_target} · {plan.music.genre} · {plan.music.target_bpm} BPM · {plan.music.musical_key} · {plan.music.vocal_style}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('music-prompt', plan.music.style_prompt)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === 'music-prompt' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'music-prompt' ? 'Copied' : 'Copy Style Prompt'}
              </button>
            </div>
            <textarea
              rows={3}
              value={plan.music.style_prompt}
              onChange={(e) =>
                onUpdatePlan({
                  ...plan,
                  music: { ...plan.music, style_prompt: e.target.value },
                })
              }
              className="w-full rounded-md border border-[#2A303E] bg-[#0B0D11] px-3.5 py-2.5 text-sm text-[#F4F5F7] focus:border-[#E85D04] focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-[#232834] bg-[#12151C] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1E2330] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F4F5F7]">Song Arrangement & Lyrics</h3>
              <span className="text-xs font-mono tabular-nums text-[#848D9E]">
                {plan.total_duration_sec}s total · {plan.music.structure.length} sections
              </span>
            </div>
            <div className="divide-y divide-[#1E2330]">
              {plan.music.structure.map((sec, idx) => (
                <div key={`${sec.section}-${idx}`} className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-3 space-y-1">
                    <div className="text-sm font-semibold text-[#F4F5F7]">{sec.section}</div>
                    <div className="text-xs font-mono tabular-nums text-[#848D9E]">
                      {sec.start_sec}s – {sec.end_sec}s · Energy: {sec.energy_level}
                    </div>
                    <p className="text-xs text-[#68707E] pt-1 leading-relaxed">
                      {sec.instrumentation_notes}
                    </p>
                  </div>
                  <div className="lg:col-span-9">
                    <textarea
                      rows={3}
                      value={sec.lyrics}
                      onChange={(e) => {
                        const updated = plan.music.structure.map((item, i) =>
                          i === idx ? { ...item, lyrics: e.target.value } : item
                        );
                        onUpdatePlan({
                          ...plan,
                          music: { ...plan.music, structure: updated },
                        });
                      }}
                      className="w-full rounded border border-[#232834] bg-[#0B0D11] px-3 py-2 text-sm leading-relaxed text-[#E2E6ED] focus:border-[#E85D04] focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab Content: Ingredients */}
      {activeSubTab === 'ingredients' && (
        <div className="rounded-lg border border-[#232834] bg-[#12151C] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#1E2330] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#F4F5F7]">Google Flow Consistency Ingredients</h2>
              <p className="text-xs text-[#848D9E] mt-0.5">
                Subagent B registers these references in flow.google.com before batch-rendering scenes.
              </p>
            </div>
          </div>
          <div className="divide-y divide-[#1E2330]">
            {plan.ingredients.map((ing) => (
              <div key={ing.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1 max-w-3xl">
                  <div className="flex items-center gap-2 text-xs text-[#848D9E]">
                    <span className="font-semibold text-sm text-[#F4F5F7]">{ing.name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{ing.role}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#68707E]">{ing.id}</span>
                  </div>
                  <p className="text-sm text-[#C8CFD9] leading-relaxed">{ing.visual_description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(ing.id, `${ing.name}: ${ing.visual_description}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0 self-start"
                >
                  {copiedKey === ing.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === ing.id ? 'Copied' : 'Copy Reference'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab Content: Raw production_plan.json */}
      {activeSubTab === 'json' && (
        <div className="rounded-lg border border-[#232834] bg-[#12151C] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#1E2330] flex items-center justify-between">
            <span className="text-xs font-mono text-[#C8CFD9]">./production_plan.json</span>
            <button
              type="button"
              onClick={() => copyText('full-json', buildProductionPlanJson(plan))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === 'full-json' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'full-json' ? 'Copied JSON' : 'Copy JSON'}
            </button>
          </div>
          <pre className="p-5 text-xs font-mono leading-relaxed text-[#D1D7E0] overflow-x-auto max-h-[540px] bg-[#0B0D11]">
            {buildProductionPlanJson(plan)}
          </pre>
        </div>
      )}
    </div>
  );
}
