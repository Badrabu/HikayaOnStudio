import {
  CAMERA_MOVES,
  type CameraMove,
  type ParableStoryboard,
  type StoryboardScene,
  type StoryBible,
} from '../types/storyboard';
import { checkVisualReverence } from '../utils/editorial';

const CAMERA_CLAUSE: Record<CameraMove, string> = {
  push_in: 'Slow push-in toward the still subject',
  pull_back: 'Slow pull-back revealing the wider place',
  pan_left: 'Gentle pan left across the frame',
  pan_right: 'Gentle lateral pan across the frame',
  tilt_up: 'Slow tilt up from the ground into the open sky',
};

function namedCamera(text: string): CameraMove | null {
  const lower = text.toLowerCase();
  if (/pull[\s-]?back|zoom\s*out|wide\s+reveal|receding/.test(lower)) return 'pull_back';
  if (/pan\s*left|track\s*left|drift\s*left|leftward/.test(lower)) return 'pan_left';
  if (/pan\s*right|track\s*right|drift\s*right|rightward|lateral\s+pan|pan\s+across/.test(lower)) {
    return 'pan_right';
  }
  if (/tilt\s*up|crane\s*up|skyward|upward/.test(lower)) return 'tilt_up';
  if (/push[\s-]?in|zoom\s*in|dolly\s*in|slowly\s+approach/.test(lower)) return 'push_in';
  return null;
}

function fallbackMove(scene: StoryboardScene, index: number): CameraMove {
  if (scene.act === 'Hook') return 'pull_back';
  if (scene.act === 'Climax') return 'push_in';
  if (scene.act === 'Reflection') return 'tilt_up';
  const cycle: CameraMove[] = ['pan_right', 'push_in', 'pan_left', 'pull_back'];
  return cycle[index % cycle.length];
}

function nextDifferent(move: CameraMove): CameraMove {
  const index = CAMERA_MOVES.indexOf(move);
  return CAMERA_MOVES[(index + 1) % CAMERA_MOVES.length];
}

/**
 * Picks one camera per scene. A move already written in the motion prompt or
 * stored on the scene is kept. Blank scenes are filled so two neighbors do
 * not share an accidental move.
 */
export function planCameras(scenes: StoryboardScene[]): CameraMove[] {
  const ordered = [...scenes].sort((a, b) => a.scene_number - b.scene_number);
  const planned: CameraMove[] = [];

  ordered.forEach((scene, index) => {
    const explicit = scene.camera_move && CAMERA_MOVES.includes(scene.camera_move)
      ? scene.camera_move
      : null;
    const named = namedCamera(`${scene.motion_prompt || ''} ${scene.camera_direction || ''}`);
    let move = explicit || named || fallbackMove(scene, index);
    const previous = planned[planned.length - 1];
    if (!explicit && !named && previous && move === previous) {
      move = nextDifferent(move);
    }
    planned.push(move);
  });

  return planned;
}

function anchorMotion(scene: StoryboardScene, bible?: StoryBible): string {
  const present = new Set(scene.present_entities || []);
  const traits = (bible?.characters || [])
    .filter((character) => present.has(character.id))
    .map((character) => character.visual_traits.trim())
    .filter(Boolean);

  const place = (bible?.key_locations || []).find((location) =>
    present.has(location.id)
  );

  const pieces = [
    traits[0],
    place ? `${place.name}: ${place.lighting_mood}` : '',
    'Cloth, dust, water, or foliage shift slightly. The frame holds.',
  ].filter(Boolean);

  for (const piece of pieces) {
    if (checkVisualReverence(piece).compliant) return piece;
  }
  return 'Dust and foliage shift slightly. The frame holds. No faces.';
}

function withCameraClause(scene: StoryboardScene, move: CameraMove, bible?: StoryBible): string {
  const current = (scene.motion_prompt || '').trim();
  if (namedCamera(`${current} ${scene.camera_direction || ''}`)) return current;
  const clause = CAMERA_CLAUSE[move];
  const body = current || anchorMotion(scene, bible);
  const combined = `${clause}. ${body}`;
  if (!checkVisualReverence(combined).compliant) {
    return `${clause}. Dust and foliage shift slightly. The frame holds. No faces.`;
  }
  return combined;
}

/**
 * Writes the planned camera onto every scene. Locked scenes keep their motion
 * prompt. Image prompts are left as they are.
 */
export function applyCameraPlan(
  storyboard: ParableStoryboard
): ParableStoryboard {
  const ordered = [...storyboard.scenes].sort((a, b) => a.scene_number - b.scene_number);
  const moves = planCameras(ordered);
  const moveByScene = new Map<number, CameraMove>();
  ordered.forEach((scene, index) => {
    moveByScene.set(scene.scene_number, moves[index]);
  });

  return {
    ...storyboard,
    scenes: storyboard.scenes.map((scene) => {
      const move = moveByScene.get(scene.scene_number) || 'push_in';
      if (scene.prompt_locked) {
        return { ...scene, camera_move: scene.camera_move || move };
      }
      return {
        ...scene,
        camera_move: move,
        motion_prompt: withCameraClause(scene, move, storyboard.story_bible),
      };
    }),
  };
}

export function formatRuntime(totalSec: number): string {
  const seconds = Math.max(0, Math.round(totalSec));
  const minutes = Math.floor(seconds / 60);
  const remain = seconds % 60;
  return `${minutes}:${String(remain).padStart(2, '0')}`;
}

export function cutStats(scenes: StoryboardScene[]): {
  totalSec: number;
  longestSec: number;
  heroCount: number;
  missingArt: number;
} {
  let totalSec = 0;
  let longestSec = 0;
  let heroCount = 0;
  let missingArt = 0;
  for (const scene of scenes) {
    totalSec += scene.duration_sec || 0;
    if ((scene.duration_sec || 0) > longestSec) longestSec = scene.duration_sec;
    if (scene.is_hero_clip) heroCount += 1;
    if (!scene.artwork_url) missingArt += 1;
  }
  return { totalSec, longestSec, heroCount, missingArt };
}
