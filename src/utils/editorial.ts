import {
  STYLE_LOCK,
  TARGET_MAX_WORDS,
  TARGET_MIN_WORDS,
  type ParableStoryboard,
  type StoryboardScene,
} from '../types/storyboard';

const RESTRICTED_DEPICTION_TERMS = [
  'prophet face',
  'prophet muhammad',
  'messenger face',
  'angel wings',
  'archangel',
  'jibril',
  'gabriel',
  'companion face',
  'abu bakr',
  'umar ibn',
  'uthman',
  'ali ibn',
];

/**
 * Regex patterns for conflicting camera/live-action/AI-generator style keywords
 * that must be scrubbed from pasted outlines and generated prompts so every
 * visual frame stays unified in the active Series Art Style.
 */
const CONFLICTING_STYLE_REGEXES: RegExp[] = [
  /\b(?:ultra[\s-]?)?photorealistic\b/gi,
  /\bhyper[\s-]?realistic\b/gi,
  /\bphoto[\s-]?realism\b/gi,
  /\blive[\s-]?action\b/gi,
  /\b35\s?mm(?:\s+film)?(?:\s+grain)?\b/gi,
  /\b70\s?mm(?:\s+imax|\s+film)?\b/gi,
  /\b16\s?mm(?:\s+film)?\b/gi,
  /\b(?:shot\s+on\s+)?(?:arri\s+alexa|red\s+v-?raptor|red\s+komodo|sony\s+fx\d+|canon\s+eos|nikon|leica|dslr|kodak\s+portra|fuji\s+velvia)\b/gi,
  /\b(?:4k|8k|16k)(?:\s+(?:uhd|hdr|resolution|raw))?\b/gi,
  /\b(?:unreal\s+engine(?:\s*\d+)?|octane\s+render|v-?ray|ray[\s-]?tracing|cgi|3d\s+pixar|3d\s+render)\b/gi,
  /\b(?:midjourney|sora|runway(?:\s+gen-?\d+)?|dall-?e|stable\s+diffusion|kling|pika|veo\s*\d*)\b(?:\s+prompt|\s+style)?/gi,
  /\b(?:f\/\d+(?:\.\d+)?|iso\s*\d+|anamorphic\s+lens|bokeh\s+photography|film\s+grain|raw\s+photo)\b/gi,
  /--(?:ar|v|style|stylize|chaos|q|quality|seed|no)\s+[^\s,.;]+/gi,
];

/**
 * Strips conflicting photorealistic, camera-gear, and external generator keywords
 * from a prompt while preserving clean natural punctuation.
 */
export function scrubConflictingStyleTokens(prompt: string): string {
  let cleaned = prompt || '';
  for (const regex of CONFLICTING_STYLE_REGEXES) {
    cleaned = cleaned.replace(regex, '');
  }
  return cleaned
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/(?:,\s*){2,}/g, ', ')
    .replace(/,\s*\./g, '.')
    .replace(/\.\s*\./g, '.')
    .replace(/^[\s,.;:–-]+/, '')
    .replace(/[\s,;:–-]+$/, '')
    .trim();
}

/**
 * Detects whether a pasted raw story contains conflicting camera/photo/generator tags
 * that will be automatically scrubbed into the Series Art Style.
 */
export function detectConflictingStyleKeywords(rawText: string): string[] {
  const found = new Set<string>();
  for (const regex of CONFLICTING_STYLE_REGEXES) {
    regex.lastIndex = 0;
    const matches = rawText.match(regex);
    if (matches) {
      for (const m of matches) {
        const clean = m.trim();
        if (clean) found.add(clean);
      }
    }
  }
  return Array.from(found);
}

/**
 * Estimates the number of pre-formatted scene or beat markers inside a pasted outline
 * (e.g., "Scene 1:", "1.", "Beat 3 -", "Shot 4:") so the prompt generator knows when
 * to expand beats to meet the selected Pacing target.
 */
