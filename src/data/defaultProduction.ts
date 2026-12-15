import type { PluginConfig, ProductionPlan } from '../types/orchestrator';

export const DEFAULT_SCENE_IMAGES = [
  '/src/assets/images/storyboard_scene_rain_street_1797263879646.jpg',
  '/src/assets/images/storyboard_scene_train_window_1797263881971.jpg',
  '/src/assets/images/storyboard_scene_synth_studio_1797263852193.jpg',
  '/src/assets/images/storyboard_scene_rooftop_skyline_1797263830744.jpg',
];

export const DEFAULT_PLUGIN_CONFIG: PluginConfig = {
  pluginName: 'flow-av-orchestrator',
  pluginVersion: '1.0.0',
  workspaceDir: 'music-video-studio',
  connectionMethod: 'hybrid-mcp',
  permissionMode: 'checkpoint',
  maxCreditBudget: 180,
  npxPath: '/usr/local/bin/npx',
  useAbsoluteNpx: true,
  audioOutputDir: './assets/audio',
  videoOutputDir: './assets/video',
  finalOutputFile: './output/final_music_video.mp4',
  targetResolution: '1920x1080',
  targetFps: 30,
  targetLufs: -14,
  crossfadeSec: 0.4,
  enableBeatSnapping: true,
};

