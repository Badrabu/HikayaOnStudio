import { planCameras } from './shotDirector.ts';
import {
  CAMERA_MOVE_LABELS,
  STYLE_LOCK,
  SYSTEM_INSTRUCTION,
  type CameraMove,
  type ParableStoryboard,
  type StoryBibleCharacter,
  type StoryboardScene,
} from '../types/storyboard.ts';
import { shotCardSchema, type ShotCard } from '../types/shotCard.ts';
import { applyStyleLock, checkVisualReverence } from '../utils/editorial.ts';

export const IMAGE_DIALECT = 'gemini-3.1-flash-lite-image@2026-12-02';
export const MOTION_DIALECT = 'gemini-omni-1.2-flash@2026-12-02';
export const PROMPT_DIALECT = `${IMAGE_DIALECT}+${MOTION_DIALECT}`;

/** Golden snapshot of the Islamic system instruction. Prompt code may append. It must not edit this string. */
export const SYSTEM_INSTRUCTION_SHA256 =
  '36ed9c1f0390cbffc797d304e83a000ce33133c94dfeb80ba9b34b917e0f79cb';

const LENS_MM: Record<ShotCard['shotSize'], number> = {
  wide: 24,
  medium: 50,
  close_up: 85,
  extreme_close_up: 100,
  insert: 100,
};

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function clipDurationSec(seconds: number): number {
  const rounded = Number.isFinite(seconds) ? Math.round(seconds) : 6;
  return Math.min(6, Math.max(3, rounded));
}

function shotSizeFrom(scene: StoryboardScene): ShotCard['shotSize'] {
  const text = `${scene.camera_direction} ${scene.title_en}`.toLowerCase();
  if (text.includes('insert') || text.includes('detail')) return 'insert';
  if (text.includes('extreme')) return 'extreme_close_up';
  if (text.includes('close')) return 'close_up';
  if (text.includes('wide') || text.includes('establish')) return 'wide';
  return 'medium';
}

function angleFrom(scene: StoryboardScene): string {
  const text = scene.camera_direction.toLowerCase();
  if (text.includes('low')) return 'low angle';
  if (text.includes('high') || text.includes('overhead')) return 'high angle';
  return 'eye level';
}

function presentCharacters(
  scene: StoryboardScene,
  board: ParableStoryboard
): StoryBibleCharacter[] {
  const ids = new Set(scene.present_entities || []);
  return (board.story_bible?.characters || []).filter((character) => ids.has(character.id));
}

function locationLine(scene: StoryboardScene, board: ParableStoryboard): string {
  const ids = new Set(scene.present_entities || []);
  const place = (board.story_bible?.key_locations || []).find(
    (location) => ids.has(location.id) || scene.image_prompt.includes(location.name)
  );
  if (!place) return scene.image_prompt.replace(STYLE_LOCK, '').trim() || scene.title_en;
  return `${place.name}, ${place.architecture_and_palette}, ${place.lighting_mood}`;
}

export function buildShotCard(
  scene: StoryboardScene,
  board: ParableStoryboard,
  move: CameraMove,
  previous?: StoryboardScene,
  next?: StoryboardScene
): ShotCard {
  const characters = presentCharacters(scene, board);
  const shotSize = shotSizeFrom(scene);
  const subject = characters.length
    ? characters.map((character) => character.name).join(' and ')
    : scene.title_en;
  const wardrobe = characters
    .map((character) => character.visual_traits.trim())
    .filter(Boolean);
  const card: ShotCard = {
    sceneNumber: scene.scene_number,
    subject,
    characterIds: characters.map((character) => character.id),
    action: scene.narration_en.trim() || scene.title_en,
    emotion: scene.act,
    shotSize,
    angle: angleFrom(scene),
    lensMm: LENS_MM[shotSize],
    depthOfField: shotSize === 'wide' ? 'deep focus' : 'shallow focus on the subject',
    composition: 'rule of thirds, with a clear foreground and a distant background',
    lighting: 'warm lantern light and late daylight',
    colorPalette: 'terracotta, lapis, and burnished gold',
    timeOfDay: scene.image_prompt.toLowerCase().includes('night') ? 'night' : 'late day',
    weather: 'clear',
    environment: locationLine(scene, board),
    props: [],
    wardrobe,
    continuity: [
      previous ? `Match the light and clothes of scene ${previous.scene_number}.` : 'Opening shot.',
      next ? `Lead toward scene ${next.scene_number}.` : 'Closing shot.',
    ].join(' '),
    negative: ['text', 'watermarks', 'extra fingers', 'modern objects', 'depicted faces of sacred figures'],
    cameraMove: CAMERA_MOVE_LABELS[move],
    durationSec: clipDurationSec(scene.duration_sec),
    hero: Boolean(scene.is_hero_clip),
  };
  return shotCardSchema.parse(card);
}

