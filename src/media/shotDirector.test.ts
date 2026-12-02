import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCameraPlan, planCameras } from './shotDirector.ts';
import { STYLE_LOCK, type ParableStoryboard, type StoryboardScene } from '../types/storyboard.ts';

function scene(partial: Partial<StoryboardScene> & Pick<StoryboardScene, 'scene_number'>): StoryboardScene {
  return {
    act: 'Setup',
    chapter_title: 'Act',
    title_en: `Scene ${partial.scene_number}`,
    title_ar: 'مَشْهَد',
    duration_sec: 6,
    narration_en: 'A quiet terrace holds the evening light.',
    narration_ar: 'تَبْقَى المِصْطَبَةُ هَادِئَةً فِي ضَوْءِ المَسَاءِ.',
    camera_direction: '',
    sound_design: '',
    image_prompt: `Sandstone terrace at dusk. ${STYLE_LOCK}`,
    motion_prompt: '',
    reverence_note: 'No faces.',
    ...partial,
  };
}

test('a written lateral pan stays a lateral pan', () => {
  const moves = planCameras([
    scene({
      scene_number: 1,
      motion_prompt: 'Gentle lateral pan across the still waterwheel as mist drifts.',
    }),
  ]);
  assert.deepEqual(moves, ['pan_right']);
});

test('blank neighbors do not repeat the same camera', () => {
  const moves = planCameras([
    scene({ scene_number: 1, act: 'Hook' }),
    scene({ scene_number: 2, act: 'Hook' }),
    scene({ scene_number: 3, act: 'Hook' }),
  ]);
  assert.equal(moves[0], 'pull_back');
  assert.notEqual(moves[1], moves[0]);
  assert.notEqual(moves[2], moves[1]);
});

test('a locked scene keeps its motion prompt', () => {
  const board: ParableStoryboard = {
    id: 'sb_test',
    title_en: 'Test',
    title_ar: 'اختبار',
    source_reference: 'Test',
    hook_strategy: 'Test',
    moral_reflection_en: 'Test',
    moral_reflection_ar: 'اختبار',
    youtube_titles_en: ['Test'],
    youtube_titles_ar: ['اختبار'],
    shorts_scene_range: {
      start_scene: 1,
      end_scene: 1,
      rationale: 'Test',
      loop_bridge_en: 'Test',
      loop_bridge_ar: 'اختبار',
    },
    scenes: [
      scene({
        scene_number: 1,
        prompt_locked: true,
        motion_prompt: 'Hold. Do not rewrite this line.',
      }),
    ],
    created_at: '2026-12-02T00:00:00.000Z',
  };

  const next = applyCameraPlan(board);
  assert.equal(next.scenes[0].motion_prompt, 'Hold. Do not rewrite this line.');
  assert.equal(next.scenes[0].image_prompt, board.scenes[0].image_prompt);
  assert.ok(next.scenes[0].camera_move);
});

test('a reverence flag in an anchor trait is not copied into the motion line', () => {
  const board: ParableStoryboard = {
    id: 'sb_test_reverence',
    title_en: 'Test',
    title_ar: 'اختبار',
    source_reference: 'Test',
    hook_strategy: 'Test',
    moral_reflection_en: 'Test',
    moral_reflection_ar: 'اختبار',
    youtube_titles_en: ['Test'],
    youtube_titles_ar: ['اختبار'],
    shorts_scene_range: {
      start_scene: 1,
      end_scene: 1,
      rationale: 'Test',
      loop_bridge_en: 'Test',
      loop_bridge_ar: 'اختبار',
    },
    story_bible: {
      series_art_style: STYLE_LOCK,
      characters: [
        {
          id: 'char_bad',
          name: 'Blocked',
          subject_type: 'human_silhouette',
          visual_traits: 'prophet face in close detail',
          reference_prompt: 'blocked',
          anchor_filename: 'x.png',
        },
      ],
      key_locations: [],
    },
    scenes: [
      scene({
        scene_number: 1,
        act: 'Setup',
        present_entities: ['char_bad'],
        motion_prompt: '',
        camera_direction: '',
      }),
    ],
    created_at: '2026-12-02T00:00:00.000Z',
  };

  const next = applyCameraPlan(board);
  assert.equal(next.scenes[0].motion_prompt.toLowerCase().includes('prophet face'), false);
  assert.match(next.scenes[0].motion_prompt, /lateral pan/i);
});
