export type ConnectionMethod = 'hybrid-mcp' | 'pure-browser' | 'mcp-only';
export type PermissionMode = 'checkpoint' | 'full-auto';
export type AspectRatio = '16:9' | '9:16' | '1:1';

export interface MusicSection {
  section: string;
  start_sec: number;
  end_sec: number;
  energy_level: 'low' | 'medium' | 'high' | 'peak';
  lyrics: string;
  instrumentation_notes: string;
}

export interface MusicSpec {
  style_prompt: string;
  genre: string;
  mood: string;
  target_bpm: number;
  musical_key: string;
  instrumental_only: boolean;
  vocal_style: string;
  model_target: 'Lyria 3 Pro' | 'Lyria 3.5';
  structure: MusicSection[];
}

export interface FlowIngredient {
  id: string;
  name: string;
  role: 'character' | 'environment' | 'prop' | 'lighting';
  visual_description: string;
}

export interface StoryboardScene {
  id: string;
  title: string;
  section_ref: string;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  prompt: string;
  camera_movement: string;
  lighting: string;
  transition: 'cut' | 'crossfade' | 'match-cut' | 'dip-to-black';
  ingredient_refs: string[];
  preview_image?: string;
}

export interface ProductionPlan {
  id: string;
  project_title: string;
  logline: string;
  created_at: string;
  total_duration_sec: number;
  aspect_ratio: AspectRatio;
  visual_style: string;
  music: MusicSpec;
  ingredients: FlowIngredient[];
  scenes: StoryboardScene[];
  estimated_credits: {
    flow_music_credits: number;
    flow_video_credits: number;
    total_shots: number;
  };
}

export interface PluginConfig {
  pluginName: string;
  pluginVersion: string;
  workspaceDir: string;
  connectionMethod: ConnectionMethod;
  permissionMode: PermissionMode;
  maxCreditBudget: number;
  npxPath: string;
  useAbsoluteNpx: boolean;
  audioOutputDir: string;
  videoOutputDir: string;
  finalOutputFile: string;
  targetResolution: '1920x1080' | '1280x720' | '1080x1920';
  targetFps: 24 | 30 | 60;
  targetLufs: number;
  crossfadeSec: number;
  enableBeatSnapping: boolean;
}

export type StreamStepStatus =
  | 'idle'
  | 'running'
  | 'checkpoint'
  | 'auth-paused'
  | 'completed'
  | 'error';

export interface SubagentStep {
  id: string;
  stream: 'audio' | 'video' | 'assembly';
  title: string;
  targetUrl?: string;
  toolOrCommand: string;
  estimatedCredits?: number;
  status: StreamStepStatus;
  outputPath?: string;
  detail: string;
}

export interface ValidationCheck {
  id: string;
  file: string;
  severity: 'pass' | 'warning' | 'error';
  rule: string;
  message: string;
}

export interface UploadedClip {
  id: string;
  sceneId: string;
  name: string;
  url: string;
  durationSec: number;
  type: 'video' | 'image';
}
