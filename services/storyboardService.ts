import { GoogleGenAI, Type } from '@google/genai';
import {
  MAX_DYNAMIC_SCENES,
  MIN_DYNAMIC_SCENES,
  STYLE_LOCK,
  SYSTEM_INSTRUCTION,
  TARGET_AR_MAX_WORDS,
  TARGET_AR_MIN_WORDS,
  TARGET_MAX_WORDS,
  TARGET_MIN_WORDS,
  type ParableStoryboard,
  type StoryBible,
  type StoryBibleCharacter,
  type StoryBibleLocation,
  type StoryContext,
  type StoryPacingMode,
  type StoryboardScene,
} from '../src/types/storyboard.ts';
import {
  applyStyleLock,
  detectConflictingStyleKeywords,
  detectPastedOutlineSceneCount,
  scrubConflictingStyleTokens,
} from '../src/utils/editorial.ts';

export const STORYBOARD_MODEL = 'gemini-3.8-flash';
const FALLBACK_STORYBOARD_MODEL = 'gemini-4-hydrogen';

export function createGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isHardQuotaError(rawMessage: string): boolean {
  const lower = (rawMessage || '').toLowerCase();
  return (
    lower.includes('limit: 0') ||
    lower.includes('perday') ||
    lower.includes('per_day') ||
    lower.includes('daily') ||
    lower.includes('free_tier') ||
    lower.includes('billing') ||
    lower.includes('spending cap') ||
    lower.includes('spend cap') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('plan and billing')
  );
}

function extractCleanGeminiDetail(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  // Try parsing embedded JSON error payload from @google/genai SDK
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { message?: string; status?: string };
        message?: string;
      };
      const nestedMsg = parsed?.error?.message || parsed?.message;
      if (typeof nestedMsg === 'string' && nestedMsg.trim()) {
        return nestedMsg.trim().replace(/\s+/g, ' ').slice(0, 320);
      }
    } catch {
      // Fall back to raw text
    }
  }
  return trimmed.replace(/\s+/g, ' ').slice(0, 320);
}

/**
 * Retries transient Gemini API rate limits (429 / RESOURCE_EXHAUSTED) and temporary
 * availability hiccups (503 / UNAVAILABLE) with short backoff — skipping hard quota/billing limits.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 2,
  baseBackoffMs = 1500
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (isHardQuotaError(msg)) {
        throw err;
      }
      const isRetryable =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('overloaded');
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, baseBackoffMs * Math.pow(2, attempt - 1))
      );
    }
  }
  throw lastError;
}

export function mapGeminiError(err: unknown): {
  status: number;
  message: string;
  retryable?: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  const detail = extractCleanGeminiDetail(raw);

  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 500, message: raw, retryable: false };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message:
        detail && !detail.includes('API_KEY')
          ? `Gemini API permission error: ${detail} Check your API key in Settings > Secrets.`
          : 'Unable to authenticate with the Gemini API. Please check your API key in the Settings > Secrets panel.',
      retryable: false,
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    const hardQuota = isHardQuotaError(raw);
    return {
      status: 429,
      message: hardQuota
        ? `Gemini API quota exhausted (${detail || 'check your billing/quota in Settings > Secrets'}).`
        : `Gemini API rate limit reached (${detail || 'too many requests'}). Please wait a moment and try again, or verify your quota in Settings > Secrets.`,
      retryable: !hardQuota,
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('overloaded')) {
    return {
      status: 503,
      message: `Gemini service temporarily unavailable (${detail || '503'}). Please retry in a few seconds.`,
      retryable: true,
    };
  }
  return {
    status: 500,
    message: detail || 'An unexpected error occurred while communicating with Gemini.',
    retryable: false,
  };
}

/**
 * Scrubs any conflicting live-action, film-stock, 8k, or third-party AI generator keywords
 * (e.g., "photorealistic", "35mm film", "8k", "Sora", "Midjourney") and enforces the active
 * Series Art Style suffix verbatim.
 */
export function enforceStyleLock(prompt: string, seriesArtStyle: string = STYLE_LOCK): string {
  return applyStyleLock(prompt, seriesArtStyle);
}

function slugifyAnchorPart(text: string, fallback: string): string {
  const slug = (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36);
  return slug || fallback;
}

export interface PacingPlan {
  mode: StoryPacingMode;
  minScenes: number;
  maxScenes: number;
  chapterGuidance: string;
  directive: string;
}

