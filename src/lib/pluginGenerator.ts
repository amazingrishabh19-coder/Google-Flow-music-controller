import type { PluginConfig, ProductionPlan, ValidationCheck } from '../types/orchestrator';

export interface GeneratedWorkspaceFiles {
  [relativePath: string]: string;
}

export function buildProductionPlanJson(plan: ProductionPlan): string {
  const cleanPlan = {
    project_title: plan.project_title,
    logline: plan.logline,
    total_duration_sec: plan.total_duration_sec,
    aspect_ratio: plan.aspect_ratio,
    visual_style: plan.visual_style,
    music: {
      style_prompt: plan.music.style_prompt,
      genre: plan.music.genre,
      mood: plan.music.mood,
      target_bpm: plan.music.target_bpm,
      musical_key: plan.music.musical_key,
      instrumental_only: plan.music.instrumental_only,
      vocal_style: plan.music.vocal_style,
      model_target: plan.music.model_target,
      lyrics: plan.music.structure
        .map((s) => `[${s.section} | ${s.start_sec}s-${s.end_sec}s]\n${s.lyrics}`)
        .join('\n\n'),
      structure: plan.music.structure,
    },
    ingredients: plan.ingredients,
    scenes: plan.scenes.map(({ preview_image: _ignored, ...scene }) => scene),
    estimated_credits: plan.estimated_credits,
  };
  return JSON.stringify(cleanPlan, null, 2);
}

export function buildPluginJson(config: PluginConfig): string {
  return JSON.stringify(
    {
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: config.pluginName,
      version: config.pluginVersion,
      description:
        'Orchestrates Google Flow (flow.google.com) and Google Flow Music (flowmusic.app) in parallel to create beat-synced music videos.',
    },
    null,
    2
  );
}

export function buildMcpConfigJson(config: PluginConfig): string {
  const npxCommand = config.useAbsoluteNpx && config.npxPath.trim() ? config.npxPath.trim() : 'npx';
  const servers: Record<string, { command: string; args: string[] }> = {};

  if (config.connectionMethod === 'hybrid-mcp' || config.connectionMethod === 'mcp-only') {
    servers['flow-music'] = {
      command: npxCommand,
      args: ['-y', '@flow-music-mcp/cli'],
    };
  }

  if (config.connectionMethod === 'mcp-only') {
    servers['google-flow'] = {
      command: npxCommand,
      args: ['-y', '@gtai-1/flow-mcp'],
    };
  }

  // Note: Never include "type": "stdio" in Antigravity mcp_config.json
  return JSON.stringify({ mcpServers: servers }, null, 2);
}

export function buildAgentsMd(config: PluginConfig, plan: ProductionPlan): string {
  const checkpointRule =
    config.permissionMode === 'checkpoint'
      ? `Before clicking "Generate" or initiating credit-consuming renders on either \`https://flow.google.com/\` or \`https://www.flowmusic.app/\`, report the estimated credit usage (currently ~${plan.estimated_credits.flow_music_credits} Flow Music credits + ~${plan.estimated_credits.flow_video_credits} Flow Video credits across ${plan.scenes.length} shots; max budget cap: ${config.maxCreditBudget}) and wait for explicit user approval unless \`full-auto\` is passed.`
      : `Full-auto execution is enabled up to a strict safety cap of **${config.maxCreditBudget} total credits**. Pause and request confirmation immediately if any batch exceeds this cap or retries more than once.`;

  return `# Flow AV Orchestrator Rules

1. **Credit Protection (${config.permissionMode === 'checkpoint' ? 'Checkpoint Mode' : 'Full-Auto with Cap'}):** ${checkpointRule}
2. **Parallel Browser Isolation:** Never mix Google Flow and Flow Music navigation inside the same tab or browser context. Spawn two isolated background subagent sessions simultaneously:
   - Session A (Audio): \`https://www.flowmusic.app/\`
   - Session B (Video): \`https://flow.google.com/\`
3. **Authentication & CAPTCHA Pause:** If either platform renders a Google Sign-In screen, 2FA prompt, or CAPTCHA challenge, pause that subagent immediately and notify the user to authenticate in the connected Chrome profile.
4. **Deterministic Asset Paths:**
   - Save downloaded Flow Music master audio into \`${config.audioOutputDir}/track.wav\` (or \`.mp3\`).
   - Save downloaded Google Flow clips sequentially into \`${config.videoOutputDir}/scene_01.mp4\`, \`scene_02.mp4\`, ..., matching \`production_plan.json\`.
   - Write final combined video to \`${config.finalOutputFile}\`.
5. **Character & Visual Continuity:** Before rendering individual shots in Google Flow, register all \`ingredients\` from \`production_plan.json\` so characters, props, and lighting remain consistent across every scene.
`;
}

