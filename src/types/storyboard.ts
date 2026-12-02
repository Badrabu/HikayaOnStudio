import type { ShotCard } from './shotCard.ts';

export const STYLE_LOCK =
  'Warm Levantine painterly 2D cartoon animation style, terracotta sandstone, lapis twilight skies, burnished gold lantern light, rich textures, cinematic 16:9 composition, no text, no watermarks.';

export const MIN_DYNAMIC_SCENES = 12;
export const MAX_DYNAMIC_SCENES = 32;
export const TARGET_MIN_WORDS = 18;
export const TARGET_MAX_WORDS = 24;
export const TARGET_AR_MIN_WORDS = 10;
export const TARGET_AR_MAX_WORDS = 14;

export type StoryPacingMode = 'auto' | 'short' | 'standard' | 'epic';

export interface StoryPacingOption {
  id: StoryPacingMode;
  label: string;
  shortLabel: string;
  sceneRangeLabel: string;
  minScenes: number;
  maxScenes: number;
  runtimeEstimate: string;
}

export const STORY_PACING_OPTIONS: StoryPacingOption[] = [
  {
    id: 'auto',
    label: 'Auto-Detect from Story Length',
    shortLabel: 'Auto-Detect',
    sceneRangeLabel: '12–32 Scenes',
    minScenes: 12,
    maxScenes: 32,
    runtimeEstimate: 'Auto',
  },
  {
    id: 'short',
    label: 'Compact: 12–16 Scenes (~2–3 min)',
    shortLabel: 'Compact (12–16)',
    sceneRangeLabel: '12–16 Scenes',
    minScenes: 12,
    maxScenes: 16,
    runtimeEstimate: '~2–3 min',
  },
  {
    id: 'standard',
    label: 'Standard: 18–22 Scenes (~4–5 min)',
    shortLabel: 'Standard (18–22)',
    sceneRangeLabel: '18–22 Scenes',
    minScenes: 18,
    maxScenes: 22,
    runtimeEstimate: '~4–5 min',
  },
  {
    id: 'epic',
    label: 'Epic Multi-Act: 24–32 Scenes (~6–8 min)',
    shortLabel: 'Epic (24–32)',
    sceneRangeLabel: '24–32 Scenes',
    minScenes: 24,
    maxScenes: 32,
    runtimeEstimate: '~6–8 min',
  },
];