export const DEFAULT_PRODUCTION_PLAN: ProductionPlan = {
  id: 'prod_shinjuku_rain',
  project_title: 'Midnight Rain in Shinjuku',
  logline:
    'A solitary Tokyo producer travels across rain-drenched backstreets and late-night rail lines before laying down an analog synthwave hymn overlooking the skyline.',
  created_at: '2026-12-14T08:00:00.000Z',
  total_duration_sec: 64,
  aspect_ratio: '16:9',
  visual_style: '35mm anamorphic cinema, Wong Kar-wai rain reflections, warm tungsten amber against slate-blue night shadows',
  music: {
    style_prompt:
      'Atmospheric analog synthwave, 120 BPM, A minor, warm Juno-106 chords, crisp LinnDrum snare with gated reverb, tape-saturated bassline, subtle Tokyo rain field recording under intro, intimate breathy vocals',
    genre: 'Analog Synthwave',
    mood: 'Melancholic, nostalgic, kinetic',
    target_bpm: 120,
    musical_key: 'A Minor',
    instrumental_only: false,
    vocal_style: 'Warm intimate baritone with subtle tape delay',
    model_target: 'Lyria 3 Pro',
    structure: [
      {
        section: 'Intro',
        start_sec: 0,
        end_sec: 16,
        energy_level: 'low',
        lyrics:
          'Paper lanterns bleeding gold across the wet asphalt,\nEvery train door closing on the words we never called.',
        instrumentation_notes: 'Rain ambience, filtered analog pad swell, soft pulsing eighth-note bass enters at 8s',
      },
      {
        section: 'Verse 1',
        start_sec: 16,
        end_sec: 32,
        energy_level: 'medium',
        lyrics:
          'Headphones on the Yamanote glass,\nSodium streaks and silhouettes drifting past.\nI carry midnight inside a single chord,\nTuning the static till the city feels warm.',
        instrumentation_notes: 'Tight drum machine groove locks in at 120 BPM with crisp rimshot and arpeggiated synth',
      },
      {
        section: 'Chorus',
        start_sec: 32,
        end_sec: 48,
        energy_level: 'peak',
        lyrics:
          'Hold the signal in the pouring rain,\nAmber windows calling out your name.\nPatch the wire from the roof to the street,\nEvery drop falls right on the beat.',
        instrumentation_notes: 'Full wide stereo chorus synth, punchy gated snare, soaring lead melody',
      },
      {
        section: 'Outro',
        start_sec: 48,
        end_sec: 64,
        energy_level: 'low',
        lyrics:
          'Fog lifts slow over Shinjuku West,\nOne red beacon left to keep the rest.',
        instrumentation_notes: 'Drums strip away at 56s, leaving warm analog pad and fading rain texture',
      },
    ],
  },
  ingredients: [
    {
      id: 'ing_protagonist',
      name: 'Kenji (Producer)',
      role: 'character',
      visual_description:
        'Late-20s Japanese musician in matte charcoal rain parka, black canvas backpack, studio headphones around neck or ears, understated natural expression.',
    },
    {
      id: 'ing_alley',
      name: 'Omoide Rain Alley',
      role: 'environment',
      visual_description:
        'Narrow wet Shinjuku backstreet lined with weathered cedar izakaya facades, warm glowing amber lanterns, mirror-like dark asphalt puddles.',
    },
    {
      id: 'ing_synth',
      name: 'Modular Tape Console',
      role: 'prop',
      visual_description:
        'Brushed dark metal desktop analog synthesizer patched with red, yellow, and black cables beside a warm tungsten gooseneck desk lamp.',
    },
    {
      id: 'ing_skyline',
      name: 'Shinjuku Mist Rooftop',
      role: 'environment',
      visual_description:
        'Rain-slicked concrete rooftop framed by steel guardrails facing towering Shinjuku office skyscrapers draped in low nocturnal clouds and red aviation beacons.',
    },
  ],
  scenes: [
    {
      id: 'scene_01',
      title: 'Lantern Alley Walk',
      section_ref: 'Intro',
      start_sec: 0,
      end_sec: 8,
      duration_sec: 8,
      prompt:
        '35mm anamorphic tracking shot behind Kenji (Producer) walking down Omoide Rain Alley under a clear vinyl umbrella, warm amber lanterns shimmering in dark puddles, mist curling through wooden eaves, steady nocturnal rain.',
      camera_movement: 'Slow Steadicam push-in from waist height',
      lighting: 'Warm amber practical lanterns balanced against cool slate twilight sky',
      transition: 'crossfade',
      ingredient_refs: ['Kenji (Producer)', 'Omoide Rain Alley'],
      preview_image: DEFAULT_SCENE_IMAGES[0],
    },
    {
      id: 'scene_02',
      title: 'Puddle Reflection Shift',
      section_ref: 'Intro',
      start_sec: 8,
      end_sec: 16,
      duration_sec: 8,
      prompt:
        'Low-angle 35mm close shot skimming across wet asphalt in Omoide Rain Alley as raindrops ripple amber lantern reflections, Kenji (Producer) stepping past frame in soft foreground bokeh.',
      camera_movement: 'Low glide tilt-up revealing receding alleyway',
      lighting: 'High-contrast specular reflections on dark wet stone',
      transition: 'match-cut',
      ingredient_refs: ['Kenji (Producer)', 'Omoide Rain Alley'],
      preview_image: DEFAULT_SCENE_IMAGES[0],
    },
    {
      id: 'scene_03',
      title: 'Late Commuter Glass',
      section_ref: 'Verse 1',
      start_sec: 16,
      end_sec: 24,
      duration_sec: 8,
      prompt:
        'Side profile 35mm medium shot inside a quiet Tokyo commuter train; Kenji (Producer) sits wearing studio headphones gazing through rain-streaked glass at blurred sodium streetlights outside.',
      camera_movement: 'Gentle handheld sway synced to rail rhythm',
      lighting: 'Cool interior cabin fluorescent softened by warm passing exterior streaks',
      transition: 'cut',
      ingredient_refs: ['Kenji (Producer)'],
      preview_image: DEFAULT_SCENE_IMAGES[1],
    },
    {
      id: 'scene_04',
      title: 'Passing Station Blur',
      section_ref: 'Verse 1',
      start_sec: 24,
      end_sec: 32,
      duration_sec: 8,
      prompt:
        'Tight rack-focus 35mm shot from diagonal raindrops on the train window to Kenji (Producer) nodding subtly on the 120 BPM downbeat, instrument gig bag resting beside him.',
      camera_movement: 'Subtle rack focus from glass droplets to silhouette',
      lighting: 'Intermittent amber station lights sweeping across cheekbone',
      transition: 'crossfade',
      ingredient_refs: ['Kenji (Producer)'],
      preview_image: DEFAULT_SCENE_IMAGES[1],
    },
    {
      id: 'scene_05',
      title: 'Patch Cable Drop',
      section_ref: 'Chorus',
      start_sec: 32,
      end_sec: 40,
      duration_sec: 8,
      prompt:
        'Intimate 35mm close-up of Kenji (Producer) hands patching a yellow cable into Modular Tape Console and sliding faders upward, rain-beaded apartment window sparkling with city bokeh behind.',
      camera_movement: 'Slow orbital dolly left across fader bank',
      lighting: 'Focused warm tungsten desk lamp against deep blue rain window',
      transition: 'cut',
      ingredient_refs: ['Kenji (Producer)', 'Modular Tape Console'],
      preview_image: DEFAULT_SCENE_IMAGES[2],
    },
    {
      id: 'scene_06',
      title: 'Analog Filter Swell',
      section_ref: 'Chorus',
      start_sec: 40,
      end_sec: 48,
      duration_sec: 8,
      prompt:
        'Macro 35mm detail of fingers sweeping cutoff knobs on Modular Tape Console as subtle amber LED meters pulse in tempo, reflection of raindrops visible on brushed dark faceplate.',
      camera_movement: 'Crisp push-in on hand and illuminated faders',
      lighting: 'Warm tungsten rim light with shallow f/1.4 bokeh',
      transition: 'match-cut',
      ingredient_refs: ['Modular Tape Console'],
      preview_image: DEFAULT_SCENE_IMAGES[2],
    },
    {
      id: 'scene_07',
      title: 'Rooftop Mist Horizon',
      section_ref: 'Outro',
      start_sec: 48,
      end_sec: 56,
      duration_sec: 8,
      prompt:
        'Wide cinematic anamorphic establishing view across Shinjuku Mist Rooftop, wet concrete reflecting distant office towers wrapped in drifting midnight fog, subtle rain streaks caught in backlight.',
      camera_movement: 'Slow crane drift upward over steel guardrail',
      lighting: 'Muted steel-blue night haze punctuated by amber windows and red beacons',
      transition: 'crossfade',
      ingredient_refs: ['Shinjuku Mist Rooftop'],
      preview_image: DEFAULT_SCENE_IMAGES[3],
    },
    {
      id: 'scene_08',
      title: 'Final Beacon Fade',
      section_ref: 'Outro',
      start_sec: 56,
      end_sec: 64,
      duration_sec: 8,
      prompt:
        'Static wide contemplative frame from Shinjuku Mist Rooftop as rain softens into fine mist, Kenji (Producer) standing quietly near the far railing looking out over the glowing towers.',
      camera_movement: 'Locked tripod frame with gentle atmospheric drift',
      lighting: 'Balanced nocturnal twilight fading calmly toward dark silhouette',
      transition: 'dip-to-black',
      ingredient_refs: ['Kenji (Producer)', 'Shinjuku Mist Rooftop'],
      preview_image: DEFAULT_SCENE_IMAGES[3],
    },
  ],
  estimated_credits: {
    flow_music_credits: 10,
    flow_video_credits: 160,
    total_shots: 8,
  },
};