export function buildSkillMd(config: PluginConfig, plan: ProductionPlan): string {
  const audioInstruction =
    config.connectionMethod === 'pure-browser'
      ? `  - Invoke \`/browser\` in an isolated tab on \`https://www.flowmusic.app/\`.
  - Enter \`music.style_prompt\` (${plan.music.target_bpm} BPM, ${plan.music.genre}) and \`music.lyrics\` (or toggle Instrumental if \`instrumental_only\` is true).
  - Trigger generation on ${plan.music.model_target}, optionally refine in producer chat, and download the master file to \`${config.audioOutputDir}/track.wav\`.`
      : `  - If \`flow-music\` MCP tools are active, invoke the song generation tool over CDP using \`music\` from \`./production_plan.json\`.
  - Fallback: invoke \`/browser\` in an isolated tab on \`https://www.flowmusic.app/\`, submit the style prompt and lyrics, wait for completion, and download into \`${config.audioOutputDir}/track.wav\`.`;

  const videoInstruction =
    config.connectionMethod === 'mcp-only'
      ? `  - Use \`google-flow\` MCP tools to create a project titled "${plan.project_title}", register all \`ingredients\`, and batch-render every shot in \`scenes\` (${plan.aspect_ratio}).
  - Download each rendered clip (1080p preferred) into \`${config.videoOutputDir}/scene_XX.mp4\`.`
      : config.connectionMethod === 'hybrid-mcp'
      ? `  - Use the \`antigravity-flow\` plugin skills (or \`/browser\` on \`https://flow.google.com/\`) in a dedicated browser context.
  - Create project "${plan.project_title}", seed character/environment \`ingredients\`, and generate all ${plan.scenes.length} shots in \`scenes\` (${plan.aspect_ratio}).
  - Download each rendered clip sequentially as \`${config.videoOutputDir}/scene_01.mp4\` ... \`scene_${String(plan.scenes.length).padStart(2, '0')}.mp4\`.`
      : `  - Invoke \`/browser\` in a second isolated tab on \`https://flow.google.com/\`.
  - Create project "${plan.project_title}", upload or generate consistent \`ingredients\`, and queue every shot in \`scenes\`.
  - Download each rendered clip sequentially into \`${config.videoOutputDir}/scene_XX.mp4\`.`;

  const beatFlag = config.enableBeatSnapping ? ' --snap-beats' : '';

  return `---
name: create-music-video
description: >-
  Simultaneously generate music in Google Flow Music and multi-scene video clips in Google Flow,
  then assemble a beat-aligned, loudness-normalized music video using FFmpeg.
---

# Combined Music + Video Production Workflow

Execute the following 4 phases in strict order when the user runs \`/create-music-video\`:

## Phase 1: Unified Storyboard & Audio Spec
1. Inspect \`./production_plan.json\` (or generate it from the user's creative brief if absent).
2. Verify that total scene duration covers \`total_duration_sec\` (${plan.total_duration_sec}s at ${plan.music.target_bpm} BPM) and verify credit estimates with the user per \`rules/AGENTS.md\`.

## Phase 2: Parallel Generation (Simultaneous Subagents)
Launch **two concurrent background tasks** so audio and video render in parallel:
- **Task A (Audio Subagent — Google Flow Music):**
${audioInstruction}
- **Task B (Video Subagent — Google Flow):**
${videoInstruction}

## Phase 3: Asset Verification
Confirm before assembly:
1. \`${config.audioOutputDir}/\` contains a valid, non-empty audio file (\`track.wav\` or \`track.mp3\`).
2. \`${config.videoOutputDir}/\` contains all expected sequential \`scene_XX.mp4\` clips matching \`production_plan.json\`.

## Phase 4: Local Audio-Video Assembly (FFmpeg)
Run the assembly script to scale to ${config.targetResolution} @ ${config.targetFps}fps, apply ${config.crossfadeSec}s transitions, normalize audio to ${config.targetLufs} LUFS, and mux:

\`\`\`bash
python scripts/merge_av.py \\
  --audio ${config.audioOutputDir}/track.wav \\
  --video-dir ${config.videoOutputDir} \\
  --plan ./production_plan.json \\
  --output ${config.finalOutputFile} \\
  --resolution ${config.targetResolution} \\
  --fps ${config.targetFps} \\
  --lufs ${config.targetLufs} \\
  --crossfade ${config.crossfadeSec}${beatFlag}
\`\`\`

Report the output file path, final duration, loudness normalization metrics, and any clipped or looped scenes.
`;
}

