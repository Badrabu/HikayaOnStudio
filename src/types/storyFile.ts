import { z } from 'zod';
import { checkVisualReverence, applyStyleLock } from '../utils/editorial';
import {
  STYLE_LOCK,
  type ParableStoryboard,
  type StoryAct,
  type StoryBible,
  type StoryBibleCharacter,
  type StoryBibleLocation,
  type StoryboardScene,
} from './storyboard';

export const importanceSchema = z.enum(['low', 'normal', 'hero']);
export const fieldSourceSchema = z.enum(['user', 'ai']);

const optionalText = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional()
);

export const storyBeatSchema = z.object({
  text: z.string().trim().min(1),
  characters: z.array(z.string()).optional(),
  place: z.string().optional(),
  emotion: z.string().optional(),
  camera: z.string().optional(),
  motion: z.string().optional(),
  importance: importanceSchema.optional(),
  source: fieldSourceSchema.optional(),
});

export const storyCharacterSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  role: z.string().optional(),
  age: z.string().optional(),
  build: z.string().optional(),
  face: z.string().optional(),
  hair: z.string().optional(),
  skin: z.string().optional(),
  wardrobe: z.array(z.string()).optional(),
  posture: z.string().optional(),
  voiceNotes: z.string().optional(),
  mustNotChange: z.array(z.string()).optional(),
  source: fieldSourceSchema.optional(),
});

export const storyPlaceSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  timeOfDay: z.string().optional(),
  weather: z.string().optional(),
  keyObjects: z.array(z.string()).optional(),
  source: fieldSourceSchema.optional(),
});

export const storyFileV1Schema = z.object({
  version: z.literal(1).optional(),
  title: z.string().trim().min(1),
  logline: optionalText,
  genrePreset: z.string().optional(),
  language: z.string().optional(),
  targetMinutes: z.number().positive().optional(),
  audience: z.string().optional(),
  tone: z.string().optional(),
  style: z
    .object({
      lookName: z.string().optional(),
      palette: z.array(z.string()).optional(),
      lens: z.string().optional(),
      filmStock: z.string().optional(),
      lighting: z.string().optional(),
      era: z.string().optional(),
      references: z.array(z.string()).optional(),
    })
    .optional(),
  characters: z.array(storyCharacterSchema).optional(),
  places: z.array(storyPlaceSchema).optional(),
  chapters: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().optional(),
        summary: z.string().optional(),
        beats: z.array(storyBeatSchema).min(1),
        source: fieldSourceSchema.optional(),
      })
    )
    .min(1),
  rules: z
    .object({
      mustInclude: z.array(z.string()).optional(),
      mustAvoid: z.array(z.string()).optional(),
      sensitiveSubjects: z.array(z.string()).optional(),
    })
    .optional(),
});

export type StoryFileV1 = z.infer<typeof storyFileV1Schema>;
export type StoryBeat = z.infer<typeof storyBeatSchema>;
export type StoryCharacter = z.infer<typeof storyCharacterSchema>;

export const NO_DEPICTION_RULE =
  'Do not depict Prophets, Angels, or major Companions. Ordinary figures stay silhouettes, hands, and wardrobe.';

export const STORY_FILE_TEMPLATE: StoryFileV1 = {
  version: 1,
  title: 'The Orchard That Vanished Before Dawn',
  logline:
    'A wealthy orchard owner mistakes two gardens for something he owns forever, until one silent night shows who holds the earth.',
  genrePreset: 'islamic-parable',
  language: 'en',
  targetMinutes: 3,
  audience: 'General',
  tone: 'Quiet and dignified',
  style: {
    lookName: 'Warm Levantine painterly cartoon',
    palette: ['terracotta', 'lapis', 'burnished gold'],
    lighting: 'Amber dusk into lapis night',
    era: 'Ancient Levant',
    references: [],
  },
  characters: [
    {
      id: 'owner',
      name: 'The orchard owner',
      role: 'Boastful landholder',
      build: 'Tall draped silhouette',
      wardrobe: ['dark-indigo linen robe', 'ochre sash'],
      posture: 'Chin lifted, hands open toward the vines',
      mustNotChange: ['no face', 'dark-indigo robe', 'ochre sash'],
      source: 'user',
    },
  ],
  places: [
    {
      id: 'gardens',
      name: 'The two terraced gardens',
      description:
        'Stepped sandstone terraces, date palms, cedar trellises, and a silver stream between the valleys.',
      timeOfDay: 'Dusk',
      weather: 'Still and clear',
      keyObjects: ['waterwheel', 'grape trellises'],
      source: 'user',
    },
  ],
  chapters: [
    {
      id: 'act-1',
      title: 'The two gardens',
      summary: 'The owner surveys the valleys and swears they will never fail.',
      beats: [
        {
          text: 'At dawn a dry waterwheel stands over cracked sandstone, and the valley is dust.',
          place: 'gardens',
          emotion: 'hush',
          camera: 'wide',
          motion: 'Gentle lateral pan as mist drifts between broken posts.',
          importance: 'normal',
          source: 'user',
        },
        {
          text: 'Yesterday the same terraces were heavy with gold fruit, and the owner swore nothing could touch them.',
          characters: ['owner'],
          place: 'gardens',
          emotion: 'pride',
          camera: 'medium',
          motion: 'Slow push-in on the robed silhouette beside the vines.',
          importance: 'hero',
          source: 'user',
        },
      ],
    },
  ],
  rules: {
    mustInclude: ['The gardens fail overnight'],
    mustAvoid: ['Clickbait', 'Depicting a face'],
    sensitiveSubjects: [NO_DEPICTION_RULE],
  },
};