export const PRESET_PROMPTS = [
  {
    label: 'Tokyo Synthwave Rain',
    prompt: 'Moody analog synthwave track about midnight rain in Shinjuku, 64 seconds, 120 BPM, solitary producer riding the late train to a rooftop skyline',
    genre: 'Analog Synthwave',
    bpm: 120,
    durationSec: 64,
    visualStyle: '35mm anamorphic cinema, wet reflections, warm tungsten amber against slate-blue night',
    instrumentalOnly: false,
  },
  {
    label: 'Desert Acoustic Roadtrip',
    prompt: 'Warm indie folk acoustic ballad crossing Mojave desert highways at golden hour, vintage camper van, dust clouds, campfire dusk',
    genre: 'Indie Folk Acoustic',
    bpm: 96,
    durationSec: 48,
    visualStyle: 'Kodak Portra 400 16mm film, golden hour sun flare, organic earth tones',
    instrumentalOnly: false,
  },
  {
    label: 'Minimalist Piano Architecture',
    prompt: 'Contemplative neoclassical solo piano and cello piece set inside brutalist concrete museums and sunlit rain courtyards',
    genre: 'Neoclassical Ambient',
    bpm: 78,
    durationSec: 48,
    visualStyle: 'High-contrast architectural editorial film, dramatic window shadows, Leica 35mm',
    instrumentalOnly: true,
  },
];