export function buildMergeAvPy(config: PluginConfig): string {
  const [width, height] = config.targetResolution.split('x');
  return `#!/usr/bin/env python3
"""
FlowSync Local Audio-Video Combiner (FFmpeg + optional librosa beat-snapping)
Concatenates Google Flow clips, applies crossfades, normalizes Flow Music audio
to ${config.targetLufs} LUFS, and muxes a streaming-ready MP4.
"""

import argparse
import glob
import json
import os
import subprocess
import sys
from typing import List, Optional


def get_duration(file_path: str) -> float:
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "json",
        file_path,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return float(json.loads(res.stdout)["format"]["duration"])


def detect_beat_times(audio_path: str) -> Optional[List[float]]:
    try:
        import librosa  # type: ignore
        y, sr = librosa.load(audio_path, sr=None)
        _, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
        return [float(t) for t in librosa.frames_to_time(beat_frames, sr=sr)]
    except ImportError:
        print("Note: librosa not installed; proceeding with plan durations without beat snapping.")
        return None


def snap_duration_to_beat(target_end: float, beats: Optional[List[float]]) -> float:
    if not beats:
        return target_end
    nearest = min(beats, key=lambda b: abs(b - target_end))
    return nearest if abs(nearest - target_end) <= 0.45 else target_end


def main() -> None:
    parser = argparse.ArgumentParser(description="Combine Google Flow clips and Flow Music audio.")
    parser.add_argument("--audio", required=True, help="Path to Flow Music audio (.wav or .mp3)")
    parser.add_argument("--video-dir", required=True, help="Directory with sequential scene_XX.mp4 clips")
    parser.add_argument("--plan", default="./production_plan.json", help="Path to production_plan.json")
    parser.add_argument("--output", required=True, help="Final output MP4 path")
    parser.add_argument("--resolution", default="${width}x${height}", help="Output WxH (e.g. 1920x1080)")
    parser.add_argument("--fps", type=int, default=${config.targetFps}, help="Target frame rate")
    parser.add_argument("--lufs", type=float, default=${config.targetLufs}, help="Target integrated LUFS")
    parser.add_argument("--crossfade", type=float, default=${config.crossfadeSec}, help="Crossfade duration in seconds")
    parser.add_argument("--snap-beats", action="store_true", default=${config.enableBeatSnapping ? 'True' : 'False'}, help="Snap scene cuts to detected beats via librosa")
    args = parser.parse_args()

    out_dir = os.path.dirname(os.path.abspath(args.output))
    os.makedirs(out_dir, exist_ok=True)

    clips = sorted(glob.glob(os.path.join(args.video_dir, "*.mp4")))
    if not clips:
        raise FileNotFoundError(f"No .mp4 clips found in {args.video_dir}")

    if not os.path.isfile(args.audio):
        raise FileNotFoundError(f"Audio track not found: {args.audio}")

    width, height = args.resolution.split("x")
    audio_dur = get_duration(args.audio)
    beats = detect_beat_times(args.audio) if args.snap_beats else None

    # 1. Build sequence covering full audio length
    selected_clips: List[str] = []
    clip_durations: List[float] = []
    total_vid_dur = 0.0
    idx = 0
    while total_vid_dur < audio_dur + args.crossfade:
        clip = os.path.abspath(clips[idx % len(clips)])
        dur = get_duration(clip)
        if beats:
            snapped = snap_duration_to_beat(total_vid_dur + dur, beats) - total_vid_dur
            dur = max(1.5, min(dur, snapped))
        selected_clips.append(clip)
        clip_durations.append(dur)
        total_vid_dur += dur
        idx += 1

    # 2. Pre-normalize each clip to uniform resolution, pixel format, and FPS
    norm_clips: List[str] = []
    vf_scale = (
        f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,fps={args.fps},format=yuv420p"
    )
    for i, (clip, dur) in enumerate(zip(selected_clips, clip_durations)):
        norm_path = os.path.join(args.video_dir, f"_norm_{i:03d}.mp4")
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", clip, "-t", f"{dur:.3f}",
                "-an", "-vf", vf_scale,
                "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                norm_path,
            ],
            check=True,
        )
        norm_clips.append(norm_path)

    # 3. Concatenate with optional xfade transitions
    merged_video = os.path.join(args.video_dir, "_merged_silent.mp4")
    if args.crossfade > 0 and len(norm_clips) > 1:
        inputs: List[str] = []
        for p in norm_clips:
            inputs.extend(["-i", p])

        filter_parts: List[str] = []
        offset = max(0.2, clip_durations[0] - args.crossfade)
        prev_label = "[0:v]"
        for i in range(1, len(norm_clips)):
            out_label = f"[v{i}]" if i < len(norm_clips) - 1 else "[vout]"
            filter_parts.append(
                f"{prev_label}[{i}:v]xfade=transition=fade:duration={args.crossfade:.2f}:offset={offset:.3f}{out_label}"
            )
            prev_label = out_label
            offset += max(0.2, clip_durations[i] - args.crossfade)

        subprocess.run(
            [
                "ffmpeg", "-y", *inputs,
                "-filter_complex", ";".join(filter_parts),
                "-map", "[vout]",
                "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p",
                merged_video,
            ],
            check=True,
        )
    else:
        concat_file = os.path.join(args.video_dir, "_concat_list.txt")
        with open(concat_file, "w", encoding="utf-8") as f:
            for p in norm_clips:
                safe_path = p.replace("'", "'\\\\''")
                f.write(f"file '{safe_path}'\\n")
        subprocess.run(
            [
                "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_file,
                "-c:v", "copy", merged_video,
            ],
            check=True,
        )

    # 4. Normalize Flow Music loudness to target LUFS
    norm_audio = os.path.join(os.path.dirname(os.path.abspath(args.audio)), "_master_norm.wav")
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", args.audio,
            "-af", f"loudnorm=I={args.lufs}:TP=-1.5:LRA=11",
            norm_audio,
        ],
        check=True,
    )

    # 5. Final mux trimmed cleanly to audio length with faststart
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", merged_video,
            "-i", norm_audio,
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
            "-shortest", "-movflags", "+faststart",
            args.output,
        ],
        check=True,
    )

    print(f"Done! Combined music video saved to: {args.output} ({audio_dur:.1f}s @ {args.resolution})")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Assembly failed: {exc}", file=sys.stderr)
        sys.exit(1)
`;
}

