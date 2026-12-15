import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  Square,
  Upload,
  Download,
  Volume2,
  VolumeX,
  Copy,
  Check,
  Film,
  Music2,
  Sliders,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { PluginConfig, ProductionPlan, UploadedClip } from '../types/orchestrator';

interface AssemblyStudioProps {
  plan: ProductionPlan;
  config: PluginConfig;
  onUpdateConfig: (patch: Partial<PluginConfig>) => void;
}

function formatTimecode(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

export function AssemblyStudio({ plan, config, onUpdateConfig }: AssemblyStudioProps) {
  const [uploadedAudio, setUploadedAudio] = useState<{
    name: string;
    url: string;
    durationSec: number;
    peaks: number[];
  } | null>(null);
  const [uploadedClips, setUploadedClips] = useState<UploadedClip[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);

  // Web Audio synth preview (used when user hasn't uploaded a local Flow Music file yet)
  const synthCtxRef = useRef<AudioContext | null>(null);
  const synthTimerRef = useRef<number | null>(null);
  const synthDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const totalDuration = uploadedAudio
    ? uploadedAudio.durationSec
    : Math.max(
        plan.total_duration_sec,
        plan.scenes.reduce((sum, s) => sum + s.duration_sec, 0)
      );

  // Preload storyboard images into canvas cache
  useEffect(() => {
    plan.scenes.forEach((sc) => {
      if (sc.preview_image && !imageCacheRef.current.has(sc.preview_image)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = sc.preview_image;
        imageCacheRef.current.set(sc.preview_image, img);
      }
    });
  }, [plan.scenes]);

  // Preload uploaded video elements
  useEffect(() => {
    uploadedClips.forEach((clip) => {
      if (clip.type === 'video' && !videoCacheRef.current.has(clip.url)) {
        const vid = document.createElement('video');
        vid.src = clip.url;
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        videoCacheRef.current.set(clip.url, vid);
      }
    });
  }, [uploadedClips]);

  // Find active scene & next scene for crossfade calculation
  const getSceneAtTime = useCallback(
    (timeSec: number) => {
      const totalScenesDur = Math.max(
        1,
        plan.scenes.reduce((acc, s) => acc + s.duration_sec, 0)
      );
      const wrapped = timeSec % totalScenesDur;
      let cursor = 0;
      for (let i = 0; i < plan.scenes.length; i++) {
        const sc = plan.scenes[i];
        const end = cursor + sc.duration_sec;
        if (wrapped >= cursor && wrapped < end) {
          const localTime = wrapped - cursor;
          const progress = localTime / Math.max(0.01, sc.duration_sec);
          const nextScene = plan.scenes[(i + 1) % plan.scenes.length];
          return { scene: sc, index: i, localTime, progress, nextScene };
        }
        cursor = end;
      }
      return {
        scene: plan.scenes[0],
        index: 0,
        localTime: 0,
        progress: 0,
        nextScene: plan.scenes[0],
      };
    },
    [plan.scenes]
  );

  // Draw a single frame onto the 16:9 Studio Monitor canvas
  const drawMonitorFrame = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#090B0F';
      ctx.fillRect(0, 0, w, h);

      const { scene, index, localTime, progress, nextScene } = getSceneAtTime(timeSec);
      if (!scene) return;

      const drawVisualForScene = (
        targetScene: typeof scene,
        sceneIndex: number,
        sceneProgress: number,
        alpha: number
      ) => {
        ctx.save();
        ctx.globalAlpha = alpha;

        const mappedClip = uploadedClips.find(
          (c) => c.sceneId === targetScene.id
        ) || uploadedClips[sceneIndex];

        if (mappedClip && mappedClip.type === 'video') {
          const vid = videoCacheRef.current.get(mappedClip.url);
          if (vid && vid.readyState >= 2) {
            const scale = Math.max(w / vid.videoWidth, h / vid.videoHeight);
            const dw = vid.videoWidth * scale;
            const dh = vid.videoHeight * scale;
            ctx.drawImage(vid, (w - dw) / 2, (h - dh) / 2, dw, dh);
            ctx.restore();
            return;
          }
        }

        const img = targetScene.preview_image
          ? imageCacheRef.current.get(targetScene.preview_image)
          : undefined;

        if (img && img.complete && img.naturalWidth > 0) {
          // Subtle Ken Burns motion calibrated to scene progress
          const zoom = 1.0 + sceneProgress * 0.08;
          const panX = (sceneIndex % 2 === 0 ? 1 : -1) * (sceneProgress - 0.5) * 26;
          const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (w - dw) / 2 + panX, (h - dh) / 2, dw, dh);
        } else {
          // Editorial dark storyboard card fallback when a newly generated plan has no uploaded clips yet
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, '#141923');
          grad.addColorStop(1, '#0C0F16');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          ctx.fillStyle = '#848D9E';
          ctx.font = '600 18px "JetBrains Mono", monospace';
          ctx.fillText(`${targetScene.id.toUpperCase()}  ·  ${targetScene.section_ref.toUpperCase()}`, 48, h / 2 - 28);

          ctx.fillStyle = '#F4F5F7';
          ctx.font = '600 34px "Bricolage Grotesque", sans-serif';
          ctx.fillText(targetScene.title, 48, h / 2 + 16);

          ctx.fillStyle = '#9BA3B0';
          ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(targetScene.camera_movement, 48, h / 2 + 52);
        }

        ctx.restore();
      };

      drawVisualForScene(scene, index, progress, 1);

      // Apply smooth crossfade near the end of scene when crossfadeSec > 0
      const remaining = scene.duration_sec - localTime;
      if (config.crossfadeSec > 0 && remaining < config.crossfadeSec && nextScene && nextScene.id !== scene.id) {
        const blend = 1 - remaining / config.crossfadeSec;
        drawVisualForScene(nextScene, (index + 1) % plan.scenes.length, 0, Math.min(1, Math.max(0, blend)));
      }

      // Subtle cinematic bottom scrim + live lyrics subtitle when playing
      const activeSection = plan.music.structure.find(
        (s) => timeSec >= s.start_sec && timeSec < s.end_sec
      );
      if (activeSection) {
        const scrim = ctx.createLinearGradient(0, h - 130, 0, h);
        scrim.addColorStop(0, 'rgba(0,0,0,0)');
        scrim.addColorStop(1, 'rgba(0,0,0,0.82)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, h - 130, w, 130);

        const firstLine = activeSection.lyrics.split('\n')[0] || '';
        ctx.fillStyle = 'rgba(244,245,247,0.92)';
        ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(firstLine.slice(0, 86), w / 2, h - 34);
        ctx.textAlign = 'left';
      }

      // Subtle top-left scene slate & top-right beat pulse indicator
      const beatDuration = 60 / Math.max(40, plan.music.target_bpm);
      const beatIndex = Math.floor(timeSec / beatDuration);
      const beatFrac = (timeSec % beatDuration) / beatDuration;
      const pulseAlpha = Math.max(0.2, 1 - beatFrac * 2.5);

      ctx.fillStyle = 'rgba(11, 13, 17, 0.72)';
      ctx.fillRect(20, 18, 250, 32);
      ctx.fillStyle = '#E2E6ED';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.fillText(`${scene.id} · ${scene.title.slice(0, 22)}`, 32, 39);

      ctx.fillStyle = 'rgba(11, 13, 17, 0.72)';
      ctx.fillRect(w - 172, 18, 152, 32);
      ctx.fillStyle = `rgba(249, 115, 22, ${pulseAlpha})`;
      ctx.fillRect(w - 160, 29, 8, 10);
      ctx.fillStyle = '#E2E6ED';
      ctx.fillText(
        `BAR ${String(Math.floor(beatIndex / 4) + 1).padStart(2, '0')} · B${(beatIndex % 4) + 1}`,
        w - 144,
        39
      );
    },
    [config.crossfadeSec, getSceneAtTime, plan.music.structure, plan.music.target_bpm, plan.scenes.length, uploadedClips]
  );

  // Synthesize a clean studio beat preview when no audio file is uploaded
  const stopSynthPreview = useCallback(() => {
    if (synthTimerRef.current !== null) {
      window.clearInterval(synthTimerRef.current);
      synthTimerRef.current = null;
    }
  }, []);

  const startSynthPreview = useCallback(
    (connectToDestination?: MediaStreamAudioDestinationNode) => {
      stopSynthPreview();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!synthCtxRef.current) {
        synthCtxRef.current = new AudioCtx();
      }
      const ctx = synthCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const beatMs = (60 / Math.max(60, plan.music.target_bpm)) * 1000;
      const notes = [220, 261.63, 329.63, 293.66, 196, 246.94, 329.63, 261.63]; // A minor analog arp
      let step = 0;

      const triggerBeat = () => {
        if (isMuted && !connectToDestination) return;
        const now = ctx.currentTime;
        const target = connectToDestination ?? ctx.destination;

        // Warm kick on beat 1 & 3
        if (step % 2 === 0) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(115, now);
          osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
          gain.gain.setValueAtTime(0.28, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          osc.connect(gain);
          gain.connect(target);
          if (connectToDestination && !isMuted) gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.19);
        }

        // Soft analog synth arp chord tone
        const synthOsc = ctx.createOscillator();
        const synthFilter = ctx.createBiquadFilter();
        const synthGain = ctx.createGain();
        synthOsc.type = 'sawtooth';
        synthOsc.frequency.setValueAtTime(notes[step % notes.length], now);
        synthFilter.type = 'lowpass';
        synthFilter.frequency.setValueAtTime(920, now);
        synthGain.gain.setValueAtTime(0.07, now);
        synthGain.gain.exponentialRampToValueAtTime(0.001, now + (beatMs / 1000) * 0.9);
        synthOsc.connect(synthFilter);
        synthFilter.connect(synthGain);
        synthGain.connect(target);
        if (connectToDestination && !isMuted) synthGain.connect(ctx.destination);
        synthOsc.start(now);
        synthOsc.stop(now + beatMs / 1000);

        step += 1;
      };

      triggerBeat();
      synthTimerRef.current = window.setInterval(triggerBeat, beatMs);
    },
    [isMuted, plan.music.target_bpm, stopSynthPreview]
  );

  // Playback animation loop
  useEffect(() => {
    drawMonitorFrame(currentTime);
  }, [currentTime, drawMonitorFrame]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = null;
      stopSynthPreview();
      if (audioElRef.current) audioElRef.current.pause();
      videoCacheRef.current.forEach((vid) => vid.pause());
      return;
    }

    // Start uploaded videos
    videoCacheRef.current.forEach((vid) => {
      void vid.play().catch(() => {});
    });

    if (uploadedAudio && audioElRef.current) {
      audioElRef.current.currentTime = currentTime;
      audioElRef.current.muted = isMuted;
      void audioElRef.current.play().catch(() => {});
    } else {
      startSynthPreview();
    }

    const tick = (ts: number) => {
      if (lastFrameTsRef.current === null) {
        lastFrameTsRef.current = ts;
      }
      const deltaSec = (ts - lastFrameTsRef.current) / 1000;
      lastFrameTsRef.current = ts;

      setCurrentTime((prev) => {
        const next = uploadedAudio && audioElRef.current
          ? audioElRef.current.currentTime
          : prev + deltaSec;
        if (next >= totalDuration) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopSynthPreview();
    };
  }, [isPlaying, isMuted, uploadedAudio, totalDuration, startSynthPreview, stopSynthPreview]);

  // Handle Flow Music audio upload + waveform peak extraction
  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);

    try {
      const arrayBuf = await file.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(arrayBuf);
      const rawData = decoded.getChannelData(0);
      const samples = 96;
      const blockSize = Math.max(1, Math.floor(rawData.length / samples));
      const peaks: number[] = [];
      for (let i = 0; i < samples; i++) {
        let sum = 0;
        for (let j = 0; j < blockSize; j++) {
          sum += Math.abs(rawData[i * blockSize + j] || 0);
        }
        peaks.push(Math.min(1, (sum / blockSize) * 3.2));
      }
      await ctx.close();
      setUploadedAudio({
        name: file.name,
        url,
        durationSec: decoded.duration,
        peaks,
      });
      setCurrentTime(0);
    } catch {
      setUploadedAudio({
        name: file.name,
        url,
        durationSec: plan.total_duration_sec,
        peaks: Array.from({ length: 96 }, (_, i) => 0.3 + Math.abs(Math.sin(i * 0.4)) * 0.55),
      });
    }
  };

  // Handle Google Flow video clip uploads
  const handleVideoClipsUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const sorted = files.sort((a, b) => a.name.localeCompare(b.name));
    const nextClips: UploadedClip[] = sorted.map((file, idx) => {
      const targetScene = plan.scenes[(uploadedClips.length + idx) % plan.scenes.length];
      return {
        id: `clip_${Date.now()}_${idx}`,
        sceneId: targetScene?.id || `scene_${String(idx + 1).padStart(2, '0')}`,
        name: file.name,
        url: URL.createObjectURL(file),
        durationSec: targetScene?.duration_sec || 8,
        type: file.type.startsWith('video/') ? 'video' : 'image',
      };
    });

    setUploadedClips((prev) => [...prev, ...nextClips]);
  };

  // Real browser muxer: records canvas video + audio track into downloadable .webm
  const handleRenderCombinedVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;

    if (typeof MediaRecorder === 'undefined') {
      setExportStatus('Browser MediaRecorder is unavailable here. Use the FFmpeg script below.');
      return;
    }

    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    setExportStatus('Recording synchronized video + audio master...');

    try {
      const renderDur = Math.min(totalDuration, 24); // Cap browser real-time capture to 24s preview for responsiveness
      const canvasStream = canvas.captureStream(config.targetFps);
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!synthCtxRef.current) {
        synthCtxRef.current = new AudioCtx();
      }
      const audioCtx = synthCtxRef.current;
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const dest = audioCtx.createMediaStreamDestination();
      synthDestRef.current = dest;

      let sourceNode: MediaElementAudioSourceNode | null = null;
      if (uploadedAudio && audioElRef.current) {
        audioElRef.current.currentTime = 0;
        try {
          sourceNode = audioCtx.createMediaElementSource(audioElRef.current);
          sourceNode.connect(dest);
          sourceNode.connect(audioCtx.destination);
        } catch {
          // Element may already be connected from earlier capture
        }
        void audioElRef.current.play();
      } else {
        startSynthPreview(dest);
      }

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(combinedStream, { mimeType });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      recorder.start(250);
      videoCacheRef.current.forEach((vid) => {
        vid.currentTime = 0;
        void vid.play().catch(() => {});
      });

      const startWall = performance.now();
      await new Promise<void>((resolve) => {
        const stepDraw = () => {
          const elapsed = (performance.now() - startWall) / 1000;
          if (elapsed >= renderDur) {
            resolve();
            return;
          }
          setCurrentTime(elapsed);
          drawMonitorFrame(elapsed);
          setExportProgress(Math.min(99, Math.round((elapsed / renderDur) * 100)));
          requestAnimationFrame(stepDraw);
        };
        requestAnimationFrame(stepDraw);
      });

      recorder.stop();
      stopSynthPreview();
      if (audioElRef.current) audioElRef.current.pause();
      videoCacheRef.current.forEach((vid) => vid.pause());

      const blob = await donePromise;
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${plan.project_title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_combined.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      setExportProgress(100);
      setExportStatus(`Saved ${renderDur.toFixed(0)}s synchronized preview (.webm). Use scripts/merge_av.py for full-length 1080p MP4 + ${config.targetLufs} LUFS mastering.`);
    } catch (err) {
      setExportStatus(
        err instanceof Error ? `Export interrupted: ${err.message}` : 'Export failed.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const ffmpegCommand = `python scripts/merge_av.py --audio ${config.audioOutputDir}/track.wav --video-dir ${config.videoOutputDir} --plan ./production_plan.json --output ${config.finalOutputFile} --resolution ${config.targetResolution} --fps ${config.targetFps} --lufs ${config.targetLufs} --crossfade ${config.crossfadeSec}${
    config.enableBeatSnapping ? ' --snap-beats' : ''
  }`;

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(ffmpegCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const waveformBars =
    uploadedAudio?.peaks ??
    Array.from({ length: 96 }, (_, i) => {
      const t = (i / 96) * totalDuration;
      const sec = plan.music.structure.find((s) => t >= s.start_sec && t < s.end_sec);
      const base =
        sec?.energy_level === 'peak'
          ? 0.85
          : sec?.energy_level === 'high'
          ? 0.68
          : sec?.energy_level === 'medium'
          ? 0.48
          : 0.28;
      return Math.min(1, base * (0.65 + 0.35 * Math.abs(Math.sin(i * 1.15))));
    });

  return (
    <div className="space-y-6">
      {uploadedAudio && (
        <audio ref={audioElRef} src={uploadedAudio.url} preload="auto" className="hidden" />
      )}

      {/* Top Row: Studio Monitor + Asset Drop & Mastering Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Live 16:9 Monitor */}
        <section className="lg:col-span-8 rounded-lg border border-[#232834] bg-[#12151C] overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#1E2330] flex items-center justify-between gap-3">
            <div className="text-sm font-semibold text-[#F4F5F7] truncate">
              Program Monitor · {plan.project_title}
            </div>
            <div className="text-xs font-mono tabular-nums text-[#848D9E] whitespace-nowrap shrink-0">
              {formatTimecode(currentTime)} / {formatTimecode(totalDuration)} · {plan.music.target_bpm} BPM
            </div>
          </div>

          <div className="relative bg-[#07090C] aspect-video w-full">
            <canvas
              ref={canvasRef}
              width={1280}
              height={720}
              className="w-full h-full block object-contain"
            />
          </div>

          {/* Transport Bar */}
          <div className="px-4 py-3 border-t border-[#1E2330] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#E85D04] hover:bg-[#D45203] disabled:opacity-50 rounded transition-colors whitespace-nowrap shrink-0"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlaying ? 'Pause' : 'Play Sync'}
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentTime(0);
                }}
                className="p-1.5 text-[#C8CFD9] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors"
                title="Stop and rewind"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="p-1.5 text-[#C8CFD9] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <span className="ml-2 text-xs text-[#848D9E]">
                {uploadedAudio ? `Audio: ${uploadedAudio.name}` : 'Audio: Live BPM Synth Preview'}
              </span>
            </div>

            <button
              type="button"
              disabled={isExporting}
              onClick={handleRenderCombinedVideo}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#F4F5F7] bg-[#191D26] hover:bg-[#222835] disabled:opacity-50 border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F97316]" />
                  Exporting {exportProgress}%
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  Render Video Preview (.webm)
                </>
              )}
            </button>
          </div>

          {exportStatus && (
            <div className="px-4 py-2.5 border-t border-[#1E2330] bg-[#0E1117] text-xs text-[#C8CFD9]">
              {exportStatus}
            </div>
          )}
        </section>

        {/* Right Panel: Local Asset Loader + FFmpeg Mastering Settings */}
        <section className="lg:col-span-4 rounded-lg border border-[#232834] bg-[#12151C] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-[#F4F5F7]">Ingest Downloaded Assets</h2>
              <p className="mt-1 text-xs text-[#848D9E]">
                Drop local files downloaded by your Antigravity subagents to preview & mux immediately.
              </p>
            </div>

            {/* Audio Drop */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#C8CFD9] inline-flex items-center gap-1.5">
                  <Music2 className="w-3.5 h-3.5 text-[#F97316]" />
                  Flow Music Track (.wav / .mp3)
                </span>
                {uploadedAudio && (
                  <button
                    type="button"
                    onClick={() => setUploadedAudio(null)}
                    className="text-[#848D9E] hover:text-red-400"
                  >
                    Clear
                  </button>
                )}
              </div>
              <label className="flex items-center justify-center gap-2 rounded-md border border-dashed border-[#2E3546] bg-[#0B0D11] hover:border-[#E85D04] px-3 py-3 text-xs text-[#C8CFD9] cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#848D9E]" />
                <span className="truncate">
                  {uploadedAudio ? `${uploadedAudio.name} (${uploadedAudio.durationSec.toFixed(1)}s)` : 'Select track.wav or track.mp3'}
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleAudioUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* Video Clips Drop */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#C8CFD9] inline-flex items-center gap-1.5">
                  <Film className="w-3.5 h-3.5 text-[#F97316]" />
                  Google Flow Clips ({uploadedClips.length} loaded)
                </span>
                {uploadedClips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setUploadedClips([])}
                    className="text-[#848D9E] hover:text-red-400 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                )}
              </div>
              <label className="flex items-center justify-center gap-2 rounded-md border border-dashed border-[#2E3546] bg-[#0B0D11] hover:border-[#E85D04] px-3 py-3 text-xs text-[#C8CFD9] cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#848D9E]" />
                <span>Add scene_01.mp4, scene_02.mp4...</span>
                <input
                  type="file"
                  accept="video/*,image/*"
                  multiple
                  onChange={handleVideoClipsUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* FFmpeg Mastering Parameters */}
            <div className="pt-4 border-t border-[#1E2330] space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
                <Sliders className="w-3.5 h-3.5 text-[#848D9E]" />
                FFmpeg Assembly Settings
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label htmlFor="res-select" className="block text-[#848D9E] mb-1">
                    Resolution
                  </label>
                  <select
                    id="res-select"
                    value={config.targetResolution}
                    onChange={(e) =>
                      onUpdateConfig({
                        targetResolution: e.target.value as PluginConfig['targetResolution'],
                      })
                    }
                    className="w-full rounded border border-[#232834] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-[#E2E6ED] focus:border-[#E85D04] focus:outline-none"
                  >
                    <option value="1920x1080">1920x1080 (16:9)</option>
                    <option value="1280x720">1280x720 (720p)</option>
                    <option value="1080x1920">1080x1920 (9:16)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="fps-select" className="block text-[#848D9E] mb-1">
                    Frame Rate
                  </label>
                  <select
                    id="fps-select"
                    value={config.targetFps}
                    onChange={(e) =>
                      onUpdateConfig({ targetFps: Number(e.target.value) as 24 | 30 | 60 })
                    }
                    className="w-full rounded border border-[#232834] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-[#E2E6ED] focus:border-[#E85D04] focus:outline-none"
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="lufs-input" className="block text-[#848D9E] mb-1">
                    Loudness (LUFS)
                  </label>
                  <input
                    id="lufs-input"
                    type="number"
                    min={-24}
                    max={-6}
                    step={1}
                    value={config.targetLufs}
                    onChange={(e) =>
                      onUpdateConfig({ targetLufs: Number(e.target.value) || -14 })
                    }
                    className="w-full rounded border border-[#232834] bg-[#0B0D11] px-2.5 py-1.5 font-mono tabular-nums text-[#E2E6ED] focus:border-[#E85D04] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="xfade-input" className="block text-[#848D9E] mb-1">
                    Crossfade (sec)
                  </label>
                  <input
                    id="xfade-input"
                    type="number"
                    min={0}
                    max={2}
                    step={0.1}
                    value={config.crossfadeSec}
                    onChange={(e) =>
                      onUpdateConfig({ crossfadeSec: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full rounded border border-[#232834] bg-[#0B0D11] px-2.5 py-1.5 font-mono tabular-nums text-[#E2E6ED] focus:border-[#E85D04] focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#C8CFD9] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.enableBeatSnapping}
                  onChange={(e) => onUpdateConfig({ enableBeatSnapping: e.target.checked })}
                  className="rounded border-[#343C4E] bg-[#0B0D11] text-[#E85D04]"
                />
                Snap cuts to detected beats via librosa
              </label>
            </div>
          </div>
        </section>
      </div>

      {/* Multi-Track Beat-Synced Timeline */}
      <section className="rounded-lg border border-[#232834] bg-[#12151C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F4F5F7]">Beat-Synced Timeline</h3>
            <p className="text-xs text-[#848D9E]">
              Click anywhere on the timeline to scrub playhead across Flow shots and Flow Music arrangement.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#848D9E]">
            {plan.scenes.length} video clips · {plan.music.target_bpm} BPM · {config.targetLufs} LUFS
          </span>
        </div>

        <div
          className="relative rounded-md border border-[#1E2330] bg-[#0B0D11] p-3 space-y-3 select-none cursor-pointer"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const nextSec = frac * totalDuration;
            setCurrentTime(nextSec);
            if (audioElRef.current) audioElRef.current.currentTime = nextSec;
          }}
        >
          {/* Playhead Needle */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#F97316] z-10"
            style={{ left: `${Math.min(100, (currentTime / Math.max(1, totalDuration)) * 100)}%` }}
          />

          {/* Track V1: Video Clips */}
          <div>
            <div className="text-[11px] font-mono text-[#68707E] mb-1.5">
              V1 · Google Flow Video Clips
            </div>
            <div className="flex items-stretch gap-1 h-12">
              {plan.scenes.map((sc, i) => {
                const widthPct = (sc.duration_sec / Math.max(1, totalDuration)) * 100;
                const hasCustomClip = Boolean(
                  uploadedClips.find((c) => c.sceneId === sc.id) || uploadedClips[i]
                );
                const isActive = currentTime >= sc.start_sec && currentTime < sc.end_sec;

                return (
                  <div
                    key={sc.id}
                    style={{ width: `${Math.max(4, widthPct)}%` }}
                    className={`rounded px-2 py-1.5 border overflow-hidden flex flex-col justify-between transition-colors ${
                      isActive
                        ? 'bg-[#2A201A] border-[#E85D04]'
                        : hasCustomClip
                        ? 'bg-[#17211C] border-emerald-800/70'
                        : 'bg-[#161A23] border-[#262C3A]'
                    }`}
                  >
                    <span className="text-[11px] font-mono text-[#E2E6ED] truncate">{sc.id}</span>
                    <span className="text-[10px] text-[#848D9E] truncate">{sc.title}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Track A1: Audio Waveform */}
          <div>
            <div className="text-[11px] font-mono text-[#68707E] mb-1.5">
              A1 · Google Flow Music Master ({uploadedAudio ? uploadedAudio.name : `${plan.music.genre} · ${plan.music.target_bpm} BPM`})
            </div>
            <div className="h-14 rounded bg-[#10131A] border border-[#1E2330] px-2 flex items-center gap-[2px] overflow-hidden">
              {waveformBars.map((amp, i) => {
                const posPct = (i / waveformBars.length) * 100;
                const playedPct = (currentTime / Math.max(1, totalDuration)) * 100;
                return (
                  <div
                    key={i}
                    className="flex-1 rounded-sm transition-colors"
                    style={{
                      height: `${Math.max(14, Math.round(amp * 88))}%`,
                      backgroundColor: posPct <= playedPct ? '#E85D04' : '#2D3547',
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Local FFmpeg CLI Strip */}
      <section className="rounded-lg border border-[#232834] bg-[#12151C] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F4F5F7]">Local FFmpeg Assembly Command</h3>
            <p className="text-xs text-[#848D9E]">
              Executed automatically during Antigravity Phase 4 or manually after subagents download assets.
            </p>
          </div>
          <button
            type="button"
            onClick={copyCommand}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E2E6ED] bg-[#191D26] hover:bg-[#222835] border border-[#2A303E] rounded transition-colors whitespace-nowrap shrink-0"
          >
            {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCmd ? 'Copied Command' : 'Copy CLI'}
          </button>
        </div>
        <pre className="rounded border border-[#1E2330] bg-[#0B0D11] p-3.5 text-xs font-mono text-[#D1D7E0] overflow-x-auto">
          {ffmpegCommand}
        </pre>
      </section>
    </div>
  );
}