export const SYSTEM_INSTRUCTION = `You are an award-winning Islamic documentary director, bilingual Arabic/English scriptwriter, and YouTube retention strategist.
Transform the user's raw Islamic story, pre-formatted outline, Quranic parable, or authentic Hadith into a dynamically paced, multi-act illustrated 2D cartoon documentary (between 12 and 32 scenes based on the selected pacing mode) so every major act, dialogue exchange, and visual reveal breathes without rushing key beats.

STRICT EDITORIAL & VISUAL RULES:
1. Dynamic Scene Pacing & Outline Expansion: Match the exact scene count range requested by the user's pacing mode (Compact 12–16, Standard 18–22, Epic Multi-Act 24–32, or Auto-Detect 12–32). If the user's pasted outline has fewer scenes than the selected Pacing target (e.g., a 10-scene outline pasted under Standard 18–22 Scenes), expand major story beats (confrontations, dialogue exchanges, passage of time, sunlight shifting across centuries, marketplace discoveries) into separate visual scenes rather than capping at the pasted count. Assign every scene a clear chapter_title (e.g., "Act 1: The Tyrant's Decree", "Act 4: Three Centuries of Sleep") so consecutive scenes group into 3–7 cohesive YouTube Chapters.
2. Automatic Style Scrubbing & Series Art Lock: Completely IGNORE and strip any conflicting camera, live-action, or generator style keywords inside the user's pasted text (such as "photorealistic", "35mm film", "8k", "hyperrealistic", "live action", "DSLR", "Unreal Engine", "Octane", "Sora", "Midjourney", "Runway", "--ar", "--v"). Rewrite EVERY scene image_prompt and story_bible reference_prompt strictly in the active Series Art Style, ending verbatim with: "${STYLE_LOCK}"
3. Story Bible Anchor Assets & Character Presence Filtering (story_bible + present_entities): Lock recurring non-human subjects, ordinary parable silhouettes, and architectural landmarks before directing scenes:
   - story_bible.characters MUST capture recurring animal companions (such as the loyal brown shepherd dog in People of the Cave, mounts, or birds) as well as ordinary parable character silhouettes/hands—never Prophets, Angels, or major Companions.
   - story_bible.key_locations MUST lock recurring landmarks and architecture (such as the rugged limestone cave entrance, sunlit cavern interior, ancient city skyline, or carved sandstone courtyard) so reference PNGs keep every scene visually unified.
   - STRICT CHARACTER PRESENCE FILTERING (present_entities): For every scene, populate present_entities with ONLY the exact story_bible character IDs (and optional location IDs) that are physically present on-screen in that exact narrative moment. NEVER include a character ID or visually depict that character if they are absent in that scene (e.g., never render the dog or full group of youths in a solo marketplace/palace scene or after the youths pass away). Use an empty array [] if no Story Bible character is physically present.
4. Visual Reverence: NEVER depict Prophets, Angels, or major Companions in any visual prompt, motion prompt, or story_bible entry. Frame scenes around symbolic objects, Levantine architecture, landscapes, lighting, weather, shadows, animal companions, and hands/silhouettes of ordinary parable characters.
5. Crisp English Script Reference (narration_en): Literary, emotional, and non-repetitive producer reference aligned closely to narration_ar's concise 5–6.5s beat. Scene 1 must open with a dignified pattern-interrupt hook that creates immediate curiosity without clickbait. Never repeat the same moral lesson twice across scenes.
6. 10–14 Word Arabic Clause Splitting (narration_ar): Every scene's narration_ar MUST be strictly 10 to 14 Arabic words (5.0 to 6.5 seconds spoken, fully vocalized Modern Standard Arabic Fusha with complete natural tashkeel) so it fits natively inside a single 6-second gemini-omni-1.2-flash video clip without looping. If a story beat requires more than 14 Arabic words, ALWAYS split it into two consecutive scenes with distinct camera angles (e.g., Wide Shot followed by Close-Up) and set duration_sec to 5 or 6.
7. Cartoon Motion Direction (motion_prompt): Every scene MUST include a motion_prompt describing subtle 2D animated character/animal/environmental action (e.g., swaying robes, alert shepherd dog resting by the threshold when present, flowing water, rustling palms, flickering lantern flames, hand gestures) paired with deliberate camera movement (e.g., slow push-in, crane reveal, or gentle pan).
8. Shorts Clip Identification: Mark the 3–4 consecutive scenes that form the strongest self-contained ~45-second YouTube Short (with a seamless loop ending) via the shorts_scene_range field.`;

export type StoryAct = 'Hook' | 'Setup' | 'Turning Point' | 'Climax' | 'Reflection';

export const CAMERA_MOVES = [
  'push_in',
  'pull_back',
  'pan_left',
  'pan_right',
  'tilt_up',
] as const;

export type CameraMove = (typeof CAMERA_MOVES)[number];

export const CAMERA_MOVE_LABELS: Record<CameraMove, string> = {
  push_in: 'Slow push-in',
  pull_back: 'Slow pull-back',
  pan_left: 'Pan left',
  pan_right: 'Lateral pan',
  tilt_up: 'Tilt up',
};

export type ImageProviderId = 'gemini' | 'nvidia-flux' | 'hf-flux' | 'cf-flux';

export function getImageProviderBadgeLabel(
  provider?: ImageProviderId
): 'Gemini' | 'NVIDIA FLUX' | 'HF SDXL' | 'CF FLUX' {
  if (provider === 'nvidia-flux') return 'NVIDIA FLUX';
  if (provider === 'hf-flux') return 'HF SDXL';
  if (provider === 'cf-flux') return 'CF FLUX';
  return 'Gemini';
}

export type StoryBibleCharacterSubjectType =
  | 'animal_companion'
  | 'human_silhouette'
  | 'symbolic_figure';

export interface StoryBibleCharacter {
  id: string;
  name: string;
  subject_type: StoryBibleCharacterSubjectType;
  visual_traits: string;
  /** When set, later prompt steps must copy visual_traits word for word. */
  description_locked?: boolean;
  reference_prompt: string;
  anchor_filename: string;
  reference_image_url?: string;
  image_provider?: ImageProviderId;
}

export interface StoryBibleLocation {
  id: string;
  name: string;
  architecture_and_palette: string;
  lighting_mood: string;
  reference_prompt: string;
  anchor_filename: string;
  reference_image_url?: string;
  image_provider?: ImageProviderId;
}