export function buildWorkspaceReadme(config: PluginConfig, plan: ProductionPlan): string {
  const installPluginCmd =
    config.connectionMethod === 'hybrid-mcp'
      ? `agy plugin install https://github.com/WeZZard/antigravity-flow\n`
      : '';

  return `# ${plan.project_title} — Antigravity Flow AV Workspace

Generated by FlowSync Orchestrator. This workspace orchestrates **Google Flow** (\`flow.google.com\`) and **Google Flow Music** (\`flowmusic.app\`) in parallel using Google Antigravity, then merges outputs locally via FFmpeg.

## Prerequisites
1. Sign into both \`https://flow.google.com/\` and \`https://www.flowmusic.app/\` in your Chrome profile before triggering Antigravity.
2. Ensure \`ffmpeg\` and \`ffprobe\` are installed on your system PATH (\`pip install librosa\` optional for beat snapping).
3. Validate the plugin strictly before first run:

\`\`\`bash
${installPluginCmd}agy plugin validate .agents/plugins/${config.pluginName} --strict
\`\`\`

## Trigger Parallel Production in Antigravity
Open this folder in Antigravity and invoke:

\`\`\`
/create-music-video
\`\`\`

## Directory Map
- \`.agents/plugins/${config.pluginName}/plugin.json\` — Plugin manifest
- \`.agents/plugins/${config.pluginName}/rules/AGENTS.md\` — Credit guardrails & tab isolation rules
- \`.agents/plugins/${config.pluginName}/skills/create-music-video/SKILL.md\` — 4-phase parallel workflow
- \`.agents/mcp_config.json\` — Antigravity MCP server bridge configuration
- \`production_plan.json\` — Unified music brief, lyrics, ingredients, and shot list
- \`scripts/merge_av.py\` — Local FFmpeg + loudness normalization combiner
`;
}

