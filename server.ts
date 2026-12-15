import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { validateWorkspace } from './src/lib/pluginGenerator.ts';
import type { PluginConfig, ProductionPlan } from './src/types/orchestrator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message: 'Gemini API key is not configured in Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API key rejected by Gemini. Please verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: `Director Planner request failed: ${raw.slice(0, 220)}`,
  };
}

function sanitizeString(value: unknown, maxLen = 600): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Director Planner: Generate complete unified production_plan.json
  app.post('/api/plan/generate', async (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 1200);
    if (!prompt || prompt.length < 4) {
      res.status(400).json({ error: 'Please provide a creative prompt of at least 4 characters.' });
      return;
    }

    const durationSec = clampNumber(req.body?.durationSec, 15, 180, 60);
    const bpm = clampNumber(req.body?.bpm, 60, 180, 118);
    const genre = sanitizeString(req.body?.genre, 120) || 'Analog Synthwave';
    const visualStyle =
      sanitizeString(req.body?.visualStyle, 160) || '35mm anamorphic cinema, moody natural shadows';
    const instrumentalOnly = Boolean(req.body?.instrumentalOnly);
    const rawAspect = req.body?.aspectRatio;
    const aspectRatio: '16:9' | '9:16' | '1:1' =
      rawAspect === '9:16' || rawAspect === '1:1' ? rawAspect : '16:9';
    const sceneCount = clampNumber(req.body?.sceneCount, 4, 12, Math.max(4, Math.min(8, Math.round(durationSec / 8))));

    try {
      const ai = getGeminiClient();

      const systemInstruction = `You are a senior music video director and Google Antigravity orchestration planner.
Produce a tightly synchronized JSON production plan that drives two parallel platforms simultaneously:
1. Google Flow Music (flowmusic.app, Lyria 3 Pro / 3.5) for the full song.
2. Google Flow (flow.google.com) for multi-scene video shots with consistent character/environment ingredients.

Rules:
- The scenes array must contain exactly ${sceneCount} sequential shots whose start_sec and end_sec cover 0 to ${durationSec} seconds cleanly without gaps.
- Each scene duration_sec should be realistic for Google Flow clips (typically 5 to 10 seconds, summing to ${durationSec}s).
- Every scene visual prompt must reference the defined ingredients by name for character and environment consistency.
- Music structure sections must align chronologically from 0 to ${durationSec} seconds.
- If instrumental_only is true, write concise instrumental cue descriptions in lyrics (e.g. "[Instrumental — warm Juno pad swells with filtered kick]").
- Keep all descriptions vivid, specific, and filmic.`;

      const userMessage = `Create a unified music video production plan:
Creative Concept: ${prompt}
Target Duration: ${durationSec} seconds
Target BPM: ${bpm}
Genre: ${genre}
Visual Style: ${visualStyle}
Aspect Ratio: ${aspectRatio}
Instrumental Only: ${instrumentalOnly ? 'Yes' : 'No (include full structured lyrics)'}
Target Shot Count: ${sceneCount}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: userMessage,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              project_title: { type: Type.STRING },
              logline: { type: Type.STRING },
              visual_style: { type: Type.STRING },
              music: {
                type: Type.OBJECT,
                properties: {
                  style_prompt: { type: Type.STRING },
                  genre: { type: Type.STRING },
                  mood: { type: Type.STRING },
                  target_bpm: { type: Type.INTEGER },
                  musical_key: { type: Type.STRING },
                  instrumental_only: { type: Type.BOOLEAN },
                  vocal_style: { type: Type.STRING },
                  model_target: { type: Type.STRING },
                  structure: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        section: { type: Type.STRING },
                        start_sec: { type: Type.NUMBER },
                        end_sec: { type: Type.NUMBER },
                        energy_level: { type: Type.STRING },
                        lyrics: { type: Type.STRING },
                        instrumentation_notes: { type: Type.STRING },
                      },
                      required: [
                        'section',
                        'start_sec',
                        'end_sec',
                        'energy_level',
                        'lyrics',
                        'instrumentation_notes',
                      ],
                    },
                  },
                },
                required: [
                  'style_prompt',
                  'genre',
                  'mood',
                  'target_bpm',
                  'musical_key',
                  'instrumental_only',
                  'vocal_style',
                  'model_target',
                  'structure',
                ],
              },
              ingredients: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    role: { type: Type.STRING },
                    visual_description: { type: Type.STRING },
                  },
                  required: ['id', 'name', 'role', 'visual_description'],
                },
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    title: { type: Type.STRING },
                    section_ref: { type: Type.STRING },
                    start_sec: { type: Type.NUMBER },
                    end_sec: { type: Type.NUMBER },
                    duration_sec: { type: Type.NUMBER },
                    prompt: { type: Type.STRING },
                    camera_movement: { type: Type.STRING },
                    lighting: { type: Type.STRING },
                    transition: { type: Type.STRING },
                    ingredient_refs: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: [
                    'id',
                    'title',
                    'section_ref',
                    'start_sec',
                    'end_sec',
                    'duration_sec',
                    'prompt',
                    'camera_movement',
                    'lighting',
                    'transition',
                    'ingredient_refs',
                  ],
                },
              },
            },
            required: ['project_title', 'logline', 'visual_style', 'music', 'ingredients', 'scenes'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const validRoles = new Set(['character', 'environment', 'prop', 'lighting']);
      const validTransitions = new Set(['cut', 'crossfade', 'match-cut', 'dip-to-black']);
      const validEnergy = new Set(['low', 'medium', 'high', 'peak']);

      const scenes = Array.isArray(parsed.scenes)
        ? parsed.scenes.map((s: Record<string, unknown>, i: number) => ({
            id: `scene_${String(i + 1).padStart(2, '0')}`,
            title: sanitizeString(s.title, 120) || `Shot ${i + 1}`,
            section_ref: sanitizeString(s.section_ref, 60) || 'Verse',
            start_sec: Number(s.start_sec) || 0,
            end_sec: Number(s.end_sec) || 8,
            duration_sec: Math.max(2, Number(s.duration_sec) || 8),
            prompt: sanitizeString(s.prompt, 800),
            camera_movement: sanitizeString(s.camera_movement, 140) || 'Slow dolly forward',
            lighting: sanitizeString(s.lighting, 140) || 'Natural atmospheric backlight',
            transition: validTransitions.has(String(s.transition))
              ? (String(s.transition) as 'cut' | 'crossfade' | 'match-cut' | 'dip-to-black')
              : 'crossfade',
            ingredient_refs: Array.isArray(s.ingredient_refs)
              ? s.ingredient_refs.map((r) => sanitizeString(r, 60)).filter(Boolean)
              : [],
          }))
        : [];

      const plan: ProductionPlan = {
        id: `prod_${Date.now()}`,
        project_title: sanitizeString(parsed.project_title, 120) || 'Untitled Production',
        logline: sanitizeString(parsed.logline, 360) || prompt,
        created_at: new Date().toISOString(),
        total_duration_sec: durationSec,
        aspect_ratio: aspectRatio,
        visual_style: sanitizeString(parsed.visual_style, 200) || visualStyle,
        music: {
          style_prompt: sanitizeString(parsed.music?.style_prompt, 600),
          genre: sanitizeString(parsed.music?.genre, 100) || genre,
          mood: sanitizeString(parsed.music?.mood, 120) || 'Atmospheric',
          target_bpm: clampNumber(parsed.music?.target_bpm, 60, 180, bpm),
          musical_key: sanitizeString(parsed.music?.musical_key, 30) || 'A Minor',
          instrumental_only: instrumentalOnly,
          vocal_style:
            sanitizeString(parsed.music?.vocal_style, 140) ||
            (instrumentalOnly ? 'Instrumental only' : 'Expressive intimate vocal'),
          model_target: parsed.music?.model_target === 'Lyria 3.5' ? 'Lyria 3.5' : 'Lyria 3 Pro',
          structure: Array.isArray(parsed.music?.structure)
            ? parsed.music.structure.map((st: Record<string, unknown>) => ({
                section: sanitizeString(st.section, 60) || 'Section',
                start_sec: Number(st.start_sec) || 0,
                end_sec: Number(st.end_sec) || 15,
                energy_level: validEnergy.has(String(st.energy_level))
                  ? (String(st.energy_level) as 'low' | 'medium' | 'high' | 'peak')
                  : 'medium',
                lyrics: sanitizeString(st.lyrics, 900),
                instrumentation_notes: sanitizeString(st.instrumentation_notes, 300),
              }))
            : [],
        },
        ingredients: Array.isArray(parsed.ingredients)
          ? parsed.ingredients.map((ing: Record<string, unknown>, i: number) => ({
              id: sanitizeString(ing.id, 40) || `ing_${i + 1}`,
              name: sanitizeString(ing.name, 80) || `Ingredient ${i + 1}`,
              role: validRoles.has(String(ing.role))
                ? (String(ing.role) as 'character' | 'environment' | 'prop' | 'lighting')
                : 'character',
              visual_description: sanitizeString(ing.visual_description, 400),
            }))
          : [],
        scenes,
        estimated_credits: {
          flow_music_credits: durationSec > 90 ? 15 : 10,
          flow_video_credits: scenes.length * 20,
          total_shots: scenes.length,
        },
      };

      res.json({ plan });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Refine a single storyboard scene prompt while keeping Flow ingredient consistency
  app.post('/api/plan/refine-scene', async (req: Request, res: Response) => {
    const scene = req.body?.scene;
    const instruction = sanitizeString(req.body?.instruction, 400);
    const visualStyle = sanitizeString(req.body?.visualStyle, 200);
    const ingredients = Array.isArray(req.body?.ingredients) ? req.body.ingredients : [];

    if (!scene || !instruction) {
      res.status(400).json({ error: 'Both scene data and a refinement instruction are required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Refine this Google Flow video shot prompt based on the director's note.
Visual Style: ${visualStyle}
Locked Ingredients: ${JSON.stringify(ingredients.slice(0, 8))}
Current Scene: ${JSON.stringify({
          title: sanitizeString(scene.title, 120),
          prompt: sanitizeString(scene.prompt, 800),
          camera_movement: sanitizeString(scene.camera_movement, 140),
          lighting: sanitizeString(scene.lighting, 140),
        })}
Director Note: ${instruction}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              prompt: { type: Type.STRING },
              camera_movement: { type: Type.STRING },
              lighting: { type: Type.STRING },
            },
            required: ['title', 'prompt', 'camera_movement', 'lighting'],
          },
        },
      });

      const refined = JSON.parse((response.text ?? '{}').trim());
      res.json({
        title: sanitizeString(refined.title, 120) || scene.title,
        prompt: sanitizeString(refined.prompt, 800) || scene.prompt,
        camera_movement: sanitizeString(refined.camera_movement, 140) || scene.camera_movement,
        lighting: sanitizeString(refined.lighting, 140) || scene.lighting,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Validate Antigravity plugin configuration & MCP schema
  app.post('/api/plugin/validate', (req: Request, res: Response) => {
    const config = req.body?.config as PluginConfig | undefined;
    const plan = req.body?.plan as ProductionPlan | undefined;
    const customMcpJson = typeof req.body?.customMcpJson === 'string' ? req.body.customMcpJson : undefined;

    if (!config || !plan) {
      res.status(400).json({ error: 'Plugin configuration and production plan are required.' });
      return;
    }

    const checks = validateWorkspace(config, plan, customMcpJson);
    const hasErrors = checks.some((c) => c.severity === 'error');
    res.json({ valid: !hasErrors, checks });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FlowSync Orchestrator listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