export function detectPastedOutlineSceneCount(rawText: string): number {
  const lines = (rawText || '').split(/\r?\n/);
  let sceneMarkerCount = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      /^(?:scene|shot|beat|frame|part)\s*\d+\b/i.test(trimmed) ||
      /^\d{1,2}[.)]\s+\S/.test(trimmed) ||
      /^#{1,4}\s*(?:scene|shot|beat)\s*\d+\b/i.test(trimmed)
    ) {
      sceneMarkerCount += 1;
    }
  }
  return sceneMarkerCount;
}

export function countEnglishWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function hasExactStyleLock(imagePrompt: string): boolean {
  return imagePrompt.trim().endsWith(STYLE_LOCK);
}

export function applyStyleLock(
  imagePrompt: string,
  seriesArtStyle: string = STYLE_LOCK
): string {
  const trimmed = (imagePrompt || '').trim();
  const stripped = trimmed
    .replace(/Warm Levantine painterly 2D cartoon animation style[\s\S]*$/i, '')
    .replace(/Warm painterly 2D storybook animation style[\s\S]*$/i, '')
    .trim();
  const scrubbed = scrubConflictingStyleTokens(stripped).replace(/[.,;\s]+$/, '');
  return scrubbed ? `${scrubbed}. ${seriesArtStyle}` : seriesArtStyle;
}

export function checkVisualReverence(imagePrompt: string): {
  compliant: boolean;
  flaggedTerm?: string;
} {
  const lower = imagePrompt.toLowerCase();
  for (const term of RESTRICTED_DEPICTION_TERMS) {
    if (lower.includes(term)) {
      return { compliant: false, flaggedTerm: term };
    }
  }
  return { compliant: true };
}

export interface ChapterGroup {
  chapterIndex: number;
  title: string;
  startScene: number;
  endScene: number;
  startSec: number;
  startTimecode: string;
  scenes: StoryboardScene[];
}