export function generateWorkspaceFiles(
  config: PluginConfig,
  plan: ProductionPlan
): GeneratedWorkspaceFiles {
  const base = `.agents/plugins/${config.pluginName}`;
  const files: GeneratedWorkspaceFiles = {
    [`${base}/plugin.json`]: buildPluginJson(config),
    [`${base}/rules/AGENTS.md`]: buildAgentsMd(config, plan),
    [`${base}/skills/create-music-video/SKILL.md`]: buildSkillMd(config, plan),
    'production_plan.json': buildProductionPlanJson(plan),
    'scripts/merge_av.py': buildMergeAvPy(config),
    'README.md': buildWorkspaceReadme(config, plan),
  };

  if (config.connectionMethod !== 'pure-browser') {
    files['.agents/mcp_config.json'] = buildMcpConfigJson(config);
  }

  return files;
}

export function validateWorkspace(
  config: PluginConfig,
  plan: ProductionPlan,
  customMcpJson?: string
): ValidationCheck[] {
  const checks: ValidationCheck[] = [];

  // 1. Plugin name format
  const slugValid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(config.pluginName);
  checks.push({
    id: 'plugin-slug',
    file: `.agents/plugins/${config.pluginName}/plugin.json`,
    severity: slugValid ? 'pass' : 'error',
    rule: 'Plugin manifest identifier',
    message: slugValid
      ? `Valid kebab-case plugin identifier "${config.pluginName}" matching schema 1.0.0.`
      : 'Plugin name must be lowercase kebab-case (letters, numbers, hyphens only).',
  });

  // 2. MCP config schema gotchas
  if (config.connectionMethod !== 'pure-browser') {
    const mcpSource = customMcpJson ?? buildMcpConfigJson(config);
    try {
      const parsed = JSON.parse(mcpSource);
      const servers = parsed.mcpServers ?? {};
      const hasForbiddenStdio = Object.values(servers).some(
        (srv) => typeof srv === 'object' && srv !== null && 'type' in srv
      );
      checks.push({
        id: 'mcp-no-stdio-field',
        file: '.agents/mcp_config.json',
        severity: hasForbiddenStdio ? 'error' : 'pass',
        rule: 'Antigravity MCP schema strictness',
        message: hasForbiddenStdio
          ? 'Remove "type": "stdio" from mcp_config.json — Antigravity rejects that field.'
          : 'No forbidden "type": "stdio" field detected in mcpServers definitions.',
      });

      const usesBareNpx = Object.values(servers).some(
        (srv) =>
          typeof srv === 'object' &&
          srv !== null &&
          'command' in srv &&
          (srv as { command?: string }).command === 'npx'
      );
      checks.push({
        id: 'mcp-npx-path',
        file: '.agents/mcp_config.json',
        severity: usesBareNpx ? 'warning' : 'pass',
        rule: 'Isolated PATH resolution',
        message: usesBareNpx
          ? 'Using bare "npx". Enable absolute npx path (e.g. /usr/local/bin/npx) if Antigravity runs with an isolated PATH.'
          : `Resolved explicit executable path (${config.npxPath || 'configured'}).`,
      });
    } catch {
      checks.push({
        id: 'mcp-json-parse',
        file: '.agents/mcp_config.json',
        severity: 'error',
        rule: 'JSON syntax',
        message: 'mcp_config.json contains invalid JSON syntax.',
      });
    }
  } else {
    checks.push({
      id: 'pure-browser-zero-dep',
      file: `.agents/plugins/${config.pluginName}/skills/create-music-video/SKILL.md`,
      severity: 'pass',
      rule: 'Zero-dependency /browser mode',
      message: 'Pure /browser subagent mode selected; no external MCP binaries required.',
    });
  }

  // 3. Credit guardrail check
  const totalEstimated =
    plan.estimated_credits.flow_music_credits + plan.estimated_credits.flow_video_credits;
  const overBudget = totalEstimated > config.maxCreditBudget;
  checks.push({
    id: 'credit-guardrail',
    file: `.agents/plugins/${config.pluginName}/rules/AGENTS.md`,
    severity: overBudget ? 'warning' : 'pass',
    rule: 'Credit budget guardrail',
    message: overBudget
      ? `Estimated run (${totalEstimated} credits) exceeds configured safety cap (${config.maxCreditBudget}).`
      : `Estimated run (${totalEstimated} credits) sits within safety cap (${config.maxCreditBudget}) in ${config.permissionMode} mode.`,
  });

  // 4. Storyboard duration coverage vs audio target
  const totalSceneDuration = plan.scenes.reduce((sum, s) => sum + s.duration_sec, 0);
  const coverageRatio = totalSceneDuration / Math.max(1, plan.total_duration_sec);
  checks.push({
    id: 'storyboard-coverage',
    file: 'production_plan.json',
    severity: coverageRatio < 0.75 ? 'warning' : 'pass',
    rule: 'Audio-to-storyboard coverage',
    message:
      coverageRatio < 0.75
        ? `Storyboard covers ${totalSceneDuration}s of ${plan.total_duration_sec}s song; merge_av.py will loop earlier scenes.`
        : `Storyboard spans ${totalSceneDuration}s across ${plan.scenes.length} shots for a ${plan.total_duration_sec}s track.`,
  });

  // 5. Loudness target check
  const lufsReasonable = config.targetLufs >= -20 && config.targetLufs <= -8;
  checks.push({
    id: 'ffmpeg-loudnorm',
    file: 'scripts/merge_av.py',
    severity: lufsReasonable ? 'pass' : 'warning',
    rule: 'Streaming loudness target',
    message: lufsReasonable
      ? `FFmpeg loudnorm configured to ${config.targetLufs} LUFS (${config.targetResolution} @ ${config.targetFps}fps).`
      : `Target loudness ${config.targetLufs} LUFS is outside typical streaming range (-20 to -8 LUFS).`,
  });

  return checks;
}