export function resolvePacingPlan(
  rawStory: string,
  pacingMode: StoryPacingMode = 'auto'
): PacingPlan {
  if (pacingMode === 'short') {
    return {
      mode: 'short',
      minScenes: 12,
      maxScenes: 16,
      chapterGuidance: '3 to 4 consecutive narrative chapters (e.g., Act 1 through Act 4)',
      directive:
        'Compact pacing (~2–3 min): Output between 12 and 16 sequential scenes. Give every core beat a crisp dedicated frame without padding.',
    };
  }

  if (pacingMode === 'standard') {
    return {
      mode: 'standard',
      minScenes: 18,
      maxScenes: 22,
      chapterGuidance: '4 to 5 consecutive narrative chapters (e.g., Act 1 through Act 5)',
      directive:
        'Standard documentary pacing (~4–5 min): Output between 18 and 22 sequential scenes so dialogue exchanges, setting reveals, and emotional turns breathe naturally.',
    };
  }

  if (pacingMode === 'epic') {
    return {
      mode: 'epic',
      minScenes: 24,
      maxScenes: 32,
      chapterGuidance: '5 to 7 consecutive narrative chapters (e.g., Act 1 through Act 6)',
      directive:
        'Epic Multi-Act documentary pacing (~6–8 min): Output between 24 and 32 sequential scenes. Give every major act, dialogue exchange, travel sequence, time-passage beat, and visual reveal its own dedicated frame without rushing.',
    };
  }

  const words = rawStory.trim().split(/\s+/).filter(Boolean).length;
  const sentences = rawStory
    .split(/[.!?؟\n]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
  const hasEpicMultiActCues =
    /\b(cave|ashab al-kahf|people of the cave|centuries|309|tyrant|emperor|king|kingdom|journey|exile|decades|years later|voyage|dhul-qarnayn|khidr|musa|yusuf|sleepers)\b/i.test(
      rawStory
    );

  if (words >= 180 || sentences >= 12 || (hasEpicMultiActCues && words >= 55)) {
    return {
      mode: 'auto',
      minScenes: 24,
      maxScenes: 32,
      chapterGuidance: '5 to 7 consecutive narrative chapters (e.g., Act 1 through Act 6)',
      directive:
        'Auto-Detected Epic Multi-Act narrative: Break this multi-act story into 24 to 32 sequential scenes so every act, dialogue exchange, time jump, and visual reveal breathes fully without rushing key beats.',
    };
  }

  if (words >= 80 || sentences >= 5 || hasEpicMultiActCues) {
    return {
      mode: 'auto',
      minScenes: 18,
      maxScenes: 22,
      chapterGuidance: '4 to 5 consecutive narrative chapters (e.g., Act 1 through Act 5)',
      directive:
        'Auto-Detected Standard narrative: Break this story into 18 to 22 sequential scenes so each scene captures one clear narrative beat, dialogue exchange, or visual reveal.',
    };
  }

  return {
    mode: 'auto',
    minScenes: MIN_DYNAMIC_SCENES,
    maxScenes: 16,
    chapterGuidance: '3 to 4 consecutive narrative chapters (e.g., Act 1 through Act 4)',
    directive:
      'Auto-Detected Compact narrative: Break this concise story into 12 to 16 tightly paced sequential scenes where every frame advances the story cleanly.',
  };
}

function defaultChapterTitleForAct(act: string): string {
  switch (act) {
    case 'Hook':
      return 'Act 1: Opening Hook';
    case 'Setup':
      return 'Act 2: Setting the World';
    case 'Turning Point':
      return 'Act 3: The Turning Point';
    case 'Climax':
      return 'Act 4: Climax & Decree';
    case 'Reflection':
      return 'Act 5: Closing Reflection';
    default:
      return 'Act 1: Story Sequence';
  }
}

export const storyBibleSchema = {
  type: Type.OBJECT,
  required: ['series_art_style', 'characters', 'key_locations'],
  properties: {
    series_art_style: { type: Type.STRING },
    characters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'id',
          'name',
          'subject_type',
          'visual_traits',
          'reference_prompt',
          'anchor_filename',
        ],
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          subject_type: {
            type: Type.STRING,
            enum: ['animal_companion', 'human_silhouette', 'symbolic_figure'],
          },
          visual_traits: { type: Type.STRING },
          reference_prompt: { type: Type.STRING },
          anchor_filename: { type: Type.STRING },
        },
      },
    },
    key_locations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'id',
          'name',
          'architecture_and_palette',
          'lighting_mood',
          'reference_prompt',
          'anchor_filename',
        ],
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          architecture_and_palette: { type: Type.STRING },
          lighting_mood: { type: Type.STRING },
          reference_prompt: { type: Type.STRING },
          anchor_filename: { type: Type.STRING },
        },
      },
    },
  },
};

export const sceneSchema = {
  type: Type.OBJECT,
  required: [
    'scene_number',
    'act',
    'chapter_title',
    'title_en',
    'title_ar',
    'duration_sec',
    'narration_en',
    'narration_ar',
    'camera_direction',
    'sound_design',
    'image_prompt',
    'motion_prompt',
    'reverence_note',
    'present_entities',
  ],
  properties: {
    scene_number: { type: Type.INTEGER },
    act: {
      type: Type.STRING,
      enum: ['Hook', 'Setup', 'Turning Point', 'Climax', 'Reflection'],
    },
    chapter_title: { type: Type.STRING },
    title_en: { type: Type.STRING },
    title_ar: { type: Type.STRING },
    duration_sec: { type: Type.INTEGER },
    narration_en: { type: Type.STRING },
    narration_ar: { type: Type.STRING },
    camera_direction: { type: Type.STRING },
    sound_design: { type: Type.STRING },
    image_prompt: { type: Type.STRING },
    motion_prompt: { type: Type.STRING },
    reverence_note: { type: Type.STRING },
    present_entities: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
};

export const storyboardResponseSchema = {
  type: Type.OBJECT,
  required: [
    'title_en',
    'title_ar',
    'source_reference',
    'hook_strategy',
    'moral_reflection_en',
    'moral_reflection_ar',
    'youtube_titles_en',
    'youtube_titles_ar',
    'shorts_scene_range',
    'story_bible',
    'scenes',
  ],
  properties: {
    title_en: { type: Type.STRING },
    title_ar: { type: Type.STRING },
    source_reference: { type: Type.STRING },
    hook_strategy: { type: Type.STRING },
    moral_reflection_en: { type: Type.STRING },
    moral_reflection_ar: { type: Type.STRING },
    youtube_titles_en: { type: Type.ARRAY, items: { type: Type.STRING } },
    youtube_titles_ar: { type: Type.ARRAY, items: { type: Type.STRING } },
    shorts_scene_range: {
      type: Type.OBJECT,
      required: ['start_scene', 'end_scene', 'rationale', 'loop_bridge_en', 'loop_bridge_ar'],
      properties: {
        start_scene: { type: Type.INTEGER },
        end_scene: { type: Type.INTEGER },
        rationale: { type: Type.STRING },
        loop_bridge_en: { type: Type.STRING },
        loop_bridge_ar: { type: Type.STRING },
      },
    },
    story_bible: storyBibleSchema,
    scenes: {
      type: Type.ARRAY,
      items: sceneSchema,
    },
  },
};

function normalizeStoryBible(
  rawBible: Partial<StoryBible> | undefined,
  seriesArtStyle: string
): StoryBible {
  const rawChars = Array.isArray(rawBible?.characters) ? rawBible.characters : [];
  const rawLocs = Array.isArray(rawBible?.key_locations) ? rawBible.key_locations : [];

  const characters: StoryBibleCharacter[] = rawChars.map((ch, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const cleanName = ch.name?.trim() || `Recurring Subject ${num}`;
    const slug = slugifyAnchorPart(cleanName, `subject_${num}`);
    const validType =
      ch.subject_type === 'animal_companion' ||
      ch.subject_type === 'human_silhouette' ||
      ch.subject_type === 'symbolic_figure'
        ? ch.subject_type
        : 'human_silhouette';

    return {
      id: ch.id?.trim() || `char_${num}_${slug}`,
      name: cleanName,
      subject_type: validType,
      visual_traits: scrubConflictingStyleTokens(ch.visual_traits || ''),
      reference_prompt: enforceStyleLock(
        ch.reference_prompt || `${cleanName}, ${ch.visual_traits || ''}`,
        seriesArtStyle
      ),
      anchor_filename: `anchor_char_${num}_${slug}.png`,
      reference_image_url: ch.reference_image_url,
    };
  });

  const key_locations: StoryBibleLocation[] = rawLocs.map((loc, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const cleanName = loc.name?.trim() || `Key Location ${num}`;
    const slug = slugifyAnchorPart(cleanName, `location_${num}`);

    return {
      id: loc.id?.trim() || `loc_${num}_${slug}`,
      name: cleanName,
      architecture_and_palette: scrubConflictingStyleTokens(
        loc.architecture_and_palette || ''
      ),
      lighting_mood: scrubConflictingStyleTokens(
        loc.lighting_mood || 'Warm burnished gold lantern light against lapis twilight'
      ),
      reference_prompt: enforceStyleLock(
        loc.reference_prompt || `${cleanName}, ${loc.architecture_and_palette || ''}`,
        seriesArtStyle
      ),
      anchor_filename: `anchor_loc_${num}_${slug}.png`,
      reference_image_url: loc.reference_image_url,
    };
  });

  return {
    series_art_style: seriesArtStyle,
    characters,
    key_locations,
  };
}

/**
 * Normalizes a scene's `present_entities` list against the Story Bible's character & location IDs
 * so only valid, explicitly present entity IDs remain attached to the scene.
 */
export function sanitizePresentEntities(
  rawEntities: unknown,
  storyBible?: StoryBible
): string[] {
  if (!Array.isArray(rawEntities)) return [];
  const validIds = new Map<string, string>();
  if (storyBible) {
    for (const c of storyBible.characters || []) {
      validIds.set(c.id.trim().toLowerCase(), c.id.trim());
    }
    for (const l of storyBible.key_locations || []) {
      validIds.set(l.id.trim().toLowerCase(), l.id.trim());
    }
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of rawEntities) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    const canonical = validIds.size > 0 ? validIds.get(lower) : trimmed;
    if (!canonical) continue;
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    cleaned.push(canonical);
  }
  return cleaned;
}

