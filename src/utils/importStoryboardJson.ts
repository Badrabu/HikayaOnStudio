import {
  STYLE_LOCK,
  synthesizeStorySynopsisFromScenes,
  type ParableStoryboard,
  type StoryAct,
  type StoryBible,
  type StoryBibleCharacter,
  type StoryBibleCharacterSubjectType,
  type StoryBibleLocation,
  type StoryPacingMode,
  type StoryboardScene,
} from '../types/storyboard';
import {
  applyStyleLock,
  fallbackChapterTitle,
  scrubConflictingStyleTokens,
} from './editorial';

export interface ImportedStoryboardSummary {
  storyboard: ParableStoryboard;
  sceneCount: number;
  characterAnchorCount: number;
  locationAnchorCount: number;
  heroClipCount: number;
}

export type ParseImportResult =
  | { ok: true; data: ImportedStoryboardSummary }
  | { ok: false; error: string };

const VALID_ACTS: StoryAct[] = [
  'Hook',
  'Setup',
  'Turning Point',
  'Climax',
  'Reflection',
];

function asRecord(val: unknown): Record<string, unknown> | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  return val as Record<string, unknown>;
}

function asString(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return fallback;
}

function asStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val
      .map((item) => asString(item))
      .filter((item) => item.length > 0);
  }
  if (typeof val === 'string' && val.trim().length > 0) {
    return val
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function slugify(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36);
  return cleaned || fallback;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function inferActByPosition(index: number, total: number): StoryAct {
  if (index === 0) return 'Hook';
  if (index >= total - 2) return 'Reflection';
  const ratio = index / Math.max(1, total - 1);
  if (ratio < 0.35) return 'Setup';
  if (ratio < 0.68) return 'Turning Point';
  return 'Climax';
}

function normalizeAct(rawAct: unknown, index: number, total: number): StoryAct {
  const str = asString(rawAct);
  const direct = VALID_ACTS.find((a) => a.toLowerCase() === str.toLowerCase());
  if (direct) return direct;
  if (/hook|open|intro/i.test(str)) return 'Hook';
  if (/setup|build|rise|conflict/i.test(str)) return 'Setup';
  if (/turn|shift|twist|trial/i.test(str)) return 'Turning Point';
  if (/climax|peak|reveal|awaken/i.test(str)) return 'Climax';
  if (/reflect|moral|close|outro|end/i.test(str)) return 'Reflection';
  return inferActByPosition(index, total);
}

function normalizeSubjectType(
  rawType: unknown,
  name: string,
  traits: string
): StoryBibleCharacterSubjectType {
  const str = asString(rawType).toLowerCase();
  if (
    str === 'animal_companion' ||
    /animal|dog|hound|shepherd|camel|horse|bird|wolf|flock|creature|pet/.test(str)
  ) {
    return 'animal_companion';
  }
  if (
    str === 'symbolic_figure' ||
    /symbolic|object|prop|artifact|relic|coin|lantern/.test(str)
  ) {
    return 'symbolic_figure';
  }
  if (str === 'human_silhouette' || /human|silhouette|youth|merchant|villager|traveler/.test(str)) {
    return 'human_silhouette';
  }
  const combined = `${name} ${traits}`.toLowerCase();
  if (/\b(dog|qitmir|hound|shepherd dog|camel|horse|bird|sparrow|dove|hoopoe|ant|whale|wolf)\b/.test(combined)) {
    return 'animal_companion';
  }
  return 'human_silhouette';
}

function normalizeStoryBible(rawBible: Record<string, unknown>): StoryBible {
  const seriesArtStyle =
    asString(rawBible.series_art_style) ||
    asString(rawBible.art_style) ||
    asString(rawBible.style_lock) ||
    asString(rawBible.visual_style) ||
    STYLE_LOCK;

  const rawCharList = Array.isArray(rawBible.characters)
    ? rawBible.characters
    : Array.isArray(rawBible.subjects)
      ? rawBible.subjects
      : Array.isArray(rawBible.recurring_characters)
        ? rawBible.recurring_characters
        : [];

  // Also capture a separate `animal_companions` array if an external schema splits it out
  const rawAnimalList = Array.isArray(rawBible.animal_companions)
    ? rawBible.animal_companions
    : [];

  const combinedChars = [...rawCharList, ...rawAnimalList];

  const characters: StoryBibleCharacter[] = combinedChars
    .map((entry, idx): StoryBibleCharacter | null => {
      const obj = asRecord(entry);
      if (!obj) return null;
      const name =
        asString(obj.name) ||
        asString(obj.title) ||
        asString(obj.label) ||
        `Subject ${idx + 1}`;
      const visualTraits =
        asString(obj.visual_traits) ||
        asString(obj.description) ||
        asString(obj.appearance) ||
        asString(obj.traits) ||
        asString(obj.visual_description) ||
        name;
      const rawPrompt =
        asString(obj.reference_prompt) ||
        asString(obj.image_prompt) ||
        asString(obj.prompt) ||
        asString(obj.visual_prompt) ||
        `${name}: ${visualTraits}`;
      const num = String(idx + 1).padStart(2, '0');
      const slug = slugify(name, `subject_${num}`);
      const filename =
        asString(obj.anchor_filename) ||
        asString(obj.filename) ||
        `anchor_char_${num}_${slug}.png`;

      return {
        id: asString(obj.id) || `char_${num}`,
        name,
        subject_type: normalizeSubjectType(
          obj.subject_type ?? obj.type ?? obj.category,
          name,
          visualTraits
        ),
        visual_traits: visualTraits,
        reference_prompt: applyStyleLock(
          scrubConflictingStyleTokens(rawPrompt),
          seriesArtStyle
        ),
        anchor_filename: filename.endsWith('.png') ? filename : `${filename}.png`,
        reference_image_url: asString(obj.reference_image_url) || undefined,
      };
    })
    .filter((item): item is StoryBibleCharacter => item !== null);

  const rawLocList = Array.isArray(rawBible.key_locations)
    ? rawBible.key_locations
    : Array.isArray(rawBible.locations)
      ? rawBible.locations
      : Array.isArray(rawBible.environments)
        ? rawBible.environments
        : Array.isArray(rawBible.landmarks)
          ? rawBible.landmarks
          : Array.isArray(rawBible.settings)
            ? rawBible.settings
            : [];

  const key_locations: StoryBibleLocation[] = rawLocList
    .map((entry, idx): StoryBibleLocation | null => {
      const obj = asRecord(entry);
      if (!obj) return null;
      const name =
        asString(obj.name) ||
        asString(obj.title) ||
        asString(obj.label) ||
        `Location ${idx + 1}`;
      const architecture =
        asString(obj.architecture_and_palette) ||
        asString(obj.description) ||
        asString(obj.visual_traits) ||
        asString(obj.architecture) ||
        asString(obj.details) ||
        name;
      const lighting =
        asString(obj.lighting_mood) ||
        asString(obj.lighting) ||
        asString(obj.mood) ||
        asString(obj.atmosphere) ||
        'Volumetric golden-hour light and lapis twilight shadows';
      const rawPrompt =
        asString(obj.reference_prompt) ||
        asString(obj.image_prompt) ||
        asString(obj.prompt) ||
        asString(obj.visual_prompt) ||
        `${name}: ${architecture}. ${lighting}`;
      const num = String(idx + 1).padStart(2, '0');
      const slug = slugify(name, `location_${num}`);
      const filename =
        asString(obj.anchor_filename) ||
        asString(obj.filename) ||
        `anchor_loc_${num}_${slug}.png`;

      return {
        id: asString(obj.id) || `loc_${num}`,
        name,
        architecture_and_palette: architecture,
        lighting_mood: lighting,
        reference_prompt: applyStyleLock(
          scrubConflictingStyleTokens(rawPrompt),
          seriesArtStyle
        ),
        anchor_filename: filename.endsWith('.png') ? filename : `${filename}.png`,
        reference_image_url: asString(obj.reference_image_url) || undefined,
      };
    })
    .filter((item): item is StoryBibleLocation => item !== null);

  return {
    series_art_style: seriesArtStyle,
    characters,
    key_locations,
  };
}

function inferPacingMode(sceneCount: number): StoryPacingMode {
  if (sceneCount <= 16) return 'short';
  if (sceneCount <= 22) return 'standard';
  return 'epic';
}

/**
 * Validates that pasted JSON contains `story_bible`, `youtube_seo`, and `scenes`,
 * and normalizes it directly into a Hikayah Studio `ParableStoryboard` ready for
 * Stage 2+ media generation (anchors, scene PNGs, hero MP4 animation, dual TTS).
 */
export function parseAndValidateStoryboardJson(rawText: string): ParseImportResult {
  const cleaned = stripJsonCodeFences(rawText);
  if (!cleaned) {
    return { ok: false, error: 'Paste your Storyboard JSON before loading.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Malformed JSON syntax.';
    return { ok: false, error: `Invalid JSON: ${detail}` };
  }

  const root = asRecord(parsed);
  if (!root) {
    return {
      ok: false,
      error: 'Root JSON must be an object containing story_bible, youtube_seo, and scenes.',
    };
  }

  const missingKeys: string[] = [];
  const rawStoryBible = asRecord(root.story_bible);
  const rawYoutubeSeo = asRecord(root.youtube_seo);
  const rawScenes = Array.isArray(root.scenes) ? root.scenes : null;

  if (!rawStoryBible) missingKeys.push('story_bible (object)');
  if (!rawYoutubeSeo) missingKeys.push('youtube_seo (object)');
  if (!rawScenes || rawScenes.length === 0) {
    missingKeys.push('scenes (non-empty array)');
  }

  if (missingKeys.length > 0) {
    return {
      ok: false,
      error: `Missing required top-level fields: ${missingKeys.join(', ')}.`,
    };
  }

  const storyBible = normalizeStoryBible(rawStoryBible!);
  const seriesStyle = storyBible.series_art_style || STYLE_LOCK;
  const totalScenes = rawScenes!.length;

  const scenes: StoryboardScene[] = rawScenes!.map((entry, idx) => {
    const obj = asRecord(entry) || {};
    const sceneNumberRaw = Number(obj.scene_number ?? obj.scene_id ?? obj.number ?? idx + 1);
    const scene_number =
      Number.isFinite(sceneNumberRaw) && sceneNumberRaw > 0
        ? Math.round(sceneNumberRaw)
        : idx + 1;

    const act = normalizeAct(obj.act ?? obj.story_act, idx, totalScenes);
    const title_en =
      asString(obj.title_en) ||
      asString(obj.scene_title) ||
      asString(obj.title) ||
      `Scene ${String(scene_number).padStart(2, '0')}`;
    const title_ar =
      asString(obj.title_ar) ||
      asString(obj.arabic_title) ||
      title_en;

    const durationRaw = Number(obj.duration_sec ?? obj.duration ?? obj.estimated_duration_sec ?? 9);
    const duration_sec = Number.isFinite(durationRaw)
      ? Math.max(4, Math.min(25, Math.round(durationRaw)))
      : 9;

    const narration_en =
      asString(obj.narration_en) ||
      asString(obj.voiceover_en) ||
      asString(obj.script_en) ||
      asString(obj.narration) ||
      title_en;
    const narration_ar =
      asString(obj.narration_ar) ||
      asString(obj.voiceover_ar) ||
      asString(obj.script_ar) ||
      narration_en;

    const camera_direction =
      asString(obj.camera_direction) ||
      asString(obj.camera) ||
      asString(obj.shot_type) ||
      'Cinematic 16:9 wide composition with measured documentary movement.';

    const sound_design =
      asString(obj.sound_design) ||
      asString(obj.sfx) ||
      asString(obj.audio_cue) ||
      'Subtle natural wind, warm acoustic ambiance, and gentle foley.';

    const rawImagePrompt =
      asString(obj.image_prompt) ||
      asString(obj.visual_prompt) ||
      asString(obj.prompt) ||
      `${title_en}. ${narration_en}`;

    const motion_prompt =
      asString(obj.motion_prompt) ||
      asString(obj.animation_prompt) ||
      asString(obj.video_prompt) ||
      camera_direction;

    const chapter_title =
      asString(obj.chapter_title) ||
      asString(obj.chapter) ||
      asString(obj.act_title) ||
      fallbackChapterTitle({
        scene_number,
        act,
        chapter_title: '',
        title_en,
        title_ar,
        duration_sec,
        narration_en,
        narration_ar,
        camera_direction,
        sound_design,
        image_prompt: rawImagePrompt,
        motion_prompt,
        reverence_note: '',
      });

    const isHero = Boolean(
      obj.is_hero_clip === true ||
        obj.hero_clip === true ||
        obj.animate_hero === true ||
        obj.is_hero === true
    );

    const rawPresentEntities =
      obj.present_entities ?? obj.presentEntities ?? obj.character_ids;
    const present_entities = Array.isArray(rawPresentEntities)
      ? rawPresentEntities
          .map((item) => asString(item))
          .filter((item) => item.length > 0)
      : undefined;

    return {
      scene_number,
      act,
      chapter_title,
      title_en,
      title_ar,
      duration_sec,
      narration_en,
      narration_ar,
      camera_direction,
      sound_design,
      image_prompt: applyStyleLock(
        scrubConflictingStyleTokens(rawImagePrompt),
        seriesStyle
      ),
      motion_prompt,
      reverence_note:
        asString(obj.reverence_note) ||
        'Symbolic architectural and atmospheric framing without depicting Prophets, Angels, or major Companions.',
      ...(present_entities !== undefined ? { present_entities } : {}),
      is_hero_clip: isHero,
      artwork_url: asString(obj.artwork_url) || undefined,
      video_url: asString(obj.video_url) || undefined,
    };
  });

  scenes.sort((a, b) => a.scene_number - b.scene_number);

  const seo = rawYoutubeSeo!;
  const titlesEn = asStringArray(
    root.youtube_titles_en ??
      seo.youtube_titles_en ??
      seo.titles_en ??
      seo.title_options_en ??
      seo.titles
  );
  const titlesAr = asStringArray(
    root.youtube_titles_ar ??
      seo.youtube_titles_ar ??
      seo.titles_ar ??
      seo.title_options_ar
  );

  const title_en =
    asString(root.title_en) ||
    asString(seo.title_en) ||
    asString(seo.title) ||
    asString(seo.english_title) ||
    titlesEn[0] ||
    'Imported Storyboard Episode';

  const title_ar =
    asString(root.title_ar) ||
    asString(seo.title_ar) ||
    asString(seo.arabic_title) ||
    titlesAr[0] ||
    title_en;

  const youtube_titles_en = titlesEn.length > 0 ? titlesEn : [title_en];
  const youtube_titles_ar = titlesAr.length > 0 ? titlesAr : [title_ar];

  const source_reference =
    asString(root.source_reference) ||
    asString(seo.source_reference) ||
    asString(seo.source) ||
    asString(seo.reference) ||
    'Imported Storyboard JSON';

  const descriptionEn =
    asString(seo.description_en) || asString(seo.description) || '';
  const descriptionAr = asString(seo.description_ar) || '';

  const hook_strategy =
    asString(root.hook_strategy) ||
    asString(seo.hook_strategy) ||
    descriptionEn ||
    scenes[0]?.narration_en ||
    'Imported directly into Hikayah Studio for visual and audio production.';

  const moral_reflection_en =
    asString(root.moral_reflection_en) ||
    asString(seo.moral_reflection_en) ||
    asString(seo.takeaway_en) ||
    scenes[scenes.length - 1]?.narration_en ||
    descriptionEn ||
    title_en;

  const moral_reflection_ar =
    asString(root.moral_reflection_ar) ||
    asString(seo.moral_reflection_ar) ||
    asString(seo.takeaway_ar) ||
    scenes[scenes.length - 1]?.narration_ar ||
    descriptionAr ||
    title_ar;

  const rawShorts = asRecord(root.shorts_scene_range ?? seo.shorts_scene_range);
  const heroNumbers = scenes
    .filter((s) => s.is_hero_clip)
    .map((s) => s.scene_number);

  const defaultShortStart =
    heroNumbers.length > 0
      ? heroNumbers[0]
      : Math.max(1, Math.floor(scenes.length * 0.55));
  const defaultShortEnd = Math.min(scenes.length, defaultShortStart + 3);

  const shortStartNum = Number(rawShorts?.start_scene ?? defaultShortStart);
  const shortEndNum = Number(rawShorts?.end_scene ?? defaultShortEnd);
  const start_scene = Math.max(
    1,
    Math.min(scenes.length, Number.isFinite(shortStartNum) ? Math.round(shortStartNum) : 1)
  );
  const end_scene = Math.max(
    start_scene,
    Math.min(
      scenes.length,
      Number.isFinite(shortEndNum) ? Math.round(shortEndNum) : Math.min(scenes.length, start_scene + 3)
    )
  );

  const tags = asStringArray(seo.tags ?? seo.keywords);
  const hashtags = asStringArray(seo.hashtags);
  const thumbnail_prompt =
    asString(seo.thumbnail_prompt) || asString(seo.thumbnail_concept) || undefined;

  const rawStoryContextObj = asRecord(root.story_context ?? root.storyContext);
  const explicitRawStoryText =
    asString(root.raw_story_text) ||
    asString(root.rawStoryText) ||
    asString(root.raw_story) ||
    asString(rawStoryContextObj?.rawStoryText) ||
    asString(rawStoryContextObj?.raw_story_text) ||
    asString(seo.raw_story_text);

  const rawStoryText =
    explicitRawStoryText ||
    synthesizeStorySynopsisFromScenes({
      title_en,
      title_ar,
      source_reference,
      moral_reflection_en,
      scenes,
    });

  const storyboard: ParableStoryboard = {
    id: asString(root.id) || `sb_imported_${Date.now()}`,
    title_en,
    title_ar,
    source_reference,
    pacing_mode: inferPacingMode(scenes.length),
    hook_strategy,
    moral_reflection_en,
    moral_reflection_ar,
    youtube_titles_en,
    youtube_titles_ar,
    shorts_scene_range: {
      start_scene,
      end_scene,
      rationale:
        asString(rawShorts?.rationale) ||
        'High-retention consecutive scenes selected for a self-contained ~45-second YouTube Short.',
      loop_bridge_en:
        asString(rawShorts?.loop_bridge_en) ||
        'Returns visually and thematically to the opening hook line.',
      loop_bridge_ar:
        asString(rawShorts?.loop_bridge_ar) ||
        'يعود بصرياً ومعنوياً إلى جملة الاستهلال بسلاسة.',
    },
    story_bible: storyBible,
    raw_story_text: rawStoryText,
    story_context: {
      rawStoryText,
      storyBible,
      styleSuffix: seriesStyle,
    },
    youtube_seo_meta:
      descriptionEn || descriptionAr || tags.length > 0 || hashtags.length > 0 || thumbnail_prompt
        ? {
            description_en: descriptionEn || undefined,
            description_ar: descriptionAr || undefined,
            tags: tags.length > 0 ? tags : undefined,
            hashtags: hashtags.length > 0 ? hashtags : undefined,
            thumbnail_prompt,
          }
        : undefined,
    scenes,
    created_at: new Date().toISOString(),
  };

  return {
    ok: true,
    data: {
      storyboard,
      sceneCount: scenes.length,
      characterAnchorCount: storyBible.characters.length,
      locationAnchorCount: storyBible.key_locations.length,
      heroClipCount: heroNumbers.length,
    },
  };
}