export function parseStoryFile(input: unknown):
  | { ok: true; file: StoryFileV1 }
  | { ok: false; issues: string[] } {
  const result = storyFileV1Schema.safeParse(input);
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
        return `${path}: ${issue.message}`;
      }),
    };
  }
  return { ok: true, file: { ...result.data, version: 1 } };
}

export function parseStoryFileJson(raw: string):
  | { ok: true; file: StoryFileV1 }
  | { ok: false; issues: string[] } {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return parseStoryFile(JSON.parse(trimmed));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON';
    return { ok: false, issues: [`(root): ${message}`] };
  }
}

export function listAiFields(file: StoryFileV1): string[] {
  const fields: string[] = [];
  file.characters?.forEach((character, index) => {
    if (character.source === 'ai') fields.push(`characters.${index} (${character.name || 'unnamed'})`);
  });
  file.places?.forEach((place, index) => {
    if (place.source === 'ai') fields.push(`places.${index} (${place.name || 'unnamed'})`);
  });
  file.chapters.forEach((chapter, chapterIndex) => {
    chapter.beats.forEach((beat, beatIndex) => {
      if (beat.source === 'ai') {
        fields.push(`chapters.${chapterIndex}.beats.${beatIndex}`);
      }
    });
  });
  return fields;
}

export function listOpenFields(file: StoryFileV1): string[] {
  const open: string[] = [];
  if (!file.logline) open.push('logline');
  if (!file.genrePreset) open.push('genrePreset');
  if (!file.language) open.push('language');
  if (!file.targetMinutes) open.push('targetMinutes');
  if (!file.audience) open.push('audience');
  if (!file.tone) open.push('tone');
  if (!file.style?.lookName) open.push('style.lookName');
  if (!file.characters?.length) open.push('characters');
  if (!file.places?.length) open.push('places');
  file.characters?.forEach((character, index) => {
    if (!character.wardrobe?.length) open.push(`characters.${index}.wardrobe`);
    if (!character.mustNotChange?.length) open.push(`characters.${index}.mustNotChange`);
  });
  return open;
}

export function lockedCharacterLine(character: StoryCharacter): string {
  return [
    character.name,
    character.role,
    character.age ? `age ${character.age}` : '',
    character.build,
    character.face,
    character.hair,
    character.skin,
    character.wardrobe?.length ? `wardrobe ${character.wardrobe.join(', ')}` : '',
    character.posture,
    character.mustNotChange?.length
      ? `must not change: ${character.mustNotChange.join('; ')}`
      : '',
  ]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(', ');
}

function slug(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36);
  return cleaned || fallback;
}

function stableId(file: StoryFileV1): string {
  const basis = JSON.stringify({
    title: file.title,
    characters: file.characters?.map((character) => lockedCharacterLine(character)),
    beats: file.chapters.flatMap((chapter) => chapter.beats.map((beat) => beat.text)),
  });
  let hash = 0;
  for (let index = 0; index < basis.length; index += 1) {
    hash = Math.imul(31, hash) + basis.charCodeAt(index);
  }
  return `sb_storyfile_${(hash >>> 0).toString(16)}`;
}

function actForChapter(index: number, total: number): StoryAct {
  if (index === 0) return 'Hook';
  if (index === total - 1) return 'Reflection';
  if (index === 1) return 'Setup';
  if (index >= total - 2) return 'Climax';
  return 'Turning Point';
}