const NVIDIA_CHAT_ENDPOINT =
  'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_FALLBACK_LLM_MODELS = [
  'meta/llama-3.3-70b-instruct',
  'qwen/qwen2.5-72b-instruct',
  'meta/llama-3.1-70b-instruct',
];

function extractJsonObjectFromText(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

async function callNvidiaStructuredJsonFallback(
  contents: string,
  responseSchema: Record<string, unknown>
): Promise<string> {
  const apiKey = (process.env.NVIDIA_NIM_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('NVIDIA_NIM_API_KEY is not configured for LLM fallback.');
  }

  const schemaSummary = JSON.stringify(responseSchema).slice(0, 6000);
  let lastError = 'NVIDIA NIM LLM fallback failed.';

  for (const model of NVIDIA_FALLBACK_LLM_MODELS) {
    try {
      const response = await fetch(NVIDIA_CHAT_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.35,
          max_tokens: 4096,
          messages: [
            {
              role: 'system',
              content: `You are an award-winning Islamic 2D cartoon documentary director and bilingual Classical Fusha Arabic/English scriptwriter. Strictly obey visual reverence (never depict Prophets, Angels, or major Companions). Return ONLY a single valid JSON object matching the exact schema below—no markdown fences, no prose before or after the JSON.\n\nREQUIRED JSON SCHEMA:\n${schemaSummary}`,
            },
            {
              role: 'user',
              content: contents,
            },
          ],
        }),
      });

      if (!response.ok) {
        const errText = (await response.text().catch(() => '')).slice(0, 220);
        lastError = `NVIDIA NIM LLM (${model}) HTTP ${response.status}: ${errText}`;
        continue;
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = extractJsonObjectFromText(data.choices?.[0]?.message?.content || '');
      if (text) {
        JSON.parse(text);
        return text;
      }
      lastError = `NVIDIA NIM LLM (${model}) returned empty JSON.`;
    } catch (modelErr) {
      lastError = `NVIDIA NIM LLM (${model}): ${
        modelErr instanceof Error ? modelErr.message : String(modelErr)
      }`;
    }
  }

  throw new Error(lastError);
}

async function generateStructuredJson(
  contents: string,
  responseSchema: Record<string, unknown>
): Promise<string> {
  const tryGemini = async (): Promise<string> => {
    const ai = createGeminiClient('v1beta');

    const callModel = (model: string) =>
      withRetry(() =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema,
          },
        })
      );

    try {
      const response = await callModel(STORYBOARD_MODEL);
      return (response.text ?? '').trim();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('NOT_FOUND') || msg.includes('404')) {
        const fallbackResponse = await callModel(FALLBACK_STORYBOARD_MODEL);
        return (fallbackResponse.text ?? '').trim();
      }
      throw err;
    }
  };

  try {
    return await tryGemini();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const shouldFallbackToNvidia =
      Boolean((process.env.NVIDIA_NIM_API_KEY || '').trim()) &&
      (isHardQuotaError(msg) ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('GEMINI_API_KEY is not configured'));

    if (shouldFallbackToNvidia) {
      try {
        console.warn('[storyboard] Gemini quota/unavailable — falling back to NVIDIA NIM LLM.');
        return await callNvidiaStructuredJsonFallback(contents, responseSchema);
      } catch (nvidiaErr) {
        console.error(
          '[storyboard] NVIDIA NIM LLM fallback failed:',
          nvidiaErr instanceof Error ? nvidiaErr.message : String(nvidiaErr)
        );
      }
    }
    throw err;
  }
}

export interface GenerateStoryboardInput {
  rawStory: string;
  sourceHint?: string;
  pacingFocus?: string;
  pacingMode?: StoryPacingMode;
  seriesArtStyle?: string;
}

