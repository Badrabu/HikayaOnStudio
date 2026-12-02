import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPromptDirector,
  clipDurationSec,
  reviseCharacterDescription,
  SYSTEM_INSTRUCTION_SHA256,
  sha256Hex,
} from './promptDirector.ts';
import { STYLE_LOCK, SYSTEM_INSTRUCTION, type ParableStoryboard, type StoryboardScene } from '../types/storyboard.ts';

function scene(partial: Partial<StoryboardScene> & Pick<StoryboardScene, 'scene_number'>): StoryboardScene {
  return {
    act: 'Setup',
    chapter_title: 'Act',
    title_en: `Scene ${partial.scene_number}`,
    title_ar: 'مَشْهَد',
    duration_sec: 6,
    narration_en: 'The owner looks across the two gardens.',
    narration_ar: 'يَنْظُرُ الصّاحِبُ إِلَى الجَنَّتَيْنِ فِي ضَوْءِ المَسَاءِ.',
    camera_direction: 'Wide establishing view',
    sound_design: '',
    image_prompt: `Two gardens at dusk. ${STYLE_LOCK}`,
    motion_prompt: 'Basic motion.',
    reverence_note: 'No faces.',
    ...partial,
  };
}

function board(): ParableStoryboard {
  return {
    id: 'sb_prompt',
    created_at: '2026-12-02T00:00:00.000Z',
    title_en: 'Two gardens',
    title_ar: 'جَنَّتان',
    source_reference: 'Test',
    hook_strategy: 'A boast at dusk.',
    moral_reflection_en: 'The garden does not last.',
    moral_reflection_ar: 'الجَنَّةُ لا تَدُومُ.',
    youtube_titles_en: ['Two gardens'],
    youtube_titles_ar: ['جَنَّتان'],
    shorts_scene_range: {
      start_scene: 1,
      end_scene: 1,
      rationale: 'Hook',
      loop_bridge_en: 'Back to the boast.',
      loop_bridge_ar: 'عَوْدَةٌ إِلَى الفَخْرِ.',
    },
    story_bible: {
      series_art_style: STYLE_LOCK,
      characters: [
        {
          id: 'owner',
          name: 'Owner',
          subject_type: 'human_silhouette',
          visual_traits: 'burnished copper cloak, no face',
          reference_prompt: `burnished copper cloak, no face. ${STYLE_LOCK}`,
          anchor_filename: 'anchor_owner.png',
        },
      ],
      key_locations: [
        {
          id: 'gardens',
          name: 'Two gardens',
          architecture_and_palette: 'terraced sandstone and vines',
          lighting_mood: 'late gold light',
          reference_prompt: `terraces. ${STYLE_LOCK}`,
          anchor_filename: 'anchor_gardens.png',
        },
      ],
    },
    scenes: [
      scene({
        scene_number: 1,
        is_hero_clip: true,
        duration_sec: 12,
        present_entities: ['owner', 'gardens'],
      }),
      scene({
        scene_number: 2,
        title_en: 'Empty gate',
        narration_en: 'The gate stands empty after the boast.',
        present_entities: ['gardens'],
        prompt_locked: true,
        image_prompt: `Locked gate. ${STYLE_LOCK}`,
        motion_prompt: 'Do not rewrite this motion line.',
      }),
    ],
  };
}

test('the Islamic system instruction is unchanged', async () => {
  assert.equal(await sha256Hex(SYSTEM_INSTRUCTION), SYSTEM_INSTRUCTION_SHA256);
});

test('a hero prompt copies the locked description and stays inside a 6 second clip', async () => {
  const directed = await applyPromptDirector(board());
  const hero = directed.storyboard.scenes[0];
  assert.match(hero.image_prompt, /burnished copper cloak, no face/);
  assert.match(hero.image_prompt, /Create an image of/);
  assert.ok(hero.image_prompt.endsWith(STYLE_LOCK));
  assert.match(hero.motion_prompt, /Use this image as the starting frame/);
  assert.match(hero.motion_prompt, /One continuous shot/);
  assert.equal(hero.shot_card?.durationSec, 6);
  assert.equal(hero.shot_card?.wardrobe[0], 'burnished copper cloak, no face');
  assert.equal(hero.prompt_basic_image, board().scenes[0].image_prompt);
  assert.equal(clipDurationSec(15), 6);
});

test('a locked scene is not rewritten', async () => {
  const directed = await applyPromptDirector(board());
  const locked = directed.storyboard.scenes[1];
  assert.equal(locked.motion_prompt, 'Do not rewrite this motion line.');
  assert.equal(locked.image_prompt, `Locked gate. ${STYLE_LOCK}`);
  assert.equal(locked.shot_card, undefined);
});

test('changing a locked description marks only the shots that include that character', async () => {
  const first = await applyPromptDirector(board());
  const untouchedVersion = first.storyboard.scenes[1].prompt_version;
  const revised = await reviseCharacterDescription(
    first.storyboard,
    'owner',
    'indigo wool cloak, no face'
  );
  assert.equal(revised.ok, true);
  if (!revised.ok) return;
  assert.match(revised.storyboard.scenes[0].image_prompt, /indigo wool cloak, no face/);
  assert.equal(revised.storyboard.scenes[0].image_prompt.includes('burnished copper cloak'), false);
  assert.equal(revised.storyboard.scenes[1].image_prompt, `Locked gate. ${STYLE_LOCK}`);
  assert.equal(revised.storyboard.scenes[1].prompt_version, untouchedVersion);
  assert.equal(revised.storyboard.scenes[1].prompt_stale, undefined);
  assert.equal(revised.storyboard.story_bible?.characters[0].description_locked, true);
});

test('a locked shot that uses the character is marked stale and is not rewritten', async () => {
  const source = board();
  source.scenes[1] = { ...source.scenes[1], present_entities: ['owner'] };
  const revised = await reviseCharacterDescription(source, 'owner', 'indigo wool cloak, no face');
  assert.equal(revised.ok, true);
  if (!revised.ok) return;
  assert.equal(revised.storyboard.scenes[1].prompt_stale, true);
  assert.equal(revised.storyboard.scenes[1].motion_prompt, 'Do not rewrite this motion line.');
  assert.equal(revised.storyboard.scenes[1].image_prompt.includes('indigo wool cloak'), false);
});

test('a restricted description is refused before it can be locked', async () => {
  const revised = await reviseCharacterDescription(board(), 'owner', 'prophet face in close detail');
  assert.equal(revised.ok, false);
});