export function storyFileToStoryboard(file: StoryFileV1):
  | { ok: true; storyboard: ParableStoryboard }
  | { ok: false; error: string } {
  const sensitive = file.rules?.sensitiveSubjects?.filter(Boolean) ?? [];
  const rules =
    sensitive.length > 0 ? sensitive : [NO_DEPICTION_RULE];

  const bibleCharacters: StoryBibleCharacter[] = [];
  for (const [index, character] of (file.characters || []).entries()) {
    const name = character.name?.trim() || `Figure ${index + 1}`;
    const id = character.id?.trim() || slug(name, `char_${index + 1}`);
    const line = lockedCharacterLine({ ...character, name, id });
    const reverence = checkVisualReverence(line);
    if (!reverence.compliant) {
      return {
        ok: false,
        error: `A character description includes “${reverence.flaggedTerm}”. Remove it before any image or video call.`,
      };
    }
    bibleCharacters.push({
      id,
      name,
      subject_type: 'human_silhouette',
      visual_traits: line,
      reference_prompt: applyStyleLock(`${line}. No face.`),
      anchor_filename: `anchor_${slug(id, 'char')}.png`,
    });
  }
  const byId = new Map(bibleCharacters.map((character) => [character.id, character]));

  const locations: StoryBibleLocation[] = (file.places || []).map((place, index) => {
    const name = place.name?.trim() || `Place ${index + 1}`;
    const id = place.id?.trim() || slug(name, `place_${index + 1}`);
    const description = [
      place.description,
      place.timeOfDay,
      place.weather,
      place.keyObjects?.length ? place.keyObjects.join(', ') : '',
    ]
      .filter(Boolean)
      .join('. ');
    return {
      id,
      name,
      architecture_and_palette: description || name,
      lighting_mood: place.timeOfDay || file.style?.lighting || 'Natural light',
      reference_prompt: applyStyleLock(`${name}. ${description}. No people.`),
      anchor_filename: `anchor_${slug(id, 'place')}.png`,
    };
  });
  const placeByKey = new Map<string, StoryBibleLocation>();
  for (const place of locations) {
    placeByKey.set(place.id, place);
    placeByKey.set(place.name.toLowerCase(), place);
  }

  const storyBible: StoryBible = {
    series_art_style: file.style?.lookName
      ? applyStyleLock(file.style.lookName)
      : STYLE_LOCK,
    characters: bibleCharacters,
    key_locations: locations,
  };

  const scenes: StoryboardScene[] = [];
  file.chapters.forEach((chapter, chapterIndex) => {
    chapter.beats.forEach((beat) => {
      const present = (beat.characters || [])
        .map((id) => byId.get(id)?.id || id)
        .filter((id) => byId.has(id));
      const locked = present
        .map((id) => byId.get(id)?.visual_traits)
        .filter(Boolean)
        .join('. ');
      const place = beat.place
        ? placeByKey.get(beat.place) || placeByKey.get(beat.place.toLowerCase())
        : undefined;
      const imagePrompt = applyStyleLock(
        [locked, place?.architecture_and_palette, beat.text].filter(Boolean).join('. ')
      );
      const motion = beat.motion?.trim() || beat.camera?.trim() || '';
      const reverence = checkVisualReverence(`${imagePrompt} ${motion}`);
      if (!reverence.compliant) {
        scenes.push({
          scene_number: -1,
          act: 'Setup',
          chapter_title: '',
          title_en: '',
          title_ar: '',
          duration_sec: 6,
          narration_en: '',
          narration_ar: '',
          camera_direction: '',
          sound_design: '',
          image_prompt: '',
          motion_prompt: '',
          reverence_note: reverence.flaggedTerm || '',
        });
        return;
      }
      const number = scenes.length + 1;
      scenes.push({
        scene_number: number,
        act: actForChapter(chapterIndex, file.chapters.length),
        chapter_title: chapter.title?.trim() || `Chapter ${chapterIndex + 1}`,
        title_en: beat.text.slice(0, 72),
        title_ar: file.language === 'ar' ? beat.text.slice(0, 72) : file.title,
        duration_sec: 6,
        narration_en: beat.text,
        narration_ar: file.language === 'ar' ? beat.text : '',
        camera_direction: beat.camera || '',
        sound_design: beat.emotion ? `${beat.emotion} room tone` : '',
        image_prompt: imagePrompt,
        motion_prompt: motion,
        reverence_note: rules[0],
        present_entities: present,
        is_hero_clip: beat.importance === 'hero',
      });
    });
  });

  const blocked = scenes.find((scene) => scene.scene_number < 0);
  if (blocked) {
    return {
      ok: false,
      error: `A beat includes “${blocked.reverence_note}”. Remove it before any image or video call.`,
    };
  }

  const heroNumbers = scenes.filter((scene) => scene.is_hero_clip).map((scene) => scene.scene_number);
  const shortStart = heroNumbers[0] || 1;
  const shortEnd = Math.min(scenes.length, (heroNumbers.at(-1) || shortStart) + 0);

  const storyboard: ParableStoryboard = {
    id: stableId(file),
    title_en: file.title,
    title_ar: file.title,
    source_reference: file.genrePreset || 'Story file',
    hook_strategy: file.logline || scenes[0]?.narration_en || file.title,
    moral_reflection_en: file.logline || '',
    moral_reflection_ar: '',
    youtube_titles_en: [file.title],
    youtube_titles_ar: [file.title],
    shorts_scene_range: {
      start_scene: shortStart,
      end_scene: Math.max(shortStart, Math.min(scenes.length, shortEnd + 2)),
      rationale: 'Hero beats from the story file.',
      loop_bridge_en: '',
      loop_bridge_ar: '',
    },
    story_bible: storyBible,
    raw_story_text: file.chapters
      .flatMap((chapter) => chapter.beats.map((beat) => beat.text))
      .join('\n'),
    scenes,
    created_at: '1970-01-01T00:00:00.000Z',
  };

  return { ok: true, storyboard };
}