export async function generateStoryboard(
  input: GenerateStoryboardInput
): Promise<ParableStoryboard> {
  const {
    rawStory,
    sourceHint,
    pacingFocus,
    pacingMode = 'auto',
    seriesArtStyle = STYLE_LOCK,
  } = input;

  const plan = resolvePacingPlan(rawStory, pacingMode);
  const pastedOutlineCount = detectPastedOutlineSceneCount(rawStory);
  const detectedConflictingTerms = detectConflictingStyleKeywords(rawStory);

  const outlineExpansionRule =
    pastedOutlineCount > 0 && pastedOutlineCount < plan.minScenes
      ? `- MANDATORY OUTLINE BEAT EXPANSION: The pasted text contains approximately ${pastedOutlineCount} outline scenes/beats, which is FEWER than the selected Pacing target (${plan.minScenes}–${plan.maxScenes} scenes). DO NOT cap the storyboard at ${pastedOutlineCount} scenes! Expand every major dramatic beat (such as the city/court confrontation, quiet preparation, journey into refuge, time-passage visuals like sunlight shifting over 309 years, awakening dialogue, and marketplace coin discovery) into separate dedicated visual scenes until you reach ${plan.minScenes}–${plan.maxScenes} scenes.`
      : `- Outline Beat Expansion: If the pasted text is a pre-formatted outline or draft with fewer scenes than the selected target (${plan.minScenes}–${plan.maxScenes} scenes), NEVER cap output at the pasted outline's scene count. Expand major story beats (confrontations, dialogue exchanges, sunlight shifting across centuries, travel sequences, and marketplace revelations) into separate visual scenes to hit ${plan.minScenes}–${plan.maxScenes} scenes.`;

  const styleScrubbingRule =
    detectedConflictingTerms.length > 0
      ? `- AUTOMATIC STYLE SCRUBBING (DETECTED CONFLICTING TERMS: ${detectedConflictingTerms.slice(0, 8).join(', ')}): Completely IGNORE and discard every photorealistic, film-stock, live-action, 8k, DSLR, or third-party generator keyword (such as "photorealistic", "35mm film", "8k", "Sora", "Midjourney", "Runway", "--ar") in the pasted text. Rewrite EVERY scene image_prompt and EVERY story_bible reference_prompt strictly as cohesive 2D cartoon animation ending verbatim with: "${seriesArtStyle}"`
      : `- AUTOMATIC STYLE SCRUBBING: Completely IGNORE and strip any conflicting camera, film-stock, live-action, or generator keywords in the pasted text (such as "photorealistic", "35mm film", "8k", "Sora", "Midjourney", "Unreal Engine"). Rewrite EVERY visual prompt strictly in the active Series Art Style suffix: "${seriesArtStyle}"`;

  const userPrompt = [
    `Raw Islamic Story / Pre-Formatted Outline / Quranic Parable / Hadith to adapt into a cohesive 2D cartoon documentary storyboard:`,
    rawStory.trim(),
    sourceHint?.trim() ? `Source reference hint: ${sourceHint.trim()}` : '',
    pacingFocus?.trim() ? `Editorial rhythm focus: ${pacingFocus.trim()}` : '',
    `Dynamic Pacing, Style Scrubbing & Story Bible Directive:
- ${plan.directive}
- Exact Scene Range: Output between ${plan.minScenes} and ${plan.maxScenes} sequential scenes numbered 1 through N (hard global bounds: ${MIN_DYNAMIC_SCENES} to ${MAX_DYNAMIC_SCENES} scenes).
${outlineExpansionRule}
${styleScrubbingRule}
- STORY BIBLE ANCHOR ASSETS & CHARACTER PRESENCE FILTERING (story_bible + present_entities):
  1. story_bible.series_art_style MUST equal "${seriesArtStyle}".
  2. story_bible.characters MUST lock recurring non-human subjects and animal companions (such as the loyal brown shepherd dog in People of the Cave, flocks, mounts, or symbolic birds) AND recurring ordinary parable character silhouettes/hands (e.g., cloaked youths in silhouette, weathered hands holding an ancient silver coin). NEVER include Prophets, Angels, or major Companions.
  3. story_bible.key_locations MUST lock 2 to 5 recurring architectural & natural landmarks (such as the rugged limestone cave entrance, sunlit cavern interior, ancient city skyline, carved sandstone courtyard, or bustling market archway) so their reference PNGs unify every scene.
  4. STRICT present_entities CHECK PER SCENE: For EVERY scene, populate "present_entities" with ONLY the exact story_bible.characters[].id (and optional key_locations[].id) physically present on-screen in that exact narrative moment. NEVER include a character_id in present_entities or visually depict that character in image_prompt/motion_prompt if they are absent in that moment (e.g., NEVER render the dog or the full group of youths in a solo marketplace scene, a tyrant palace scene, or after the youths pass away). If no recurring character appears in that shot, exclude all character IDs from present_entities (use [] or location IDs only).
  5. Only reuse the visual_traits of characters whose IDs are explicitly listed in that scene's present_entities.
- Chapter Grouping (chapter_title): Group consecutive scenes into ${plan.chapterGuidance}. Every scene MUST include a clean chapter_title formatted like "Act 1: The Tyrant's Decree", "Act 4: Three Centuries of Sleep" so consecutive scenes sharing the exact same chapter_title string compile directly into YouTube Chapters.
- MANDATORY 10–14 WORD ARABIC CLAUSE SPLITTING (narration_ar):
  1. Every scene's narration_ar MUST be strictly between ${TARGET_AR_MIN_WORDS} and ${TARGET_AR_MAX_WORDS} Arabic words (5.0 to 6.5 seconds spoken, fully vocalized Classical Fusha with complete natural tashkeel) so it fits natively inside a single 6-second gemini-omni-1.2-flash video clip without looping.
  2. If a narrative beat or sentence is longer than ${TARGET_AR_MAX_WORDS} Arabic words, ALWAYS split it into two consecutive scenes with distinct camera angles (e.g., Wide Shot followed by Close-Up) and set duration_sec to 5 or 6 on each scene.
  3. Keep narration_en concise and literary so it mirrors narration_ar's tight 5–6.5s clause cleanly (no padding; max ${TARGET_MAX_WORDS} words).
- Never repeat the same moral lesson twice across any two scenes; each scene must advance visual action, dialogue, or emotional tension cleanly.
- Scene 1 must open with a dignified pattern-interrupt hook creating immediate curiosity without clickbait.
- Visual Reverence: NEVER depict Prophets, Angels, or major Companions in image_prompt, motion_prompt, or story_bible.
- EVERY scene MUST include a vivid motion_prompt describing subtle 2D cartoon motion (swaying robes, alert animal companion movement ONLY when that animal is in present_entities, flowing water, rustling palms, flickering lantern flames, hand gestures) paired with deliberate camera movement (slow push-in, crane reveal, or gentle pan).
- Identify 3 to 4 consecutive scenes in shorts_scene_range forming a self-contained ~45-second YouTube Short with a seamless loop bridge.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const rawText = await generateStructuredJson(userPrompt, storyboardResponseSchema);
  if (!rawText) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawText) as Omit<ParableStoryboard, 'id' | 'created_at'>;

  if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    throw new Error('Structured output did not contain scenes. Please try again.');
  }

  const normalizedBible = normalizeStoryBible(parsed.story_bible, seriesArtStyle);
  const boundedScenes = parsed.scenes.slice(0, MAX_DYNAMIC_SCENES);

  const normalizedScenes: StoryboardScene[] = boundedScenes.map((scene, index) => ({
    ...scene,
    scene_number: index + 1,
    chapter_title:
      scene.chapter_title?.trim() || defaultChapterTitleForAct(scene.act),
    duration_sec: Math.max(4, Math.min(12, Number(scene.duration_sec) || 6)),
    image_prompt: enforceStyleLock(scene.image_prompt, seriesArtStyle),
    motion_prompt:
      scrubConflictingStyleTokens(scene.motion_prompt || '') ||
      `Slow cinematic push-in as lantern light flickers softly across sandstone texture and distant palms sway in the evening breeze.`,
    present_entities: sanitizePresentEntities(scene.present_entities, normalizedBible),
  }));

  const maxScene = normalizedScenes.length;
  const startScene = Math.max(
    1,
    Math.min(maxScene - 2, Number(parsed.shorts_scene_range?.start_scene) || 1)
  );
  const endScene = Math.max(
    startScene + 2,
    Math.min(
      maxScene,
      Number(parsed.shorts_scene_range?.end_scene) || Math.min(maxScene, startScene + 3)
    )
  );

  const trimmedRawStory = rawStory.trim();
  const storyContext: StoryContext = {
    rawStoryText: trimmedRawStory,
    storyBible: normalizedBible,
    styleSuffix: seriesArtStyle,
  };

  return {
    ...parsed,
    id: `sb_${Date.now()}`,
    pacing_mode: pacingMode,
    created_at: new Date().toISOString(),
    youtube_titles_en: (parsed.youtube_titles_en || []).slice(0, 3),
    youtube_titles_ar: (parsed.youtube_titles_ar || []).slice(0, 3),
    shorts_scene_range: {
      ...parsed.shorts_scene_range,
      start_scene: startScene,
      end_scene: endScene,
    },
    story_bible: normalizedBible,
    raw_story_text: trimmedRawStory,
    story_context: storyContext,
    scenes: normalizedScenes,
  };
}

function formatAdjacentSceneSummary(
  label: string,
  scene?: StoryboardScene | null
): string {
  if (!scene) {
    return `${label}: (None — boundary of episode)`;
  }
  return [
    `${label} (Scene ${scene.scene_number} · ${scene.chapter_title || scene.act}):`,
    `  Title: ${scene.title_ar || scene.title_en} / ${scene.title_en}`,
    `  Arabic VO: ${scene.narration_ar}`,
    `  English Ref: ${scene.narration_en}`,
    `  Visual Frame: ${scene.image_prompt}`,
    `  Motion: ${scene.motion_prompt}`,
    ...(Array.isArray(scene.present_entities)
      ? [`  Present Entities: ${scene.present_entities.length > 0 ? scene.present_entities.join(', ') : '(none)'}`]
      : []),
  ].join('\n');
}

function formatStoryContextBlock(params: {
  storyContext?: StoryContext;
  prevScene?: StoryboardScene | null;
  nextScene?: StoryboardScene | null;
}): { contextBlock: string; activeStyleSuffix: string } {
  const { storyContext, prevScene, nextScene } = params;
  const activeStyleSuffix =
    storyContext?.styleSuffix?.trim() ||
    storyContext?.storyBible?.series_art_style?.trim() ||
    STYLE_LOCK;

  const bible = storyContext?.storyBible;
  const charLines = (bible?.characters || []).map(
    (c) =>
      `  - [${c.id}] ${c.name} (${c.subject_type}, anchor: ${c.anchor_filename}): ${c.visual_traits}`
  );
  const locLines = (bible?.key_locations || []).map(
    (l) =>
      `  - [${l.id}] ${l.name} (anchor: ${l.anchor_filename}): ${l.architecture_and_palette} | Lighting: ${l.lighting_mood}`
  );

  const rawSynopsis = (storyContext?.rawStoryText || '').trim().slice(0, 3600);

  const sections = [
    `UNIFIED EPISODE STORY CONTEXT:`,
    rawSynopsis
      ? `Master Story / Synopsis:\n${rawSynopsis}`
      : `Master Story / Synopsis: (Use scene and Bible details below.)`,
    `Locked Series Style Suffix (MANDATORY verbatim suffix for every image_prompt):\n"${activeStyleSuffix}"`,
    charLines.length > 0
      ? `Story Bible Character & Animal Anchors (MUST maintain exact IDs & visual traits):\n${charLines.join('\n')}`
      : '',
    locLines.length > 0
      ? `Story Bible Key Location Anchors (MUST maintain exact IDs & architecture):\n${locLines.join('\n')}`
      : '',
    `ADJACENT SCENE CONTINUITY:`,
    formatAdjacentSceneSummary('Previous Scene [i-1]', prevScene),
    formatAdjacentSceneSummary('Next Scene [i+1]', nextScene),
  ].filter(Boolean);

  return {
    contextBlock: sections.join('\n\n'),
    activeStyleSuffix,
  };
}

export interface RefineSceneInput {
  storyboardTitle: string;
  sourceReference: string;
  totalScenes?: number;
  scene: StoryboardScene;
  instruction: string;
  storyContext?: StoryContext;
  prevScene?: StoryboardScene | null;
  nextScene?: StoryboardScene | null;
}

export async function refineStoryboardScene(
  input: RefineSceneInput
): Promise<StoryboardScene> {
  const {
    storyboardTitle,
    sourceReference,
    totalScenes,
    scene,
    instruction,
    storyContext,
    prevScene,
    nextScene,
  } = input;
  const countLabel = totalScenes ? `${totalScenes}-scene` : 'multi-act';
  const { contextBlock, activeStyleSuffix } = formatStoryContextBlock({
    storyContext,
    prevScene,
    nextScene,
  });

  const cleanScene = {
    ...scene,
    artwork_url: undefined,
    video_url: undefined,
    video_blob: undefined,
  };

  const prompt = `Refine Scene ${scene.scene_number} of the ${countLabel} documentary storyboard "${storyboardTitle}" (${sourceReference}).

${contextBlock}

Current scene JSON:
${JSON.stringify(cleanScene, null, 2)}

Director's revision instruction:
${instruction.trim()}

Maintain all strict editorial and visual rules:
- Visual Reverence: NEVER depict Prophets, Angels, or major Companions.
- Story Bible Continuity & Character Presence Filtering (present_entities): Populate present_entities with ONLY the exact Story Bible character IDs (and optional location IDs) physically present in this exact narrative moment. Never include or visually depict absent characters (e.g., never render the dog or full group in solo marketplace/palace scenes or after the youths pass away).
- Automatic Style Scrubbing: Ignore and strip any conflicting photorealistic, 35mm film, 8k, Sora, or Midjourney keywords; end image_prompt verbatim with: "${activeStyleSuffix}"
- Keep motion_prompt vivid with subtle 2D cartoon action + camera movement.
- 10–14 Word Arabic Clause Limit: Keep narration_ar strictly ${TARGET_AR_MIN_WORDS} to ${TARGET_AR_MAX_WORDS} fully vocalized Fusha Arabic words (5.0–6.5 seconds spoken) so it fits natively inside a 6-second clip without looping, with concise matching narration_en (max ${TARGET_MAX_WORDS} words, target ${TARGET_MIN_WORDS} words or fewer).
- Preserve scene_number (${scene.scene_number}) and chapter_title ("${scene.chapter_title}") unless the director explicitly asked to change the chapter title.`;

  const rawText = await generateStructuredJson(prompt, sceneSchema);
  if (!rawText) {
    throw new Error('Gemini returned an empty scene revision.');
  }

  const revised = JSON.parse(rawText) as StoryboardScene;
  return {
    ...revised,
    scene_number: scene.scene_number,
    chapter_title: revised.chapter_title?.trim() || scene.chapter_title,
    artwork_url: scene.artwork_url,
    video_url: scene.video_url,
    video_blob: scene.video_blob,
    video_mime_type: scene.video_mime_type,
    video_engine_label: scene.video_engine_label,
    video_duration_sec: scene.video_duration_sec,
    image_prompt: enforceStyleLock(revised.image_prompt, activeStyleSuffix),
    motion_prompt:
      scrubConflictingStyleTokens(revised.motion_prompt || '') || scene.motion_prompt,
    present_entities: sanitizePresentEntities(
      revised.present_entities,
      storyContext?.storyBible
    ),
  };
}

export interface ExtendMotionInput {
  storyboardTitle: string;
  sourceReference: string;
  scene: StoryboardScene;
  videoDurationSec: number;
  speakerDurationSec: number;
  storyContext?: StoryContext;
  prevScene?: StoryboardScene | null;
  nextScene?: StoryboardScene | null;
}

export interface ExtendedMotionResult {
  motion_prompt: string;
  split_suggestion?: string;
}

const extendedMotionSchema = {
  type: Type.OBJECT,
  properties: {
    motion_prompt: {
      type: Type.STRING,
      description:
        'Enriched 2D cartoon animation motion prompt with TWO distinct sequential visual action beats and deliberate camera progression so the scene holds visual interest across the longer Arabic voiceover.',
    },
    split_suggestion: {
      type: Type.STRING,
      description:
        'Optional concise suggestion (1-2 sentences) explaining where to split the Arabic narration into two scenes if the spoken track is much longer than the clip.',
    },
  },
  required: ['motion_prompt'],
};

function findNaturalArabicSplitIndex(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 4) return Math.max(1, Math.floor(words.length / 2));

  const mid = words.length / 2;
  let bestIdx = Math.round(mid);
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 2; i < words.length - 1; i++) {
    const prevWord = words[i - 1];
    const currWord = words[i];
    const dist = Math.abs(i - mid);
    let bonus = 0;
    if (/[،؛.؟!:]$/.test(prevWord)) {
      bonus = -3.0;
    } else if (/^(وَ|فَ|ثُمَّ|ثُمّ|أَمَّا|لَكِنَّ|حَتَّى|عِنْدَمَا|بَيْنَمَا)/.test(currWord)) {
      bonus = -1.8;
    }
    const score = dist + bonus;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function splitTextAtNaturalClause(text: string): [string, string] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= 2) {
    return [text.trim(), text.trim()];
  }
  const splitIdx = findNaturalArabicSplitIndex(text);
  return [
    words.slice(0, splitIdx).join(' ').trim(),
    words.slice(splitIdx).join(' ').trim(),
  ];
}

function pickComplementaryBeat2(scene: StoryboardScene, nextScene?: StoryboardScene | null): string {
  const combined = `${scene.motion_prompt || ''} ${scene.camera_direction || ''} ${scene.image_prompt || ''}`.toLowerCase();

  let cameraMove = 'slow tilt upward to reveal the surrounding architecture and twilight sky';
  if (/tilt\s*up|crane\s*up|rise|skyward/.test(combined)) {
    cameraMove = 'gentle horizontal pan right across the warm painted stonework';
  } else if (/pan\s*right|track\s*right/.test(combined)) {
    cameraMove = 'measured slow push-in toward the focal light source';
  } else if (/push[\s-]?in|zoom\s*in|dolly\s*in/.test(combined)) {
    cameraMove = 'graceful pull-back reveal opening up the atmospheric depth of the scene';
  } else if (/pull[\s-]?back|zoom\s*out|wide\s+reveal/.test(combined)) {
    cameraMove = 'steady pan left gliding along the layered foreground shadows';
  }

  const atmosphericDetails: string[] = [];
  if (/lantern|flame|candle|fire|glow|ember|torch/.test(combined)) {
    atmosphericDetails.push('warm lantern light flickering softly across the textured walls');
  }
  if (/wind|breeze|desert|sand|dune|palm|tree|leaves|robe|cloak/.test(combined)) {
    atmosphericDetails.push('gentle desert wind rippling through robes and foliage');
  }
  if (/water|river|stream|garden|fountain|rain|sea|wave/.test(combined)) {
    atmosphericDetails.push('shimmering water ripples catching burnished gold reflections');
  }
  if (/cave|cavern|stone|limestone|mountain|rock/.test(combined)) {
    atmosphericDetails.push('drifting shafts of warm dust motes shifting across the carved limestone');
  }
  if (atmosphericDetails.length === 0) {
    atmosphericDetails.push('floating golden dust motes and subtle painterly light breathing across the frame');
  }

  const bridgeNote = nextScene?.title_en
    ? `, settling into a calm visual hold that bridges seamlessly into "${nextScene.title_en}"`
    : ', holding on a calm contemplative visual cadence';

  return `a ${cameraMove} while ${atmosphericDetails.slice(0, 2).join(' and ')}${bridgeNote}.`;
}

function buildDeterministicTwoBeatMotion(
  input: ExtendMotionInput
): ExtendedMotionResult {
  const { scene, speakerDurationSec, nextScene } = input;
  const cleanedExisting = scrubConflictingStyleTokens(
    (scene.motion_prompt || scene.camera_direction || '').trim()
  ).replace(/^Beat\s*1\s*:\s*/i, '');

  const beat1 =
    cleanedExisting ||
    'Smooth slow push-in across the painted 2D scene with gentle atmospheric movement.';
  const beat1Trimmed = beat1.endsWith('.') ? beat1 : `${beat1}.`;
  const beat2 = pickComplementaryBeat2(scene, nextScene);

  const [arHalf1, arHalf2] = splitTextAtNaturalClause(scene.narration_ar || '');
  const splitSuggestion =
    arHalf1 && arHalf2 && arHalf1 !== arHalf2
      ? `Suggested Arabic split (~${(speakerDurationSec / 2).toFixed(1)}s each): Cut after "${arHalf1}" and open the next shot on "${arHalf2}".`
      : `Consider splitting this ${speakerDurationSec.toFixed(1)}s Arabic narration into two consecutive ~6s shots (Wide Shot followed by Close-Up).`;

  return {
    motion_prompt: `Beat 1: ${beat1Trimmed} Then Beat 2: Transition smoothly into ${beat2}`,
    split_suggestion: splitSuggestion,
  };
}

/**
 * Enriches a scene's motion_prompt with a second sequential 2D cartoon action beat
 * (and optional scene-split guidance) using gemini-3.8-flash with full StoryContext
 * and adjacent scene awareness. Automatically falls back to NVIDIA NIM LLM or a
 * Story-Bible-safe two-beat director engine if Gemini quota is exhausted.
 */
export async function extendSceneMotionPrompt(
  input: ExtendMotionInput
): Promise<ExtendedMotionResult> {
  const {
    storyboardTitle,
    sourceReference,
    scene,
    videoDurationSec,
    speakerDurationSec,
    storyContext,
    prevScene,
    nextScene,
  } = input;
  const overrunSec = Math.max(0, speakerDurationSec - videoDurationSec).toFixed(1);
  const { contextBlock } = formatStoryContextBlock({
    storyContext,
    prevScene,
    nextScene,
  });

  const prompt = `You are a 2D animated Islamic documentary director refining motion choreography for "${storyboardTitle}" (${sourceReference}).

${contextBlock}

TARGET SCENE ${scene.scene_number}: "${scene.title_ar || scene.title_en}" (${scene.act})
- Current Video Clip Length: ${videoDurationSec.toFixed(1)}s
- Arabic Voiceover Length: ${speakerDurationSec.toFixed(1)}s (+${overrunSec}s longer than video)
- Arabic Narration: ${scene.narration_ar}
- English Reference: ${scene.narration_en}
- Visual Frame Prompt: ${scene.image_prompt}
- Current Motion Prompt: ${scene.motion_prompt}

TASK:
1. Rewrite "motion_prompt" into a rich, cohesive TWO-BEAT sequential 2D cartoon animation direction ("Beat 1: ... Then Beat 2: ...") that adds a second natural visual action beat and camera progression (e.g., slow push-in transitioning into a gentle tilt or atmospheric reveal of wind, flickering lanterns, drifting dust motes, flowing water, swaying palms, or animal/silhouette reaction) so the animated shot visually sustains the full ${speakerDurationSec.toFixed(1)}s Arabic narration while bridging seamlessly from Scene [i-1] to Scene [i+1].
2. Keep recurring characters, animal companions, and architectural landmarks 100% consistent with the Story Bible anchors above.
3. Strictly obey Visual Reverence: NEVER depict Prophets, Angels, or major Companions.
4. Strip any photorealistic/35mm/8k/live-action/Sora/Midjourney keywords; keep pure 2D painterly cartoon animation direction.
5. Provide a brief "split_suggestion" indicating the exact natural Arabic phrase break where this narration could optionally be split into two scenes if the director prefers two shorter cuts.`;

  try {
    const rawText = await generateStructuredJson(prompt, extendedMotionSchema);
    if (!rawText) {
      throw new Error('Gemini returned an empty extended motion prompt.');
    }

    const parsed = JSON.parse(rawText) as ExtendedMotionResult;
    const cleanedMotion =
      scrubConflictingStyleTokens(parsed.motion_prompt || '') || scene.motion_prompt;
    const cleanedSplit = parsed.split_suggestion?.trim() || undefined;

    return {
      motion_prompt: cleanedMotion,
      split_suggestion: cleanedSplit,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const isQuotaOrUnavailable =
      isHardQuotaError(msg) ||
      msg.includes('429') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('503') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('GEMINI_API_KEY is not configured');

    if (isQuotaOrUnavailable) {
      console.warn(
        '[extend-motion] Cloud LLM quota exhausted — using Story-Bible-aware two-beat motion director fallback.'
      );
      return buildDeterministicTwoBeatMotion(input);
    }
    throw err;
  }
}

export interface SplitSceneInput {
  storyboardTitle: string;
  sourceReference: string;
  scene: StoryboardScene;
  videoDurationSec: number;
  speakerDurationSec: number;
  storyContext?: StoryContext;
  prevScene?: StoryboardScene | null;
  nextScene?: StoryboardScene | null;
}

export interface SplitSceneResult {
  scene_a: StoryboardScene;
  scene_b: StoryboardScene;
}

const splitSceneResponseSchema = {
  type: Type.OBJECT,
  required: ['scene_a', 'scene_b'],
  properties: {
    scene_a: sceneSchema,
    scene_b: sceneSchema,
  },
};

function buildDeterministicSceneSplit(
  input: SplitSceneInput,
  activeStyleSuffix: string,
  targetHalfSec: number
): SplitSceneResult {
  const { scene, storyContext, nextScene } = input;
  const [arA, arB] = splitTextAtNaturalClause(scene.narration_ar || '');
  const [enA, enB] = splitTextAtNaturalClause(scene.narration_en || '');
  const baseImageCore = scrubConflictingStyleTokens(scene.image_prompt || '').replace(
    activeStyleSuffix,
    ''
  ).trim();
  const baseMotion = scrubConflictingStyleTokens(scene.motion_prompt || '') ||
    'Smooth slow push-in across the painted 2D scene with gentle atmospheric movement.';
  const beat2Motion = `Beat 1: Gentle close-up progression focusing on tactile lighting and foreground detail. Then Beat 2: ${pickComplementaryBeat2(scene, nextScene)}`;
  const sanitizedEntities = sanitizePresentEntities(
    scene.present_entities,
    storyContext?.storyBible
  );
  const clampedDur = Math.max(5, Math.min(6, targetHalfSec));

  return {
    scene_a: {
      ...scene,
      scene_number: scene.scene_number,
      title_en: `${scene.title_en} (Part 1)`,
      title_ar: scene.title_ar ? `${scene.title_ar} (١)` : scene.title_ar,
      duration_sec: clampedDur,
      narration_ar: arA || scene.narration_ar,
      narration_en: enA || scene.narration_en,
      camera_direction: `Wide establishing shot — ${scene.camera_direction || 'slow push-in'}`,
      image_prompt: enforceStyleLock(
        `Wide establishing 2D cartoon frame: ${baseImageCore}`,
        activeStyleSuffix
      ),
      motion_prompt: baseMotion,
      present_entities: sanitizedEntities,
      artwork_url: scene.artwork_url,
      video_url: undefined,
      video_blob: undefined,
      video_mime_type: undefined,
      video_duration_sec: undefined,
      split_suggestion: undefined,
    },
    scene_b: {
      ...scene,
      scene_number: scene.scene_number + 1,
      title_en: `${scene.title_en} (Part 2)`,
      title_ar: scene.title_ar ? `${scene.title_ar} (٢)` : scene.title_ar,
      duration_sec: clampedDur,
      narration_ar: arB || scene.narration_ar,
      narration_en: enB || scene.narration_en,
      camera_direction: 'Intimate medium close-up detail shot with subtle atmospheric drift',
      image_prompt: enforceStyleLock(
        `Medium close-up complementary angle emphasizing lighting, hands/silhouettes, and architectural texture: ${baseImageCore}`,
        activeStyleSuffix
      ),
      motion_prompt: beat2Motion,
      present_entities: sanitizedEntities,
      artwork_url: undefined,
      image_provider: undefined,
      video_url: undefined,
      video_blob: undefined,
      video_mime_type: undefined,
      video_duration_sec: undefined,
      split_suggestion: undefined,
    },
  };
}

/**
 * Splits a single storyboard scene into TWO cohesive sequential scenes using gemini-3.8-flash,
 * grounded in the unified `storyContext` (rawStoryText, storyBible, styleSuffix) and adjacent
 * scenes (`scene[i-1]` and `scene[i+1]`) so Arabic narration, Story Bible anchor IDs/traits,
 * and painterly style locks remain 100% consistent with the entire story.
 */
export async function splitStoryboardSceneIntoTwo(
  input: SplitSceneInput
): Promise<SplitSceneResult> {
  const {
    storyboardTitle,
    sourceReference,
    scene,
    videoDurationSec,
    speakerDurationSec,
    storyContext,
    prevScene,
    nextScene,
  } = input;

  const { contextBlock, activeStyleSuffix } = formatStoryContextBlock({
    storyContext,
    prevScene,
    nextScene,
  });

  const targetHalfSec = Math.max(4, Math.min(8, Math.round(speakerDurationSec / 2)));

  const prompt = `You are an award-winning Islamic 2D cartoon documentary director splitting Scene ${scene.scene_number} of "${storyboardTitle}" (${sourceReference}) into TWO seamless consecutive scenes (scene_a and scene_b) because the Arabic voiceover (${speakerDurationSec.toFixed(1)}s) is longer than the video clip (${videoDurationSec.toFixed(1)}s).

${contextBlock}

SCENE TO SPLIT (Scene ${scene.scene_number} · Chapter: "${scene.chapter_title}" · Act: ${scene.act}):
- Title EN: ${scene.title_en}
- Title AR: ${scene.title_ar}
- Arabic Master Voiceover (tashkeel): ${scene.narration_ar}
- English Script Reference: ${scene.narration_en}
- Camera Direction: ${scene.camera_direction}
- Sound Design: ${scene.sound_design}
- Image Prompt: ${scene.image_prompt}
- Motion Prompt: ${scene.motion_prompt}
- Reverence Note: ${scene.reverence_note}

STRICT SPLIT REQUIREMENTS:
1. 10–14 Word Arabic Clause Split (narration_ar): Divide the vocalized Classical Fusha Arabic narration cleanly at a natural grammatical/rhetorical pause into scene_a.narration_ar and scene_b.narration_ar so EACH half is strictly ${TARGET_AR_MIN_WORDS} to ${TARGET_AR_MAX_WORDS} Arabic words (~5.0–6.5s spoken, fitting natively inside a 6-second gemini-omni-1.2-flash clip without looping), has complete natural tashkeel, preserves 100% of the story meaning without repeating or dropping any beat, and flows naturally from Scene [i-1] -> scene_a -> scene_b -> Scene [i+1].
2. Matching English Script Reference (narration_en): Split narration_en correspondingly so scene_a.narration_en matches scene_a.narration_ar and scene_b.narration_en matches scene_b.narration_ar.
3. Distinct Consecutive Camera Angles & Character Presence Filtering (image_prompt, motion_prompt, present_entities):
   - Give scene_a and scene_b TWO distinct complementary camera angles / visual beats (e.g., Wide Shot establishing action in scene_a, followed by a Close-Up reaction, atmospheric detail, or progressive reveal in scene_b).
   - Populate present_entities on BOTH scene_a and scene_b with ONLY the exact Story Bible character IDs (and optional location IDs) physically present in that exact split beat. Never include or visually depict absent characters (e.g., never render the dog or full group in solo marketplace/palace scenes or after the youths pass away).
   - End BOTH scene_a.image_prompt and scene_b.image_prompt verbatim with: "${activeStyleSuffix}"
   - Strip all conflicting photorealistic/35mm/8k/live-action/Sora/Midjourney keywords.
4. Strictly obey Visual Reverence: NEVER depict Prophets, Angels, or major Companions.
5. Set scene_a.scene_number = ${scene.scene_number}, scene_b.scene_number = ${scene.scene_number + 1}, keep act = "${scene.act}" and chapter_title = "${scene.chapter_title}" on both, and set duration_sec near ${Math.min(6, targetHalfSec)} (5–6s) for each half.`;

  try {
    const rawText = await generateStructuredJson(prompt, splitSceneResponseSchema);
    if (!rawText) {
      throw new Error('Gemini returned an empty scene split response.');
    }

    const parsed = JSON.parse(rawText) as SplitSceneResult;
    if (!parsed?.scene_a || !parsed?.scene_b) {
      throw new Error('Gemini did not return both split scenes (scene_a and scene_b).');
    }

    const normalizeSplitHalf = (
      half: StoryboardScene,
      sceneNumber: number,
      fallbackTitleSuffix: string
    ): StoryboardScene => ({
      ...half,
      scene_number: sceneNumber,
      act: half.act || scene.act,
      chapter_title: half.chapter_title?.trim() || scene.chapter_title,
      title_en: half.title_en?.trim() || `${scene.title_en} (${fallbackTitleSuffix})`,
      title_ar: half.title_ar?.trim() || scene.title_ar,
      duration_sec: Math.max(4, Math.min(8, Number(half.duration_sec) || Math.min(6, targetHalfSec))),
      narration_en: half.narration_en?.trim() || scene.narration_en,
      narration_ar: half.narration_ar?.trim() || scene.narration_ar,
      camera_direction: half.camera_direction?.trim() || scene.camera_direction,
      sound_design: half.sound_design?.trim() || scene.sound_design,
      image_prompt: enforceStyleLock(half.image_prompt || scene.image_prompt, activeStyleSuffix),
      motion_prompt:
        scrubConflictingStyleTokens(half.motion_prompt || '') || scene.motion_prompt,
      reverence_note: half.reverence_note?.trim() || scene.reverence_note,
      present_entities: sanitizePresentEntities(
        half.present_entities,
        storyContext?.storyBible
      ),
      is_hero_clip: Boolean(scene.is_hero_clip),
      animation_engine: scene.animation_engine,
      split_suggestion: undefined,
    });

    return {
      scene_a: normalizeSplitHalf(parsed.scene_a, scene.scene_number, 'Part 1'),
      scene_b: normalizeSplitHalf(parsed.scene_b, scene.scene_number + 1, 'Part 2'),
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const isQuotaOrUnavailable =
      isHardQuotaError(msg) ||
      msg.includes('429') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('503') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('GEMINI_API_KEY is not configured');

    if (isQuotaOrUnavailable) {
      console.warn(
        '[split-scene] Cloud LLM quota exhausted — using natural Arabic clause splitter fallback.'
      );
      return buildDeterministicSceneSplit(input, activeStyleSuffix, targetHalfSec);
    }
    throw err;
  }
}