export function fallbackChapterTitle(scene: StoryboardScene): string {
  const clean = scene.chapter_title?.trim();
  if (clean) return clean;
  switch (scene.act) {
    case 'Hook':
      return 'Act 1: Opening Hook';
    case 'Setup':
      return 'Act 2: World & Setting';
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

/**
 * Groups consecutive scenes sharing the same chapter_title into ordered act/chapter blocks
 * with accurate start timestamps for both UI dividers and YouTube Chapters compilation.
 */
export function groupScenesByChapter(
  scenes: StoryboardScene[],
  startSecByScene?: Record<number, number>
): ChapterGroup[] {
  if (scenes.length === 0) return [];

  const groups: ChapterGroup[] = [];
  let runningSec = 0;

  for (const scene of scenes) {
    const title = fallbackChapterTitle(scene);
    const sceneStartSec =
      startSecByScene && typeof startSecByScene[scene.scene_number] === 'number'
        ? startSecByScene[scene.scene_number]
        : runningSec;

    const prev = groups[groups.length - 1];
    if (prev && prev.title.toLowerCase() === title.toLowerCase()) {
      prev.scenes.push(scene);
      prev.endScene = scene.scene_number;
    } else {
      const normalizedStart = groups.length === 0 ? 0 : sceneStartSec;
      groups.push({
        chapterIndex: groups.length + 1,
        title,
        startScene: scene.scene_number,
        endScene: scene.scene_number,
        startSec: normalizedStart,
        startTimecode: formatTimecode(normalizedStart),
        scenes: [scene],
      });
    }

    runningSec += scene.duration_sec;
  }

  return groups;
}

export function formatYoutubeChaptersBlock(
  scenes: StoryboardScene[],
  startSecByScene?: Record<number, number>
): string {
  const chapters = groupScenesByChapter(scenes, startSecByScene);
  return chapters
    .map((chapter) => `${chapter.startTimecode} ${chapter.title}`)
    .join('\n');
}

export interface StoryboardAuditSummary {
  totalDurationSec: number;
  shortsDurationSec: number;
  styleLockCount: number;
  wordCountPassCount: number;
  reverencePassCount: number;
  motionPromptCount: number;
  chapterCount: number;
}

export function auditStoryboard(storyboard: ParableStoryboard): StoryboardAuditSummary {
  let totalDurationSec = 0;
  let shortsDurationSec = 0;
  let styleLockCount = 0;
  let wordCountPassCount = 0;
  let reverencePassCount = 0;
  let motionPromptCount = 0;

  const { start_scene, end_scene } = storyboard.shorts_scene_range;

  for (const scene of storyboard.scenes) {
    totalDurationSec += scene.duration_sec;
    if (scene.scene_number >= start_scene && scene.scene_number <= end_scene) {
      shortsDurationSec += scene.duration_sec;
    }
    if (hasExactStyleLock(scene.image_prompt)) {
      styleLockCount += 1;
    }
    const words = countEnglishWords(scene.narration_en);
    if (words >= TARGET_MIN_WORDS && words <= TARGET_MAX_WORDS) {
      wordCountPassCount += 1;
    }
    if (
      checkVisualReverence(scene.image_prompt).compliant &&
      checkVisualReverence(scene.motion_prompt || '').compliant
    ) {
      reverencePassCount += 1;
    }
    if (scene.motion_prompt && scene.motion_prompt.trim().length > 0) {
      motionPromptCount += 1;
    }
  }

  const chapterCount = groupScenesByChapter(storyboard.scenes).length;

  return {
    totalDurationSec,
    shortsDurationSec,
    styleLockCount,
    wordCountPassCount,
    reverencePassCount,
    motionPromptCount,
    chapterCount,
  };
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSrtTimestamp(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const totalMs = Math.round(clamped * 1000);
  const hours = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtContent(
  scenes: StoryboardScene[],
  language: 'en' | 'ar',
  options?: {
    exactDurationsSec?: Record<number, number>;
    pauseBetweenScenesSec?: number;
  }
): string {
  const exactDurations = options?.exactDurationsSec;
  const pauseSec = options?.pauseBetweenScenesSec ?? 0;
  let cursor = 0;

  return scenes
    .map((scene, index) => {
      const duration =
        exactDurations && typeof exactDurations[scene.scene_number] === 'number'
          ? exactDurations[scene.scene_number]
          : scene.duration_sec;
      const start = formatSrtTimestamp(cursor);
      const endSec = cursor + duration;
      const end = formatSrtTimestamp(endSec);
      cursor = endSec + (index < scenes.length - 1 ? pauseSec : 0);
      const line = language === 'en' ? scene.narration_en : scene.narration_ar;
      return `${index + 1}\n${start} --> ${end}\n${line}\n`;
    })
    .join('\n');
}

export function buildMarkdownScript(storyboard: ParableStoryboard): string {
  const { start_scene, end_scene, rationale, loop_bridge_en, loop_bridge_ar } =
    storyboard.shorts_scene_range;

  const chapters = groupScenesByChapter(storyboard.scenes);

  const bibleLines: string[] = [];
  if (storyboard.story_bible) {
    bibleLines.push(`### Story Bible — Visual Continuity Anchors`);
    bibleLines.push(`**Series Art Style:** ${storyboard.story_bible.series_art_style}`);
    if (storyboard.story_bible.characters.length > 0) {
      bibleLines.push(`\n**Recurring Subjects & Animal Companions:**`);
      for (const ch of storyboard.story_bible.characters) {
        bibleLines.push(
          `- **${ch.name}** (${ch.subject_type}) — ${ch.visual_traits} [Anchor: \`${ch.anchor_filename}\`]`
        );
      }
    }
    if (storyboard.story_bible.key_locations.length > 0) {
      bibleLines.push(`\n**Locked Key Locations & Landmarks:**`);
      for (const loc of storyboard.story_bible.key_locations) {
        bibleLines.push(
          `- **${loc.name}** — ${loc.architecture_and_palette} (${loc.lighting_mood}) [Anchor: \`${loc.anchor_filename}\`]`
        );
      }
    }
    bibleLines.push(``);
  }

  const header = [
    `# ${storyboard.title_en}`,
    `## ${storyboard.title_ar}`,
    ``,
    `**Source:** ${storyboard.source_reference}`,
    `**Scene Count:** ${storyboard.scenes.length} Scenes · ${chapters.length} Chapters`,
    `**Hook Strategy:** ${storyboard.hook_strategy}`,
    `**Shorts Cut:** Scenes ${start_scene}–${end_scene} (${rationale})`,
    ``,
    `### YouTube Chapters`,
    ...chapters.map((ch) => `- ${ch.startTimecode} ${ch.title}`),
    ``,
    ...bibleLines,
    `### YouTube Title Options`,
    ...storyboard.youtube_titles_en.map((t, i) => `${i + 1}. ${t}`),
    ...storyboard.youtube_titles_ar.map((t, i) => `${i + 1}. ${t}`),
    ``,
    `---`,
    ``,
  ].join('\n');

  const body = chapters
    .map((chapter) => {
      const chapterHeading = `## ${chapter.title} (${chapter.startTimecode} · Scenes ${String(chapter.startScene).padStart(2, '0')}–${String(chapter.endScene).padStart(2, '0')})\n`;
      const sceneBlocks = chapter.scenes
        .map((scene) => {
          const inShort =
            scene.scene_number >= start_scene && scene.scene_number <= end_scene
              ? ' [YOUTUBE SHORT]'
              : '';
          return [
            `### Scene ${String(scene.scene_number).padStart(2, '0')} — ${scene.title_en} / ${scene.title_ar} (${scene.act}, ${scene.duration_sec}s)${inShort}`,
            ``,
            `**English Voiceover (${countEnglishWords(scene.narration_en)} words):**`,
            scene.narration_en,
            ``,
            `**Arabic Voiceover (Vocalized Fusha):**`,
            scene.narration_ar,
            ``,
            `**Camera:** ${scene.camera_direction}`,
            `**Sound:** ${scene.sound_design}`,
            `**Image Prompt:** ${scene.image_prompt}`,
            `**Motion Prompt:** ${scene.motion_prompt}`,
            ``,
          ].join('\n');
        })
        .join('\n---\n\n');
      return `${chapterHeading}\n${sceneBlocks}`;
    })
    .join('\n========================================\n\n');

  const footer = [
    `---`,
    `### Shorts Seamless Loop Bridge`,
    `- **EN:** ${loop_bridge_en}`,
    `- **AR:** ${loop_bridge_ar}`,
    ``,
    `### Closing Reflection`,
    `- **EN:** ${storyboard.moral_reflection_en}`,
    `- **AR:** ${storyboard.moral_reflection_ar}`,
  ].join('\n');

  return `${header}${body}\n${footer}\n`;
}

export function buildBatchPromptsText(storyboard: ParableStoryboard): string {
  const anchorBlocks: string[] = [];
  if (storyboard.story_bible) {
    for (const ch of storyboard.story_bible.characters) {
      anchorBlocks.push(
        `STORY BIBLE CHARACTER ANCHOR — ${ch.name} (${ch.subject_type}) [${ch.anchor_filename}]\nVISUAL TRAITS: ${ch.visual_traits}\nREFERENCE PROMPT:\n${ch.reference_prompt}`
      );
    }
    for (const loc of storyboard.story_bible.key_locations) {
      anchorBlocks.push(
        `STORY BIBLE LOCATION ANCHOR — ${loc.name} [${loc.anchor_filename}]\nARCHITECTURE & PALETTE: ${loc.architecture_and_palette}\nREFERENCE PROMPT:\n${loc.reference_prompt}`
      );
    }
  }

  const sceneBlocks = storyboard.scenes.map(
    (scene) =>
      `SCENE ${String(scene.scene_number).padStart(2, '0')} — ${scene.title_en} [${fallbackChapterTitle(scene)} · ${scene.act}]\nIMAGE PROMPT:\n${scene.image_prompt}\n\nMOTION PROMPT:\n${scene.motion_prompt}`
  );

  return [...anchorBlocks, ...sceneBlocks].join(
    '\n\n----------------------------------------\n\n'
  );
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