export interface StoryBible {
  series_art_style: string;
  characters: StoryBibleCharacter[];
  key_locations: StoryBibleLocation[];
}

export interface StoryContext {
  rawStoryText: string;
  storyBible?: StoryBible;
  styleSuffix: string;
}

export interface StoryboardScene {
  scene_number: number;
  act: StoryAct;
  chapter_title: string;
  title_en: string;
  title_ar: string;
  duration_sec: number;
  narration_en: string;
  narration_ar: string;
  camera_direction: string;
  sound_design: string;
  image_prompt: string;
  motion_prompt: string;
  /** Camera the episode cut and local Ken Burns path should use. */
  camera_move?: CameraMove;
  /** When set, camera planning will not rewrite this scene's motion prompt. */
  prompt_locked?: boolean;
  /** Shot card and final prompts from the prompt director. */
  shot_card?: ShotCard;
  prompt_version?: string;
  prompt_dialect?: string;
  /** Image prompt before the first prompt-director pass, kept for comparison. */
  prompt_basic_image?: string;
  /** The locked character line changed after this shot was written. */
  prompt_stale?: boolean;
  prompt_note?: string;
  vision_pass?: boolean;
  vision_reasons?: string[];
  vision_attempts?: number;
  reverence_note: string;
  present_entities?: string[];
  is_hero_clip?: boolean;
  animation_engine?: AnimationEngineId;
  artwork_url?: string;
  image_provider?: ImageProviderId;
  video_url?: string;
  video_blob?: Blob;
  video_mime_type?: string;
  video_engine_label?: string;
  video_duration_sec?: number;
  split_suggestion?: string;
}

export interface ShortsSceneRange {
  start_scene: number;
  end_scene: number;
  rationale: string;
  loop_bridge_en: string;
  loop_bridge_ar: string;
}

export interface ParableStoryboard {
  id: string;
  title_en: string;
  title_ar: string;
  source_reference: string;
  pacing_mode?: StoryPacingMode;
  hook_strategy: string;
  moral_reflection_en: string;
  moral_reflection_ar: string;
  youtube_titles_en: string[];
  youtube_titles_ar: string[];
  shorts_scene_range: ShortsSceneRange;
  story_bible?: StoryBible;
  raw_story_text?: string;
  story_context?: StoryContext;
  youtube_seo_meta?: {
    description_en?: string;
    description_ar?: string;
    tags?: string[];
    hashtags?: string[];
    thumbnail_prompt?: string;
  };
  scenes: StoryboardScene[];
  created_at: string;
}

/**
 * Synthesizes a concise master synopsis from storyboard scenes when an imported JSON
 * does not include an explicit `raw_story_text` field, ensuring raw-text and JSON
 * import workflows share identical story-wide context.
 */
export function synthesizeStorySynopsisFromScenes(
  storyboard: Pick<
    ParableStoryboard,
    'title_en' | 'title_ar' | 'source_reference' | 'moral_reflection_en' | 'scenes'
  >
): string {
  const ordered = [...(storyboard.scenes || [])].sort(
    (a, b) => a.scene_number - b.scene_number
  );
  const header = `Title: ${storyboard.title_en} (${storyboard.title_ar}) | Source: ${storyboard.source_reference}`;
  const sceneLines = ordered.map((s) => {
    const num = String(s.scene_number).padStart(2, '0');
    const enSnippet = (s.narration_en || s.title_en || '').trim();
    const arSnippet = (s.narration_ar || s.title_ar || '').trim();
    return `Scene ${num} [${s.chapter_title || s.act}]: ${enSnippet}${arSnippet && arSnippet !== enSnippet ? ` | AR: ${arSnippet}` : ''}`;
  });
  const reflection = storyboard.moral_reflection_en
    ? `Closing Reflection: ${storyboard.moral_reflection_en}`
    : '';
  return [header, ...sceneLines, reflection].filter(Boolean).join('\n');
}

/**
 * Builds the canonical `StoryContext` object (`{ rawStoryText, storyBible, styleSuffix }`)
 * from any storyboard (raw text generated, preset, or imported JSON).
 */