function imageParagraph(card: ShotCard): string {
  const wardrobe =
    card.wardrobe.length > 0
      ? ` Keep this description word for word: ${card.wardrobe.join(' ')}`
      : ' No person is depicted; show the place, objects, and light.';
  return [
    `Create an image of a ${card.shotSize.replaceAll('_', ' ')}, ${card.angle}, ${card.lensMm}mm view of ${card.subject}.`,
    card.action,
    `The setting is ${card.environment}.`,
    `Light is ${card.lighting}, in a ${card.colorPalette} palette, at ${card.timeOfDay}.`,
    `The composition uses ${card.composition}, ${card.depthOfField}, 16:9.`,
    wardrobe,
  ].join(' ');
}

function motionParagraph(card: ShotCard): string {
  const motion = 'Cloth, dust, water, or light may move slightly.';
  if (card.hero) {
    return `Use this image as the starting frame. One continuous shot, no scene cuts. ${card.cameraMove} over ${card.durationSec} seconds. ${motion} Keep the composition, wardrobe, and silhouettes exactly as the still.`;
  }
  return `Hold the still. ${card.cameraMove}. ${motion}`;
}

export async function directScene(
  scene: StoryboardScene,
  board: ParableStoryboard,
  move: CameraMove,
  previous?: StoryboardScene,
  next?: StoryboardScene
): Promise<{ scene: StoryboardScene; blocked?: string }> {
  if (scene.prompt_locked) {
    return { scene };
  }
  const card = buildShotCard(scene, board, move, previous, next);
  const reverence = checkVisualReverence(
    `${card.subject} ${card.action} ${card.environment} ${card.wardrobe.join(' ')}`
  );
  if (!reverence.compliant) {
    return {
      scene: {
        ...scene,
        prompt_note: `Prompt blocked: “${reverence.flaggedTerm}” cannot be sent to an image or video model.`,
      },
      blocked: reverence.flaggedTerm,
    };
  }
  const image = applyStyleLock(imageParagraph(card), board.story_bible?.series_art_style || STYLE_LOCK);
  const motion = motionParagraph(card);
  const version = (await sha256Hex(`${PROMPT_DIALECT}\n${image}\n${motion}`)).slice(0, 16);
  return {
    scene: {
      ...scene,
      shot_card: card,
      camera_move: move,
      image_prompt: image,
      motion_prompt: motion,
      prompt_version: version,
      prompt_dialect: PROMPT_DIALECT,
      prompt_basic_image: scene.prompt_basic_image || scene.image_prompt,
      prompt_stale: false,
      prompt_note: undefined,
    },
  };
}

export async function applyPromptDirector(
  board: ParableStoryboard
): Promise<{ storyboard: ParableStoryboard; blocked: string[] }> {
  const moves = planCameras(board.scenes);
  const blocked: string[] = [];
  const scenes: StoryboardScene[] = [];
  for (let index = 0; index < board.scenes.length; index += 1) {
    const result = await directScene(
      board.scenes[index],
      board,
      moves[index],
      board.scenes[index - 1],
      board.scenes[index + 1]
    );
    if (result.blocked) blocked.push(`Scene ${board.scenes[index].scene_number}: ${result.blocked}`);
    scenes.push(result.scene);
  }
  return { storyboard: { ...board, scenes }, blocked };
}

export async function reviseCharacterDescription(
  board: ParableStoryboard,
  characterId: string,
  visualTraits: string
): Promise<{ ok: true; storyboard: ParableStoryboard } | { ok: false; error: string }> {
  const traits = visualTraits.trim();
  if (!traits) {
    return { ok: false, error: 'A locked description needs at least one visual detail.' };
  }
  const reverence = checkVisualReverence(traits);
  if (!reverence.compliant) {
    return {
      ok: false,
      error: `“${reverence.flaggedTerm}” cannot be locked into a character description.`,
    };
  }
  const characters = board.story_bible?.characters || [];
  if (!characters.some((character) => character.id === characterId)) {
    return { ok: false, error: 'That character is not in the story bible.' };
  }
  const nextBoard: ParableStoryboard = {
    ...board,
    story_bible: {
      series_art_style: board.story_bible?.series_art_style || STYLE_LOCK,
      key_locations: board.story_bible?.key_locations || [],
      characters: characters.map((character) =>
        character.id === characterId
          ? {
              ...character,
              visual_traits: traits,
              description_locked: true,
              reference_prompt: applyStyleLock(`${traits}. No face.`),
            }
          : character
      ),
    },
  };
  const moves = planCameras(nextBoard.scenes);
  const scenes: StoryboardScene[] = [];
  for (let index = 0; index < nextBoard.scenes.length; index += 1) {
    const scene = nextBoard.scenes[index];
    const affected = (scene.present_entities || []).includes(characterId);
    if (!affected) {
      scenes.push(scene);
      continue;
    }
    if (scene.prompt_locked) {
      scenes.push({ ...scene, prompt_stale: true });
      continue;
    }
    const result = await directScene(
      { ...scene, prompt_stale: true },
      nextBoard,
      moves[index],
      nextBoard.scenes[index - 1],
      nextBoard.scenes[index + 1]
    );
    scenes.push(result.blocked ? { ...scene, prompt_stale: true, prompt_note: result.scene.prompt_note } : result.scene);
  }
  return { ok: true, storyboard: { ...nextBoard, scenes } };
}
