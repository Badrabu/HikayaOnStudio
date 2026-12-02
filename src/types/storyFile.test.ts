import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STORY_FILE_TEMPLATE,
  listOpenFields,
  parseStoryFileJson,
  storyFileToStoryboard,
  type StoryFileV1,
} from './storyFile.ts';

test('the filled template is a valid story file', () => {
  const parsed = parseStoryFileJson(JSON.stringify(STORY_FILE_TEMPLATE));
  assert.equal(parsed.ok, true);
});

test('invalid JSON reports the field path and does not become a storyboard', () => {
  const parsed = parseStoryFileJson('{"title":"","chapters":[{"beats":[{"text":"","importance":"huge"}]}]}');
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.match(parsed.issues.join('\n'), /title/);
  assert.match(parsed.issues.join('\n'), /chapters\.0\.beats\.0\.text/);
  assert.match(parsed.issues.join('\n'), /importance/);
});

test('a character edit is copied into every shot that includes that character', () => {
  const file: StoryFileV1 = {
    ...STORY_FILE_TEMPLATE,
    characters: [
      {
        ...STORY_FILE_TEMPLATE.characters![0],
        wardrobe: ['burnished copper cloak'],
        mustNotChange: ['burnished copper cloak', 'no face'],
      },
    ],
  };
  const merged = storyFileToStoryboard(file);
  assert.equal(merged.ok, true);
  if (!merged.ok) return;
  const withOwner = merged.storyboard.scenes.filter((scene) =>
    scene.present_entities?.includes('owner')
  );
  const withoutOwner = merged.storyboard.scenes.filter(
    (scene) => !scene.present_entities?.includes('owner')
  );
  assert.ok(withOwner.length >= 1);
  assert.ok(withoutOwner.length >= 1);
  for (const scene of withOwner) {
    assert.match(scene.image_prompt, /burnished copper cloak/);
  }
  for (const scene of withoutOwner) {
    assert.equal(scene.image_prompt.includes('burnished copper cloak'), false);
  }
  assert.equal(
    merged.storyboard.story_bible?.characters[0].visual_traits.includes('burnished copper cloak'),
    true
  );
});

test('the same file merged twice yields the same story bible line and id', () => {
  const first = storyFileToStoryboard(STORY_FILE_TEMPLATE);
  const second = storyFileToStoryboard(STORY_FILE_TEMPLATE);
  assert.equal(first.ok && second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.equal(first.storyboard.id, second.storyboard.id);
  assert.equal(
    first.storyboard.story_bible?.characters[0].visual_traits,
    second.storyboard.story_bible?.characters[0].visual_traits
  );
});

test('a restricted depiction is rejected before a storyboard exists', () => {
  const file: StoryFileV1 = {
    title: 'Blocked',
    chapters: [
      {
        beats: [{ text: 'A prophet face fills the frame.', importance: 'hero' }],
      },
    ],
  };
  const merged = storyFileToStoryboard(file);
  assert.equal(merged.ok, false);
});

test('missing optional fields stay open instead of being invented', () => {
  const file: StoryFileV1 = {
    title: 'A short parable',
    chapters: [{ beats: [{ text: 'A lantern burns in an empty courtyard.' }] }],
  };
  const open = listOpenFields(file);
  assert.ok(open.includes('logline'));
  assert.ok(open.includes('characters'));
  const merged = storyFileToStoryboard(file);
  assert.equal(merged.ok, true);
  if (!merged.ok) return;
  assert.equal(merged.storyboard.scenes.length, 1);
  assert.equal(merged.storyboard.story_bible?.characters.length, 0);
});