export function buildStoryContextFromStoryboard(
  storyboard: ParableStoryboard,
  rawStoryOverride?: string
): StoryContext {
  const styleSuffix =
    storyboard.story_bible?.series_art_style?.trim() ||
    storyboard.story_context?.styleSuffix?.trim() ||
    STYLE_LOCK;

  const rawStoryText =
    rawStoryOverride?.trim() ||
    storyboard.story_context?.rawStoryText?.trim() ||
    storyboard.raw_story_text?.trim() ||
    synthesizeStorySynopsisFromScenes(storyboard);

  return {
    rawStoryText,
    storyBible: storyboard.story_bible ?? storyboard.story_context?.storyBible,
    styleSuffix,
  };
}

export interface ParablePreset {
  id: string;
  title_en: string;
  title_ar: string;
  source: string;
  category: 'Quranic Parable' | 'Prophetic Parable';
  recommendedPacing?: StoryPacingMode;
  summary: string;
  prompt: string;
}

export type VoiceName = 'Charon' | 'Orus' | 'Kore' | 'Fenrir' | 'Zephyr' | 'Puck';

export interface VoiceOption {
  id: VoiceName;
  label: string;
  character: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'Charon', label: 'Charon', character: 'Warm documentary baritone (English default)' },
  { id: 'Orus', label: 'Orus', character: 'Warm resonant baritone (Fusha Arabic default)' },
  { id: 'Fenrir', label: 'Fenrir', character: 'Deep, contemplative storyteller' },
  { id: 'Kore', label: 'Kore', character: 'Warm, poised literary narrator' },
  { id: 'Zephyr', label: 'Zephyr', character: 'Clear, lyrical narrative cadence' },
];

export type AnimationEngineId =
  | 'local_ken_burns_1080p'
  | 'local_ken_burns_720p'
  | 'omni_360p_3s'
  | 'omni_360p_5s'
  | 'omni_720p_4s'
  | 'omni_720p_6s'
  | 'omni_1080p_6s';

export interface AnimationEngineOption {
  id: AnimationEngineId;
  label: string;
  shortLabel: string;
  costLabel: string;
  provider: 'local' | 'gemini-omni';
  model?: 'gemini-omni-1.2-flash';
  resolution: '360p' | '720p' | '1080p';
  durationSec: number;
  description: string;
}

export const DEFAULT_ANIMATION_ENGINE_ID: AnimationEngineId = 'local_ken_burns_1080p';

export const ANIMATION_ENGINE_OPTIONS: AnimationEngineOption[] = [
  {
    id: 'local_ken_burns_1080p',
    label: 'Local 2.5D Ken Burns · 1080p ($0 API — Free)',
    shortLabel: 'Local 2.5D 1080p ($0)',
    costLabel: '$0 API',
    provider: 'local',
    resolution: '1080p',
    durationSec: 5,
    description:
      'Smooth camera push-in, pan, and drifting golden dust motes rendered directly from your illustration in-browser at zero API cost.',
  },
  {
    id: 'local_ken_burns_720p',
    label: 'Local 2.5D Ken Burns · 720p Fast ($0 API — Free)',
    shortLabel: 'Local 2.5D 720p ($0)',
    costLabel: '$0 API',
    provider: 'local',
    resolution: '720p',
    durationSec: 5,
    description:
      'Faster zero-cost browser-rendered 2.5D camera motion from your real cartoon illustration.',
  },
  {
    id: 'omni_360p_3s',
    label: 'Omni Flash Draft · 360p · 3s (Lowest AI Cost)',
    shortLabel: 'Omni 360p · 3s',
    costLabel: 'Lowest AI Cost',
    provider: 'gemini-omni',
    model: 'gemini-omni-1.2-flash',
    resolution: '360p',
    durationSec: 3,
    description:
      'Cheapest Gemini AI video preset (360p, 3 seconds via gemini-omni-1.2-flash) for quick previews or budget episodes.',
  },
  {
    id: 'omni_360p_5s',
    label: 'Omni Flash Economy · 360p · 5s (Low AI Cost)',
    shortLabel: 'Omni 360p · 5s',
    costLabel: 'Low AI Cost',
    provider: 'gemini-omni',
    model: 'gemini-omni-1.2-flash',
    resolution: '360p',
    durationSec: 5,
    description:
      'Budget-friendly Gemini AI video (360p, 5 seconds via gemini-omni-1.2-flash).',
  },
  {
    id: 'omni_720p_4s',
    label: 'Omni Flash Balanced · 720p · 4s (HD Short)',
    shortLabel: 'Omni 720p · 4s',
    costLabel: 'Medium AI Cost',
    provider: 'gemini-omni',
    model: 'gemini-omni-1.2-flash',
    resolution: '720p',
    durationSec: 4,
    description:
      'Crisp 720p HD AI motion kept to 4 seconds to save ~33% vs standard 6s clips.',
  },
  {
    id: 'omni_720p_6s',
    label: 'Omni Flash Standard · 720p · 6s (HD)',
    shortLabel: 'Omni 720p · 6s',
    costLabel: 'Standard HD',
    provider: 'gemini-omni',
    model: 'gemini-omni-1.2-flash',
    resolution: '720p',
    durationSec: 6,
    description:
      'Full 6-second 720p HD AI cartoon animation via gemini-omni-1.2-flash.',
  },
  {
    id: 'omni_1080p_6s',
    label: 'Omni Flash Master · 1080p · 6s (Full HD)',
    shortLabel: 'Omni 1080p · 6s',
    costLabel: 'Highest Quality',
    provider: 'gemini-omni',
    model: 'gemini-omni-1.2-flash',
    resolution: '1080p',
    durationSec: 6,
    description:
      'Full 1080p AI hero clip animation via gemini-omni-1.2-flash.',
  },
];

export function getAnimationEngineOption(
  engineId?: AnimationEngineId
): AnimationEngineOption {
  return (
    ANIMATION_ENGINE_OPTIONS.find((opt) => opt.id === engineId) ||
    ANIMATION_ENGINE_OPTIONS[0]
  );
}

export const AI_STUDIO_JSON_SCHEMA = {
  type: 'OBJECT',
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
    title_en: { type: 'STRING', description: 'Dignified documentary title in English.' },
    title_ar: { type: 'STRING', description: 'Eloquent fully vocalized Arabic documentary title.' },
    source_reference: {
      type: 'STRING',
      description: 'Authentic Quranic Surah/Ayah or Hadith collection reference.',
    },
    hook_strategy: {
      type: 'STRING',
      description: 'How Scene 1 creates immediate curiosity without clickbait.',
    },
    moral_reflection_en: {
      type: 'STRING',
      description: 'Single concise closing thematic takeaway in English (never repeated earlier).',
    },
    moral_reflection_ar: {
      type: 'STRING',
      description: 'Single concise fully vocalized Fusha Arabic closing takeaway.',
    },
    youtube_titles_en: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: '3 dignified high-retention English YouTube documentary titles.',
    },
    youtube_titles_ar: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: '3 eloquent Arabic YouTube documentary titles.',
    },
    shorts_scene_range: {
      type: 'OBJECT',
      required: ['start_scene', 'end_scene', 'rationale', 'loop_bridge_en', 'loop_bridge_ar'],
      properties: {
        start_scene: {
          type: 'INTEGER',
          description: 'Starting scene number (within 1..N) of the 3-4 scene Short.',
        },
        end_scene: {
          type: 'INTEGER',
          description: 'Ending scene number (within 1..N) of the 3-4 scene Short.',
        },
        rationale: {
          type: 'STRING',
          description: 'Why these 3-4 scenes form a self-contained ~45s Short.',
        },
        loop_bridge_en: {
          type: 'STRING',
          description:
            'How the ending narration seamlessly loops back into the opening line in English.',
        },
        loop_bridge_ar: {
          type: 'STRING',
          description:
            'How the ending narration seamlessly loops back into the opening line in vocalized Arabic.',
        },
      },
    },
    story_bible: {
      type: 'OBJECT',
      description:
        'Visual continuity bible locking recurring animal companions, ordinary character silhouettes, and architectural landmarks for unified reference PNG anchors.',
      required: ['series_art_style', 'characters', 'key_locations'],
      properties: {
        series_art_style: {
          type: 'STRING',
          description: 'Active Series Art Style suffix locked across every scene and anchor.',
        },
        characters: {
          type: 'ARRAY',
          description:
            'Recurring animal companions (e.g., loyal brown shepherd dog in People of the Cave) and ordinary parable character silhouettes/hands (never Prophets, Angels, or major Companions).',
          items: {
            type: 'OBJECT',
            required: [
              'id',
              'name',
              'subject_type',
              'visual_traits',
              'reference_prompt',
              'anchor_filename',
            ],
            properties: {
              id: { type: 'STRING' },
              name: { type: 'STRING' },
              subject_type: {
                type: 'STRING',
                enum: ['animal_companion', 'human_silhouette', 'symbolic_figure'],
              },
              visual_traits: {
                type: 'STRING',
                description:
                  'Locked coat/fur, cloak colors, silhouette proportions, and recurring props.',
              },
              reference_prompt: {
                type: 'STRING',
                description:
                  'Clean reference sheet visual prompt scrubbed of conflicting camera/photo terms and ending verbatim with the Series Art Style suffix.',
              },
              anchor_filename: {
                type: 'STRING',
                description: 'Anchor PNG filename such as anchor_char_01_shepherd_dog.png.',
              },
            },
          },
        },
        key_locations: {
          type: 'ARRAY',
          description:
            'Recurring architectural & natural landmarks (e.g., rugged limestone cave entrance, ancient city skyline, carved sandstone gate) locked for visual continuity.',
          items: {
            type: 'OBJECT',
            required: [
              'id',
              'name',
              'architecture_and_palette',
              'lighting_mood',
              'reference_prompt',
              'anchor_filename',
            ],
            properties: {
              id: { type: 'STRING' },
              name: { type: 'STRING' },
              architecture_and_palette: {
                type: 'STRING',
                description: 'Locked stone textures, architectural forms, flora, and palette.',
              },
              lighting_mood: {
                type: 'STRING',
                description: 'Signature volumetric sunlight, dusk, or lantern illumination.',
              },
              reference_prompt: {
                type: 'STRING',
                description:
                  'Clean architectural establishing reference prompt scrubbed of conflicting camera/photo terms and ending verbatim with the Series Art Style suffix.',
              },
              anchor_filename: {
                type: 'STRING',
                description: 'Anchor PNG filename such as anchor_loc_01_limestone_cave_entrance.png.',
              },
            },
          },
        },
      },
    },
    scenes: {
      type: 'ARRAY',
      description:
        'Dynamic sequence of 12 to 32 illustrated animated documentary scenes matching the requested pacing mode, grouped into multi-scene chapters via chapter_title.',
      items: {
        type: 'OBJECT',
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
          scene_number: { type: 'INTEGER' },
          act: {
            type: 'STRING',
            enum: ['Hook', 'Setup', 'Turning Point', 'Climax', 'Reflection'],
          },
          chapter_title: {
            type: 'STRING',
            description:
              'YouTube Chapter / Act title shared across consecutive scenes in the same dramatic act (e.g., "Act 1: The Tyrant\'s Decree", "Act 4: Three Centuries of Sleep").',
          },
          title_en: { type: 'STRING' },
          title_ar: { type: 'STRING' },
          duration_sec: {
            type: 'INTEGER',
            description: 'Target Arabic spoken duration in seconds (5-6s) matching a single 6-second clip.',
          },
          narration_en: {
            type: 'STRING',
            description:
              'Concise literary English script reference mirroring the 10-14 word Arabic voiceover beat.',
          },
          narration_ar: {
            type: 'STRING',
            description:
              'Strictly 10 to 14 Arabic words (5.0-6.5s spoken) of fully vocalized Modern Standard Arabic (Fusha with tashkeel) fitting natively inside one 6-second video clip.',
          },
          camera_direction: {
            type: 'STRING',
            description: 'Cinematic camera framing and composition note (vary angles across split beats, e.g., Wide Shot then Close-Up).',
          },
          sound_design: { type: 'STRING', description: 'Ambient foley and subtle acoustic cue.' },
          image_prompt: {
            type: 'STRING',
            description:
              'Symbolic reverent visual prompt scrubbed of any photorealistic/film/generator tags, depicting ONLY entities listed in present_entities, and ending verbatim with the Levantine painterly 2D cartoon animation style lock.',
          },
          motion_prompt: {
            type: 'STRING',
            description:
              'Subtle 2D cartoon action (swaying robes, flowing water, rustling palms, hand gestures) paired with camera movement (slow push-in, crane reveal, or gentle pan).',
          },
          reverence_note: {
            type: 'STRING',
            description:
              'Confirmation of symbolic framing without depicting Prophets, Angels, or major Companions.',
          },
          present_entities: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description:
              'Exact Story Bible character IDs (and optional location IDs) physically present in this exact narrative moment. Exclude any character absent from this shot (e.g., omit the dog or full group in solo marketplace/palace scenes or after the youths pass away).',
          },
        },
      },
    },
  },
};
