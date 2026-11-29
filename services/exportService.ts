import JSZip from 'jszip';
import {
  buildStoryContextFromStoryboard,
  type ParableStoryboard,
  type StoryContext,
  type StoryboardScene,
  type VoiceName,
} from '../src/types/storyboard';
import {
  formatTimecode,
  groupScenesByChapter,
} from '../src/utils/editorial';
import {
  DEFAULT_DELIVERY_AR,
  DEFAULT_VOICE_AR,
  SLOT_PADDING_SECONDS,
  encodeWavFromPcm,
  ensureAllScenesArabicAudio,
  stitchArabicTracks,
  synthesizeNarrationClip,
  type AudioBatchProgressUpdate,
  type CachedAudioClip,
  type MatchedSceneAudioFiles,
  type RawSceneArabicAudio,
  type SyncedArabicMasterAudio,
  type SyncedSceneSlot,
} from './audioService';
import {
  buildConformFfmpegArgs,
  computeVideoConformPlan,
  conformSceneToH264MatchDuration,
  type ConformPlan,
} from './ffmpegService';
import {
  batchPrepareSceneMedia,
  batchPrepareStoryBibleAnchors,
  fetchMediaUrlAsBlob,
  type AnchorSubjectItem,
  type GeneratedImageResult,
} from './mediaService';

// Re-export Arabic audio & 0.75x retime + hold-drift conform primitives
export {
  DEFAULT_DELIVERY_AR,
  DEFAULT_VOICE_AR,
  SLOT_PADDING_SECONDS,
  buildConformFfmpegArgs,
  computeVideoConformPlan,
  encodeWavFromPcm,
  ensureAllScenesArabicAudio,
  stitchArabicTracks,
  synthesizeNarrationClip,
  type AudioBatchProgressUpdate,
  type CachedAudioClip,
  type ConformPlan,
  type MatchedSceneAudioFiles,
  type RawSceneArabicAudio,
  type SyncedArabicMasterAudio,
  type SyncedSceneSlot,
};

export type FileSystemPermissionStateLike = 'granted' | 'denied' | 'prompt';

export interface WritableFileStreamLike {
  write: (data: Blob | string | ArrayBuffer | ArrayBufferView) => Promise<void>;
  close: () => Promise<void>;
}

export interface WritableFileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  createWritable: () => Promise<WritableFileStreamLike>;
}

export interface WritableDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<WritableDirectoryHandle>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<WritableFileHandleLike>;
  values?: () => AsyncIterable<WritableDirectoryHandle | WritableFileHandleLike>;
  entries?: () => AsyncIterable<[string, WritableDirectoryHandle | WritableFileHandleLike]>;
  queryPermission?: (descriptor?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemPermissionStateLike>;
  requestPermission?: (descriptor?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemPermissionStateLike>;
}

export type PickDriveFolderResult =
  | { ok: true; handle: WritableDirectoryHandle; folderName: string }
  | { ok: false; cancelled?: boolean; blocked?: boolean; reason?: string };

export interface ArabicMasterBundle {
  arBlob: Blob;
  arBlobUrl: string;
  totalDurationSec: number;
  slots: SyncedSceneSlot[];
  sceneFiles: MatchedSceneAudioFiles[];
  timelineXml: string;
  youtubeSeo: string;
  storyMasterJson: string;
  exportMode: 'directory' | 'zip' | 'zip_fallback';
  storyFolderName: string;
  versionFolderName: string;
  savedPathDisplay: string;
  fallbackNotice?: string;
  zipBlob?: Blob;
  zipBlobUrl?: string;
  zipFilename: string;
  arVoice: VoiceName;
}

// Keep alias so existing imports remain clean
export type DualSyncedMasterBundle = ArabicMasterBundle;

export interface ExportProgressUpdate {
  phase: 'audio' | 'stitching' | 'conforming' | 'packaging' | 'writing';
  completedSteps: number;
  totalSteps: number;
  sceneNumber: number;
  totalScenes: number;
  language?: 'ar';
  retrying?: boolean;
  detail: string;
}

/**
 * Sanitizes an episode title into a clean cross-platform folder name
 * e.g. "The People of the Cave" -> "The_People_of_the_Cave".
 */
export function sanitizeFolderName(title: string): string {
  const cleaned = String(title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/[^A-Za-z0-9\u0600-\u06FF]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);

  return cleaned || 'Hikayah_Episode';
}

/**
 * Formats a timestamped version folder name: `v{N}_{YYYY-MM-DD}_{HH-mm}`
 * e.g. `v1_2026-11-28_10-30`.
 */
export function formatVersionFolderName(versionNumber: number, date: Date = new Date()): string {
  const safeN = Math.max(1, Math.floor(versionNumber));
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `v${safeN}_${yyyy}-${mm}-${dd}_${hh}-${min}`;
}

/**
 * Inspects existing subdirectories inside `<Base>/<Story_Name>/` to find the highest `v{N}_*`
 * folder number and returns `max + 1` (starting at `1`).
 */
export async function detectNextVersionNumber(
  storyDirHandle: WritableDirectoryHandle
): Promise<number> {
  let maxVersion = 0;

  const inspectEntry = (entry: { kind?: string; name?: string }) => {
    if (entry.kind !== 'directory' || typeof entry.name !== 'string') return;
    const match = /^v(\d+)(?:_|$)/i.exec(entry.name.trim());
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxVersion) {
        maxVersion = parsed;
      }
    }
  };

  if (typeof storyDirHandle.values === 'function') {
    for await (const entry of storyDirHandle.values()) {
      inspectEntry(entry);
    }
  } else if (typeof storyDirHandle.entries === 'function') {
    for await (const [, entry] of storyDirHandle.entries()) {
      inspectEntry(entry);
    }
  }

  return maxVersion + 1;
}

function getNextLocalVersionNumber(storyFolderName: string): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 1;
    const raw = window.localStorage.getItem(`hikayah_episode_version_${storyFolderName}`);
    const last = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(last) && last > 0 ? last + 1 : 1;
  } catch {
    return 1;
  }
}

function recordLocalVersionNumber(storyFolderName: string, versionNumber: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      `hikayah_episode_version_${storyFolderName}`,
      String(versionNumber)
    );
  } catch {
    // ignore storage limits
  }
}

/**
 * Prompts the user to pick their local Google Drive folder (e.g. `Hikayah_Studio`) via
 * the File System Access API (`window.showDirectoryPicker({ mode: 'readwrite' })`).
 * Gracefully detects unsupported browsers or iframe `SecurityError` restrictions.
 */
export async function pickBaseDriveFolder(): Promise<PickDriveFolderResult> {
  const win = typeof window !== 'undefined' ? (window as unknown as {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }) => Promise<WritableDirectoryHandle>;
  }) : undefined;

  if (!win || typeof win.showDirectoryPicker !== 'function') {
    return {
      ok: false,
      blocked: true,
      reason:
        'Direct folder picking is unavailable in this browser. Saving will automatically bundle the exact same versioned folder hierarchy into a ZIP file.',
    };
  }

  try {
    const handle = await win.showDirectoryPicker({
      id: 'hikayah-drive-base',
      mode: 'readwrite',
    });
    return {
      ok: true,
      handle,
      folderName: handle.name || 'Drive',
    };
  } catch (err) {
    const errorName = err instanceof Error ? err.name : '';
    if (errorName === 'AbortError') {
      return { ok: false, cancelled: true };
    }
    if (errorName === 'SecurityError' || errorName === 'NotAllowedError') {
      return {
        ok: false,
        blocked: true,
        reason:
          'Direct local folder access is blocked by embedded iframe permissions. Saving will automatically bundle the exact same <Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/ folder hierarchy into a ZIP file.',
      };
    }
    return {
      ok: false,
      blocked: true,
      reason:
        err instanceof Error
          ? `${err.message} — automatic versioned ZIP fallback will be used.`
          : 'Unable to open folder picker — automatic versioned ZIP fallback will be used.',
    };
  }
}

/**
 * Builds the clean `story_master.json` snapshot stored in `<Story_Name>/story_master.json`,
 * stripping non-serializable `video_blob` objects and ephemeral `blob:` URLs while preserving
 * `raw_story_text`, `story_context`, `story_bible`, and all scenes so it can be re-imported cleanly.
 */
export function buildStoryMasterJson(
  storyboard: ParableStoryboard,
  storyContext: StoryContext,
  versionFolderName: string
): string {
  const cleanScenes = [...storyboard.scenes]
    .sort((a, b) => a.scene_number - b.scene_number)
    .map((scene) => {
      const { video_blob: _dropBlob, video_url, ...rest } = scene;
      return {
        ...rest,
        ...(video_url && !video_url.startsWith('blob:') ? { video_url } : {}),
      };
    });

  const resolvedStoryBible = storyboard.story_bible ||
    storyContext.storyBible || {
      series_art_style: storyContext.styleSuffix,
      characters: [],
      key_locations: [],
    };

  const payload = {
    schema: 'hikayah_story_master_v1',
    saved_at: new Date().toISOString(),
    latest_version_folder: versionFolderName,
    id: storyboard.id,
    title_en: storyboard.title_en,
    title_ar: storyboard.title_ar,
    source_reference: storyboard.source_reference,
    hook_strategy: storyboard.hook_strategy,
    visual_style_lock: storyContext.styleSuffix,
    raw_story_text: storyContext.rawStoryText,
    story_context: {
      rawStoryText: storyContext.rawStoryText,
      styleSuffix: storyContext.styleSuffix,
      storyBible: resolvedStoryBible,
    },
    story_bible: resolvedStoryBible,
    youtube_seo: {
      title_en: storyboard.title_en,
      title_ar: storyboard.title_ar,
      source_reference: storyboard.source_reference,
      description_en:
        storyboard.youtube_seo_meta?.description_en || storyboard.moral_reflection_en,
      description_ar:
        storyboard.youtube_seo_meta?.description_ar || storyboard.moral_reflection_ar,
      titles_en: storyboard.youtube_titles_en,
      titles_ar: storyboard.youtube_titles_ar,
      tags: storyboard.youtube_seo_meta?.tags || [],
      hashtags: storyboard.youtube_seo_meta?.hashtags || [],
      thumbnail_prompt: storyboard.youtube_seo_meta?.thumbnail_prompt || '',
    },
    moral_reflection_en: storyboard.moral_reflection_en,
    moral_reflection_ar: storyboard.moral_reflection_ar,
    youtube_titles_en: storyboard.youtube_titles_en,
    youtube_titles_ar: storyboard.youtube_titles_ar,
    ...(storyboard.youtube_seo_meta ? { youtube_seo_meta: storyboard.youtube_seo_meta } : {}),
    shorts_scene_range: storyboard.shorts_scene_range,
    scenes: cleanScenes,
  };

  return JSON.stringify(payload, null, 2);
}

export interface VersionedEpisodeFiles {
  storyFolderName: string;
  storyMasterJson: string;
  timelineXml: string;
  youtubeSeo: string;
  masterVoArBlob: Blob;
  videoFiles: Array<{ filename: string; blob: Blob }>;
  voiceoverFiles: Array<{ filename: string; blob: Blob }>;
  storyBibleJson?: string;
  storyBibleAnchors?: Array<{ filename: string; pngBlob: Blob }>;
}

async function ensureDirectoryWritePermission(
  handle: WritableDirectoryHandle
): Promise<boolean> {
  try {
    if (typeof handle.queryPermission === 'function') {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
    }
    if (typeof handle.requestPermission === 'function') {
      const state = await handle.requestPermission({ mode: 'readwrite' });
      return state === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

async function writeFileToDirectory(
  dirHandle: WritableDirectoryHandle,
  filename: string,
  content: Blob | string
): Promise<void> {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(content);
  } finally {
    await writable.close();
  }
}

/**
 * Writes the complete versioned folder structure directly to the selected local Drive directory:
 * - `<Story_Name>/story_master.json`
 * - `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/01_Video_H264/scene_XX.mp4`
 * - `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/02_Voiceover_AR/scene_XX_ar.wav`
 * - `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/02_Voiceover_AR/master_vo_ar.wav`
 * - `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/timeline.xml`
 * - `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/youtube_seo.txt`
 */
export async function writeVersionedEpisodeToDirectory(params: {
  baseDirHandle: WritableDirectoryHandle;
  files: VersionedEpisodeFiles;
  now?: Date;
  onStatus?: (detail: string) => void;
}): Promise<{
  versionNumber: number;
  versionFolderName: string;
  savedPathDisplay: string;
}> {
  const { baseDirHandle, files, now = new Date(), onStatus } = params;

  const granted = await ensureDirectoryWritePermission(baseDirHandle);
  if (!granted) {
    throw new Error('Read/write permission was not granted for the selected Drive folder.');
  }

  const storyDir = await baseDirHandle.getDirectoryHandle(files.storyFolderName, {
    create: true,
  });
  const versionNumber = await detectNextVersionNumber(storyDir);
  const versionFolderName = formatVersionFolderName(versionNumber, now);

  // Rewrite story_master.json at root <Story_Name>/story_master.json with exact version folder name
  onStatus?.(`Writing ${files.storyFolderName}/story_master.json...`);
  const updatedMasterJson = files.storyMasterJson.replace(
    /"latest_version_folder":\s*"[^"]*"/,
    `"latest_version_folder": "${versionFolderName}"`
  );
  await writeFileToDirectory(storyDir, 'story_master.json', updatedMasterJson);

  const versionDir = await storyDir.getDirectoryHandle(versionFolderName, { create: true });
  const videoDir = await versionDir.getDirectoryHandle('01_Video_H264', { create: true });
  const voiceoverDir = await versionDir.getDirectoryHandle('02_Voiceover_AR', { create: true });

  onStatus?.(`Writing ${versionFolderName}/01_Video_H264/ (${files.videoFiles.length} clips)...`);
  for (const vf of files.videoFiles) {
    await writeFileToDirectory(videoDir, vf.filename, vf.blob);
  }

  onStatus?.(`Writing ${versionFolderName}/02_Voiceover_AR/ (${files.voiceoverFiles.length} WAVs)...`);
  for (const af of files.voiceoverFiles) {
    await writeFileToDirectory(voiceoverDir, af.filename, af.blob);
  }
  await writeFileToDirectory(voiceoverDir, 'master_vo_ar.wav', files.masterVoArBlob);

  onStatus?.(`Writing ${versionFolderName}/timeline.xml & youtube_seo.txt...`);
  await writeFileToDirectory(versionDir, 'timeline.xml', files.timelineXml);
  await writeFileToDirectory(versionDir, 'youtube_seo.txt', files.youtubeSeo);

  if (files.storyBibleJson) {
    const bibleDir = await versionDir.getDirectoryHandle('story_bible', { create: true });
    await writeFileToDirectory(bibleDir, 'story_bible.json', files.storyBibleJson);
    for (const anchor of files.storyBibleAnchors || []) {
      await writeFileToDirectory(bibleDir, anchor.filename, anchor.pngBlob);
    }
  }

  recordLocalVersionNumber(files.storyFolderName, versionNumber);

  return {
    versionNumber,
    versionFolderName,
    savedPathDisplay: `${baseDirHandle.name}/${files.storyFolderName}/${versionFolderName}`,
  };
}

/**
 * Bundles the EXACT same `<Story_Name>/story_master.json` and
 * `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/...` hierarchy into a `.zip` archive
 * for seamless fallback when `showDirectoryPicker` is unavailable or blocked.
 */
export async function buildVersionedEpisodeZip(params: {
  files: VersionedEpisodeFiles;
  versionFolderName: string;
}): Promise<{ zipBlob: Blob; zipFilename: string }> {
  const { files, versionFolderName } = params;
  const zip = new JSZip();

  const storyRoot = zip.folder(files.storyFolderName)!;
  const updatedMasterJson = files.storyMasterJson.replace(
    /"latest_version_folder":\s*"[^"]*"/,
    `"latest_version_folder": "${versionFolderName}"`
  );
  storyRoot.file('story_master.json', updatedMasterJson);

  const versionRoot = storyRoot.folder(versionFolderName)!;
  const videoFolder = versionRoot.folder('01_Video_H264')!;
  const voiceoverFolder = versionRoot.folder('02_Voiceover_AR')!;

  for (const vf of files.videoFiles) {
    videoFolder.file(vf.filename, vf.blob);
  }

  for (const af of files.voiceoverFiles) {
    voiceoverFolder.file(af.filename, af.blob);
  }
  voiceoverFolder.file('master_vo_ar.wav', files.masterVoArBlob);

  versionRoot.file('timeline.xml', files.timelineXml);
  versionRoot.file('youtube_seo.txt', files.youtubeSeo);

  if (files.storyBibleJson) {
    const bibleFolder = versionRoot.folder('story_bible')!;
    bibleFolder.file('story_bible.json', files.storyBibleJson);
    for (const anchor of files.storyBibleAnchors || []) {
      bibleFolder.file(anchor.filename, anchor.pngBlob);
    }
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });

  const zipFilename = `${files.storyFolderName}_${versionFolderName}.zip`;
  return { zipBlob, zipFilename };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a valid Final Cut Pro 7 XML v5 (`<!DOCTYPE xmeml>`, `<xmeml version="5">`)
 * timeline (`timeline.xml` at ZIP root) for 1-click DaVinci Resolve `File > Import > Timeline`:
 * - 1920x1080 24fps (`timebase=24`, `ntsc=FALSE`)
 * - Video Track 1 (`V1`) referencing `./01_Video_H264/scene_XX.mp4`
 * - Audio Track 1 (`A1`) referencing `./02_Voiceover_AR/scene_XX_ar.wav`
 * - Scene V1/A1 clip pairs locked to exact frame boundaries matching `scene_XX_ar.wav`
 * - Sequence chapter markers for every narrative act
 */
export function buildFcp7XmlV5(
  storyboard: ParableStoryboard,
  slots: SyncedSceneSlot[]
): string {
  const fps = 24;
  const slotMap = new Map<number, SyncedSceneSlot>();
  for (const slot of slots) {
    slotMap.set(slot.sceneNumber, slot);
  }

  const orderedScenes = [...storyboard.scenes].sort(
    (a, b) => a.scene_number - b.scene_number
  );

  const startSecByScene: Record<number, number> = {};
  for (const slot of slots) {
    startSecByScene[slot.sceneNumber] = slot.startSec;
  }
  const chapterGroups = groupScenesByChapter(orderedScenes, startSecByScene);
  const chapterStartByScene = new Map<number, string>();
  for (const ch of chapterGroups) {
    chapterStartByScene.set(ch.startScene, ch.title);
  }

  let cursorFrames = 0;
  const placements = orderedScenes.map((scene) => {
    const slot = slotMap.get(scene.scene_number);
    const durSec = slot ? slot.slotDurationSec : scene.duration_sec + SLOT_PADDING_SECONDS;
    const durationFrames = Math.max(fps, Math.round(durSec * fps));
    const startFrame = cursorFrames;
    const endFrame = startFrame + durationFrames;
    cursorFrames = endFrame;
    return {
      scene,
      idx: String(scene.scene_number).padStart(2, '0'),
      startFrame,
      endFrame,
      durationFrames,
    };
  });

  const totalFrames = Math.max(fps, cursorFrames);
  const sequenceName = `${storyboard.title_ar || storyboard.title_en} — Hikayah 1080p24 Arabic`;

  const videoClipItems = placements
    .map(({ scene, idx, startFrame, endFrame, durationFrames }) => {
      const videoFilename = `scene_${idx}.mp4`;
      const videoRelPath = `./01_Video_H264/${videoFilename}`;
      const clipName = `Scene ${idx} - ${scene.title_ar || scene.title_en}`;
      return `          <clipitem id="clipitem-v-${idx}">
            <masterclipid>masterclip-v-${idx}</masterclipid>
            <name>${escapeXml(clipName)}</name>
            <enabled>TRUE</enabled>
            <duration>${durationFrames}</duration>
            <rate>
              <timebase>${fps}</timebase>
              <ntsc>FALSE</ntsc>
            </rate>
            <start>${startFrame}</start>
            <end>${endFrame}</end>
            <in>0</in>
            <out>${durationFrames}</out>
            <file id="file-v-${idx}">
              <name>${escapeXml(videoFilename)}</name>
              <pathurl>${escapeXml(videoRelPath)}</pathurl>
              <rate>
                <timebase>${fps}</timebase>
                <ntsc>FALSE</ntsc>
              </rate>
              <duration>${durationFrames}</duration>
              <timecode>
                <rate>
                  <timebase>${fps}</timebase>
                  <ntsc>FALSE</ntsc>
                </rate>
                <string>00:00:00:00</string>
                <frame>0</frame>
                <displayformat>NDF</displayformat>
              </timecode>
              <media>
                <video>
                  <samplecharacteristics>
                    <rate>
                      <timebase>${fps}</timebase>
                      <ntsc>FALSE</ntsc>
                    </rate>
                    <width>1920</width>
                    <height>1080</height>
                    <anamorphic>FALSE</anamorphic>
                    <pixelaspectratio>square</pixelaspectratio>
                    <fielddominance>none</fielddominance>
                  </samplecharacteristics>
                </video>
              </media>
            </file>
            <link>
              <linkclipref>clipitem-v-${idx}</linkclipref>
              <mediatype>video</mediatype>
              <trackindex>1</trackindex>
              <clipindex>${scene.scene_number}</clipindex>
            </link>
            <link>
              <linkclipref>clipitem-a-${idx}</linkclipref>
              <mediatype>audio</mediatype>
              <trackindex>1</trackindex>
              <clipindex>${scene.scene_number}</clipindex>
            </link>
          </clipitem>`;
    })
    .join('\n');

  const audioClipItems = placements
    .map(({ scene, idx, startFrame, endFrame, durationFrames }) => {
      const audioFilename = `scene_${idx}_ar.wav`;
      const audioRelPath = `./02_Voiceover_AR/${audioFilename}`;
      const clipName = `VO AR Scene ${idx} - ${scene.title_ar || scene.title_en}`;
      return `          <clipitem id="clipitem-a-${idx}">
            <masterclipid>masterclip-a-${idx}</masterclipid>
            <name>${escapeXml(clipName)}</name>
            <enabled>TRUE</enabled>
            <duration>${durationFrames}</duration>
            <rate>
              <timebase>${fps}</timebase>
              <ntsc>FALSE</ntsc>
            </rate>
            <start>${startFrame}</start>
            <end>${endFrame}</end>
            <in>0</in>
            <out>${durationFrames}</out>
            <file id="file-a-${idx}">
              <name>${escapeXml(audioFilename)}</name>
              <pathurl>${escapeXml(audioRelPath)}</pathurl>
              <rate>
                <timebase>${fps}</timebase>
                <ntsc>FALSE</ntsc>
              </rate>
              <duration>${durationFrames}</duration>
              <media>
                <audio>
                  <samplecharacteristics>
                    <depth>16</depth>
                    <samplerate>24000</samplerate>
                  </samplecharacteristics>
                  <channelcount>1</channelcount>
                </audio>
              </media>
            </file>
            <sourcetrack>
              <mediatype>audio</mediatype>
              <trackindex>1</trackindex>
            </sourcetrack>
            <link>
              <linkclipref>clipitem-v-${idx}</linkclipref>
              <mediatype>video</mediatype>
              <trackindex>1</trackindex>
              <clipindex>${scene.scene_number}</clipindex>
            </link>
            <link>
              <linkclipref>clipitem-a-${idx}</linkclipref>
              <mediatype>audio</mediatype>
              <trackindex>1</trackindex>
              <clipindex>${scene.scene_number}</clipindex>
            </link>
          </clipitem>`;
    })
    .join('\n');

  const chapterMarkersXml = placements
    .filter(({ scene }) => chapterStartByScene.has(scene.scene_number))
    .map(({ scene, startFrame }) => {
      const title = chapterStartByScene.get(scene.scene_number)!;
      return `      <marker>
        <name>${escapeXml(title)}</name>
        <comment>Scene ${String(scene.scene_number).padStart(2, '0')}</comment>
        <in>${startFrame}</in>
        <out>-1</out>
      </marker>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="5">
  <sequence id="hikayah-arabic-master">
    <name>${escapeXml(sequenceName)}</name>
    <duration>${totalFrames}</duration>
    <rate>
      <timebase>${fps}</timebase>
      <ntsc>FALSE</ntsc>
    </rate>
    <timecode>
      <rate>
        <timebase>${fps}</timebase>
        <ntsc>FALSE</ntsc>
      </rate>
      <string>00:00:00:00</string>
      <frame>0</frame>
      <displayformat>NDF</displayformat>
    </timecode>
    <media>
      <video>
        <format>
          <samplecharacteristics>
            <rate>
              <timebase>${fps}</timebase>
              <ntsc>FALSE</ntsc>
            </rate>
            <width>1920</width>
            <height>1080</height>
            <anamorphic>FALSE</anamorphic>
            <pixelaspectratio>square</pixelaspectratio>
            <fielddominance>none</fielddominance>
            <colordepth>24</colordepth>
          </samplecharacteristics>
        </format>
        <track>
${videoClipItems}
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
        </track>
      </video>
      <audio>
        <numOutputChannels>2</numOutputChannels>
        <format>
          <samplecharacteristics>
            <depth>16</depth>
            <samplerate>48000</samplerate>
          </samplecharacteristics>
        </format>
        <track>
${audioClipItems}
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
          <outputchannelindex>1</outputchannelindex>
        </track>
      </audio>
    </media>
${chapterMarkersXml}
  </sequence>
</xmeml>
`;
}

/**
 * Compiles youtube_seo.txt with timestamped YouTube Chapters grouped by scene chapter_title
 * (always beginning at 00:00), followed by a full scene-by-scene production cue sheet.
 */
export function buildYoutubeSeoTxt(
  storyboard: ParableStoryboard,
  slots: SyncedSceneSlot[]
): string {
  const slotMap = new Map<number, SyncedSceneSlot>();
  const startSecByScene: Record<number, number> = {};
  for (const s of slots) {
    slotMap.set(s.sceneNumber, s);
    startSecByScene[s.sceneNumber] = s.startSec;
  }

  const orderedScenes = [...storyboard.scenes].sort(
    (a, b) => a.scene_number - b.scene_number
  );

  const totalSec =
    slots.length > 0
      ? slots[slots.length - 1].slotEndSec
      : orderedScenes.reduce((acc, s) => acc + s.duration_sec, 0);

  const chapterGroups = groupScenesByChapter(orderedScenes, startSecByScene);
  const youtubeChapters = chapterGroups
    .map((ch) => `${ch.startTimecode} ${ch.title}`)
    .join('\n');

  let fallbackCursor = 0;
  const sceneCueSheet = orderedScenes
    .map((scene) => {
      const slot = slotMap.get(scene.scene_number);
      const startSec = slot ? slot.startSec : fallbackCursor;
      fallbackCursor += slot ? slot.slotDurationSec : scene.duration_sec;
      const tc = formatTimecode(startSec);
      return `${tc}  Scene ${String(scene.scene_number).padStart(2, '0')} [${scene.chapter_title}] — ${scene.title_ar} / ${scene.title_en}`;
    })
    .join('\n');

  const { start_scene, end_scene, rationale, loop_bridge_en, loop_bridge_ar } =
    storyboard.shorts_scene_range;

  return [
    `============================================================`,
    `HIKAYAH STUDIO — ARABIC MASTER & DAVINCI RESOLVE PACKAGE`,
    `============================================================`,
    ``,
    `EPISODE TITLE (AR): ${storyboard.title_ar}`,
    `EPISODE TITLE (EN): ${storyboard.title_en}`,
    `SOURCE REFERENCE:   ${storyboard.source_reference}`,
    `ARABIC RUNTIME:     ${formatTimecode(totalSec)} (${totalSec.toFixed(2)}s · ${orderedScenes.length} scenes · ${chapterGroups.length} chapters)`,
    `DAVINCI IMPORT:     Extract ZIP -> File > Import > Timeline -> select timeline.xml`,
    ``,
    `------------------------------------------------------------`,
    `HIGH-RETENTION TITLE OPTIONS (ARABIC)`,
    `------------------------------------------------------------`,
    ...storyboard.youtube_titles_ar.map((t, i) => `${i + 1}. ${t}`),
    ``,
    `------------------------------------------------------------`,
    `HIGH-RETENTION TITLE OPTIONS (ENGLISH REFERENCE)`,
    `------------------------------------------------------------`,
    ...storyboard.youtube_titles_en.map((t, i) => `${i + 1}. ${t}`),
    ``,
    `------------------------------------------------------------`,
    `YOUTUBE DESCRIPTION & TIMESTAMPED CHAPTERS`,
    `------------------------------------------------------------`,
    `${storyboard.title_ar}`,
    `${storyboard.youtube_seo_meta?.description_ar || storyboard.moral_reflection_ar}`,
    ``,
    `${storyboard.title_en} (${storyboard.source_reference})`,
    `${storyboard.youtube_seo_meta?.description_en || storyboard.moral_reflection_en}`,
    ``,
    `CHAPTERS:`,
    youtubeChapters,
    ...(storyboard.youtube_seo_meta?.thumbnail_prompt
      ? [
          ``,
          `------------------------------------------------------------`,
          `THUMBNAIL CONCEPT / PROMPT`,
          `------------------------------------------------------------`,
          storyboard.youtube_seo_meta.thumbnail_prompt,
        ]
      : []),
    ``,
    `------------------------------------------------------------`,
    `YOUTUBE SHORTS CUT (SCENES ${start_scene}–${end_scene})`,
    `------------------------------------------------------------`,
    `Rationale: ${rationale}`,
    `Loop Bridge (AR): ${loop_bridge_ar}`,
    `Loop Bridge (EN): ${loop_bridge_en}`,
    ``,
    `------------------------------------------------------------`,
    `SCENE-BY-SCENE PRODUCTION CUE SHEET (${orderedScenes.length} SCENES)`,
    `------------------------------------------------------------`,
    sceneCueSheet,
    ``,
    `------------------------------------------------------------`,
    `RECOMMENDED TAGS & HASHTAGS`,
    `------------------------------------------------------------`,
    `Tags: ${
      storyboard.youtube_seo_meta?.tags?.length
        ? storyboard.youtube_seo_meta.tags.join(', ')
        : `قصص القرآن, قصص إسلامية, أمثال القرآن, حكاية, ${storyboard.source_reference}`
    }`,
    `Hashtags: ${
      storyboard.youtube_seo_meta?.hashtags?.length
        ? storyboard.youtube_seo_meta.hashtags.join(' ')
        : `#قصص_القرآن #قصص_إسلامية #تأملات #حكاية`
    }`,
    ``,
  ].join('\n');
}

export function triggerBlobDownload(blobUrl: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Crash-Proof Versioned DaVinci Resolve Arabic-Only Episode Exporter:
 * 1. Auto-generates any missing vocalized Fusha Arabic (`Orus`, `gemini-3.8-flash-tts`) WAV tracks.
 * 2. Pads each `scene_XX_ar.wav` (+0.6s breath) and stitches `master_vo_ar.wav`.
 * 3. Conforms every scene visual into standard 1920x1080 24fps 8-bit H.264 (`libx264`, `yuv420p`)
 *    via `@ffmpeg/ffmpeg`, smoothly retiming down to `0.75x` (up to 8.0s for a 6s clip) and
 *    applying a subtle `1.03x` slow zoom drift on the final frame if any fraction remains —
 *    NEVER looping or reverse-replaying character actions.
 * 4. Writes versioned project hierarchy directly to the user's selected local Drive folder
 *    (`<Base>/<Story_Name>/story_master.json` + `<Base>/<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/...`)
 *    OR automatically falls back to bundling the exact same `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/`
 *    hierarchy into a downloadable `.zip` if `showDirectoryPicker` is unavailable, not picked,
 *    or blocked by iframe permissions.
 */
export async function renderFullEpisodeAndBuildZip(params: {
  storyboard: ParableStoryboard;
  storyContext?: StoryContext;
  baseDirHandle?: WritableDirectoryHandle | null;
  arVoice: VoiceName;
  deliveryAr: string;
  existingCache: Record<string, CachedAudioClip>;
  onClipRendered: (key: string, clip: CachedAudioClip) => void;
  onAnchorGenerated?: (item: AnchorSubjectItem, result: GeneratedImageResult) => void;
  onSceneImageGenerated?: (sceneNumber: number, result: GeneratedImageResult) => void;
  onProgress: (update: ExportProgressUpdate) => void;
  shouldCancel: () => boolean;
  now?: Date;
}): Promise<ArabicMasterBundle | null> {
  const {
    storyboard,
    storyContext,
    baseDirHandle,
    arVoice = DEFAULT_VOICE_AR,
    deliveryAr,
    existingCache,
    onClipRendered,
    onAnchorGenerated,
    onSceneImageGenerated,
    onProgress,
    shouldCancel,
    now = new Date(),
  } = params;

  const resolvedContext = storyContext || buildStoryContextFromStoryboard(storyboard);
  const storyFolderName = sanitizeFolderName(storyboard.title_en || storyboard.title_ar);

  const orderedScenes = [...storyboard.scenes].sort(
    (a, b) => a.scene_number - b.scene_number
  );
  const totalScenes = orderedScenes.length;
  const anchorCount =
    (storyboard.story_bible?.characters?.length ?? 0) +
    (storyboard.story_bible?.key_locations?.length ?? 0);

  // Total steps = AR audio (N) + stitching (1) + anchors (A) + media prep (N) + FFmpeg conform (N) + write/zip (1)
  const totalSteps = totalScenes * 3 + anchorCount + 2;
  let completedSteps = 0;

  // Phase 1: Auto-generate any missing vocalized Fusha Arabic (Orus) WAV tracks
  const arClips = await ensureAllScenesArabicAudio({
    scenes: orderedScenes,
    arVoice,
    deliveryAr,
    existingCache,
    onClipRendered,
    shouldCancel,
    onProgress: (audioUpdate) => {
      if (!audioUpdate.retrying) {
        completedSteps = Math.max(completedSteps, audioUpdate.sceneIndex - 1);
      }
      onProgress({
        phase: 'audio',
        completedSteps,
        totalSteps,
        sceneNumber: audioUpdate.sceneIndex,
        totalScenes: audioUpdate.totalScenes,
        language: 'ar',
        retrying: audioUpdate.retrying,
        detail: audioUpdate.message,
      });
    },
  });

  if (!arClips || shouldCancel()) return null;
  completedSteps = totalScenes;

  // Phase 2: Measure dur_ar, pad per-scene Arabic WAVs (+0.6s), and stitch master_vo_ar.wav
  onProgress({
    phase: 'stitching',
    completedSteps,
    totalSteps,
    sceneNumber: totalScenes,
    totalScenes,
    detail: `Padding per-scene Arabic WAVs (+${SLOT_PADDING_SECONDS}s) and stitching master_vo_ar.wav...`,
  });

  const { arBlob, totalDurationSec, slots, sceneFiles } = stitchArabicTracks(
    arClips,
    SLOT_PADDING_SECONDS
  );
  completedSteps += 1;

  // Phase 3a: Prepare Story Bible anchor PNGs (optional reference folder)
  const preparedAnchors = storyboard.story_bible
    ? await batchPrepareStoryBibleAnchors({
        storyBible: storyboard.story_bible,
        onAnchorGenerated,
        shouldCancel,
        onProgress: (update) => {
          if (update.status === 'completed') {
            completedSteps += 1;
          }
          onProgress({
            phase: 'packaging',
            completedSteps,
            totalSteps,
            sceneNumber: update.index + 1,
            totalScenes: update.total,
            retrying: update.status === 'retrying',
            detail:
              update.status === 'retrying'
                ? update.message
                : `Preparing Story Bible Anchor ${update.index + 1}/${update.total} · ${update.item.data.name}...`,
          });
        },
      })
    : [];

  if (preparedAnchors === null || shouldCancel()) return null;

  // Phase 3b: Gather raw scene media (animated clip or Gemini illustration PNG)
  const preparedMedia = await batchPrepareSceneMedia({
    scenes: orderedScenes,
    storyBible: storyboard.story_bible,
    onSceneImageGenerated,
    shouldCancel,
    onProgress: (update) => {
      if (update.status === 'completed') {
        completedSteps += 1;
      }
      const hasClip = Boolean(update.item.video_blob || update.item.video_url);
      onProgress({
        phase: 'packaging',
        completedSteps,
        totalSteps,
        sceneNumber: update.index + 1,
        totalScenes: update.total,
        retrying: update.status === 'retrying',
        detail:
          update.status === 'retrying'
            ? update.message
            : hasClip
              ? `Loading Scene ${update.index + 1}/${update.total} source video...`
              : update.item.artwork_url
                ? `Loading Scene ${update.index + 1}/${update.total} illustration...`
                : `Generating Scene ${update.index + 1}/${update.total} Gemini illustration...`,
      });
    },
  });

  if (!preparedMedia || shouldCancel()) return null;

  // Phase 4: Conform every scene video to exact scene_XX_ar.wav duration in 8-bit H.264 (yuv420p)
  const videoFiles: Array<{ filename: string; blob: Blob }> = [];
  const voiceoverFiles: Array<{ filename: string; blob: Blob }> = [];

  const sceneAudioMap = new Map<number, MatchedSceneAudioFiles>();
  for (const sf of sceneFiles) {
    sceneAudioMap.set(sf.sceneNumber, sf);
  }
  const slotMap = new Map<number, SyncedSceneSlot>();
  for (const slot of slots) {
    slotMap.set(slot.sceneNumber, slot);
  }
  const sceneByNumber = new Map<number, StoryboardScene>();
  for (const scene of orderedScenes) {
    sceneByNumber.set(scene.scene_number, scene);
  }

  for (let i = 0; i < preparedMedia.length; i++) {
    if (shouldCancel()) return null;

    const media = preparedMedia[i];
    const idx = String(media.sceneNumber).padStart(2, '0');
    const scene = sceneByNumber.get(media.sceneNumber);
    const audioFile = sceneAudioMap.get(media.sceneNumber);
    const slot = slotMap.get(media.sceneNumber);

    const exactTargetSec =
      audioFile?.slotDurationSec ??
      slot?.slotDurationSec ??
      (scene?.duration_sec || 6) + SLOT_PADDING_SECONDS;

    // Conform video (or still PNG) to exact Arabic WAV duration in 8-bit H.264 yuv420p
    const conformed = await conformSceneToH264MatchDuration({
      sceneNumber: media.sceneNumber,
      targetDurationSec: exactTargetSec,
      videoBlob: media.hasVideo ? media.videoBlob : undefined,
      videoMimeType: scene?.video_mime_type || media.videoBlob?.type,
      sourceDurationHintSec: scene?.video_duration_sec,
      stillImageBlob: !media.hasVideo ? media.pngBlob : undefined,
      onStatus: (msg) => {
        onProgress({
          phase: 'conforming',
          completedSteps,
          totalSteps,
          sceneNumber: i + 1,
          totalScenes,
          detail: msg,
        });
      },
    });

    videoFiles.push({ filename: `scene_${idx}.mp4`, blob: conformed.mp4Blob });

    if (audioFile) {
      voiceoverFiles.push({
        filename: audioFile.arFilename,
        blob: audioFile.arPaddedWavBlob,
      });
    }

    completedSteps += 1;
    onProgress({
      phase: 'conforming',
      completedSteps,
      totalSteps,
      sceneNumber: i + 1,
      totalScenes,
      detail: `Conformed Scene ${i + 1}/${totalScenes} · 8-bit H.264 (${exactTargetSec.toFixed(2)}s)`,
    });
  }

  // Build FCP7 XML v5 (`timeline.xml`), YouTube SEO sheet, and `story_master.json` (NO .srt files)
  const timelineXml = buildFcp7XmlV5(storyboard, slots);
  const youtubeSeo = buildYoutubeSeoTxt(storyboard, slots);
  const provisionalVersionName = formatVersionFolderName(
    getNextLocalVersionNumber(storyFolderName),
    now
  );
  const storyMasterJson = buildStoryMasterJson(
    storyboard,
    resolvedContext,
    provisionalVersionName
  );

  const versionedFiles: VersionedEpisodeFiles = {
    storyFolderName,
    storyMasterJson,
    timelineXml,
    youtubeSeo,
    masterVoArBlob: arBlob,
    videoFiles,
    voiceoverFiles,
    storyBibleJson: storyboard.story_bible
      ? JSON.stringify(storyboard.story_bible, null, 2)
      : undefined,
    storyBibleAnchors: preparedAnchors.map((a) => ({
      filename: a.filename,
      pngBlob: a.pngBlob,
    })),
  };

  const arBlobUrl = URL.createObjectURL(arBlob);

  // Phase 5: Write directly to local Drive folder when handle is available; otherwise ZIP fallback
  let fallbackNotice: string | undefined;
  if (baseDirHandle) {
    try {
      onProgress({
        phase: 'writing',
        completedSteps,
        totalSteps,
        sceneNumber: totalScenes,
        totalScenes,
        detail: `Inspecting ${baseDirHandle.name}/${storyFolderName}/ for next version...`,
      });

      const written = await writeVersionedEpisodeToDirectory({
        baseDirHandle,
        files: versionedFiles,
        now,
        onStatus: (detail) => {
          onProgress({
            phase: 'writing',
            completedSteps,
            totalSteps,
            sceneNumber: totalScenes,
            totalScenes,
            detail,
          });
        },
      });

      completedSteps = totalSteps;
      const finalMasterJson = storyMasterJson.replace(
        /"latest_version_folder":\s*"[^"]*"/,
        `"latest_version_folder": "${written.versionFolderName}"`
      );

      return {
        arBlob,
        arBlobUrl,
        totalDurationSec,
        slots,
        sceneFiles,
        timelineXml,
        youtubeSeo,
        storyMasterJson: finalMasterJson,
        exportMode: 'directory',
        storyFolderName,
        versionFolderName: written.versionFolderName,
        savedPathDisplay: written.savedPathDisplay,
        zipFilename: `${storyFolderName}_${written.versionFolderName}.zip`,
        arVoice,
      };
    } catch (fsErr) {
      const msg =
        fsErr instanceof Error ? fsErr.message : 'Unable to write directly to local folder.';
      fallbackNotice = `Direct Drive write failed (${msg}) — automatically bundled the exact same versioned hierarchy into a downloadable ZIP.`;
    }
  }

  // Fallback or default ZIP mode: bundle exact `<Story_Name>/story_master.json` + `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/...`
  const versionNumber = getNextLocalVersionNumber(storyFolderName);
  const versionFolderName = formatVersionFolderName(versionNumber, now);

  onProgress({
    phase: 'packaging',
    completedSteps,
    totalSteps,
    sceneNumber: totalScenes,
    totalScenes,
    detail: `Compressing ${storyFolderName}/${versionFolderName}/ ZIP archive...`,
  });

  const { zipBlob, zipFilename } = await buildVersionedEpisodeZip({
    files: versionedFiles,
    versionFolderName,
  });
  recordLocalVersionNumber(storyFolderName, versionNumber);

  const zipBlobUrl = URL.createObjectURL(zipBlob);
  const finalMasterJson = storyMasterJson.replace(
    /"latest_version_folder":\s*"[^"]*"/,
    `"latest_version_folder": "${versionFolderName}"`
  );

  return {
    arBlob,
    arBlobUrl,
    totalDurationSec,
    slots,
    sceneFiles,
    timelineXml,
    youtubeSeo,
    storyMasterJson: finalMasterJson,
    exportMode: fallbackNotice ? 'zip_fallback' : 'zip',
    storyFolderName,
    versionFolderName,
    savedPathDisplay: `${storyFolderName}/${versionFolderName}`,
    fallbackNotice,
    zipBlob,
    zipBlobUrl,
    zipFilename,
    arVoice,
  };
}

// Primary ergonomic alias for the versioned Drive / ZIP export workflow
export const saveEpisodeVersion = renderFullEpisodeAndBuildZip;

/**
 * DaVinci Resolve Clips Bundler (for currently animated scenes subset):
 * Generates missing Arabic WAVs, conforms every animated clip via FFmpeg to 8-bit H.264
 * matching `scene_XX_ar.wav` duration via smooth `0.75x` retime + subtle `1.03x` final-frame
 * hold-drift (never looping or reversing), and saves the exact
 * `<Story_Name>/story_master.json` + `<Story_Name>/v{N}_{YYYY-MM-DD}_{HH-mm}/` hierarchy
 * either directly to `baseDirHandle` or as a downloadable `.zip`.
 */
export async function downloadAnimatedMp4Bundle(params: {
  storyboard: ParableStoryboard;
  storyContext?: StoryContext;
  baseDirHandle?: WritableDirectoryHandle | null;
  arVoice?: VoiceName;
  deliveryAr?: string;
  existingCache: Record<string, CachedAudioClip>;
  onClipRendered?: (key: string, clip: CachedAudioClip) => void;
  onProgress?: (update: ExportProgressUpdate) => void;
  shouldCancel?: () => boolean;
}): Promise<{
  count: number;
  slots: SyncedSceneSlot[];
  exportMode: 'directory' | 'zip' | 'zip_fallback';
  savedPathDisplay: string;
  fallbackNotice?: string;
} | null> {
  const {
    storyboard,
    storyContext,
    baseDirHandle,
    arVoice = DEFAULT_VOICE_AR,
    deliveryAr = DEFAULT_DELIVERY_AR,
    existingCache,
    onClipRendered,
    onProgress,
    shouldCancel,
  } = params;

  const animatedScenes = [...storyboard.scenes]
    .filter((s) => Boolean(s.video_blob || s.video_url))
    .sort((a, b) => a.scene_number - b.scene_number);

  if (animatedScenes.length === 0) {
    return {
      count: 0,
      slots: [],
      exportMode: 'zip',
      savedPathDisplay: '',
    };
  }

  const resolvedContext = storyContext || buildStoryContextFromStoryboard(storyboard);
  const storyFolderName = sanitizeFolderName(storyboard.title_en || storyboard.title_ar);
  const totalScenes = animatedScenes.length;
  const totalSteps = totalScenes * 2 + 2;
  let completedSteps = 0;

  // Phase 1: Auto-generate any missing Arabic (Orus) WAV audio for animated scenes
  const arClips = await ensureAllScenesArabicAudio({
    scenes: animatedScenes,
    arVoice,
    deliveryAr,
    existingCache,
    onClipRendered,
    shouldCancel,
    onProgress: (audioUpdate) => {
      if (!audioUpdate.retrying) {
        completedSteps = Math.max(completedSteps, audioUpdate.sceneIndex - 1);
      }
      onProgress?.({
        phase: 'audio',
        completedSteps,
        totalSteps,
        sceneNumber: audioUpdate.sceneIndex,
        totalScenes: audioUpdate.totalScenes,
        language: 'ar',
        retrying: audioUpdate.retrying,
        detail: audioUpdate.message,
      });
    },
  });

  if (!arClips || shouldCancel?.()) return null;
  completedSteps = totalScenes;

  // Phase 2: Pad per-scene Arabic WAVs (+0.6s) and stitch master_vo_ar.wav
  onProgress?.({
    phase: 'stitching',
    completedSteps,
    totalSteps,
    sceneNumber: totalScenes,
    totalScenes,
    detail: `Padding per-scene Arabic WAVs (+${SLOT_PADDING_SECONDS}s) and stitching master_vo_ar.wav...`,
  });

  const { arBlob, slots, sceneFiles } = stitchArabicTracks(
    arClips,
    SLOT_PADDING_SECONDS
  );
  completedSteps += 1;

  const videoFiles: Array<{ filename: string; blob: Blob }> = [];
  const voiceoverFiles: Array<{ filename: string; blob: Blob }> = [];

  const sceneAudioMap = new Map<number, MatchedSceneAudioFiles>();
  for (const sf of sceneFiles) {
    sceneAudioMap.set(sf.sceneNumber, sf);
  }
  const slotMap = new Map<number, SyncedSceneSlot>();
  for (const slot of slots) {
    slotMap.set(slot.sceneNumber, slot);
  }

  for (let i = 0; i < animatedScenes.length; i++) {
    if (shouldCancel?.()) return null;
    const scene = animatedScenes[i];
    const idx = String(scene.scene_number).padStart(2, '0');
    const audioFile = sceneAudioMap.get(scene.scene_number);
    const slot = slotMap.get(scene.scene_number);

    const exactTargetSec =
      audioFile?.slotDurationSec ??
      slot?.slotDurationSec ??
      scene.duration_sec + SLOT_PADDING_SECONDS;

    const rawBlob = scene.video_blob || (await fetchMediaUrlAsBlob(scene.video_url!));

    const conformed = await conformSceneToH264MatchDuration({
      sceneNumber: scene.scene_number,
      targetDurationSec: exactTargetSec,
      videoBlob: rawBlob,
      videoMimeType: scene.video_mime_type || rawBlob.type,
      sourceDurationHintSec: scene.video_duration_sec,
      onStatus: (msg) => {
        onProgress?.({
          phase: 'conforming',
          completedSteps,
          totalSteps,
          sceneNumber: i + 1,
          totalScenes,
          detail: msg,
        });
      },
    });

    videoFiles.push({ filename: `scene_${idx}.mp4`, blob: conformed.mp4Blob });

    if (audioFile) {
      voiceoverFiles.push({
        filename: audioFile.arFilename,
        blob: audioFile.arPaddedWavBlob,
      });
    }

    completedSteps += 1;
  }

  const subsetStoryboard: ParableStoryboard = {
    ...storyboard,
    scenes: animatedScenes,
  };
  const timelineXml = buildFcp7XmlV5(subsetStoryboard, slots);
  const youtubeSeo = buildYoutubeSeoTxt(subsetStoryboard, slots);
  const now = new Date();
  const provisionalVersionName = formatVersionFolderName(
    getNextLocalVersionNumber(storyFolderName),
    now
  );
  const storyMasterJson = buildStoryMasterJson(
    storyboard,
    resolvedContext,
    provisionalVersionName
  );

  const versionedFiles: VersionedEpisodeFiles = {
    storyFolderName,
    storyMasterJson,
    timelineXml,
    youtubeSeo,
    masterVoArBlob: arBlob,
    videoFiles,
    voiceoverFiles,
  };

  let fallbackNotice: string | undefined;
  if (baseDirHandle) {
    try {
      const written = await writeVersionedEpisodeToDirectory({
        baseDirHandle,
        files: versionedFiles,
        now,
        onStatus: (detail) => {
          onProgress?.({
            phase: 'writing',
            completedSteps,
            totalSteps,
            sceneNumber: totalScenes,
            totalScenes,
            detail,
          });
        },
      });
      return {
        count: animatedScenes.length,
        slots,
        exportMode: 'directory',
        savedPathDisplay: written.savedPathDisplay,
      };
    } catch (fsErr) {
      const msg =
        fsErr instanceof Error ? fsErr.message : 'Unable to write directly to local folder.';
      fallbackNotice = `Direct Drive write failed (${msg}) — bundled into versioned ZIP instead.`;
    }
  }

  const versionNumber = getNextLocalVersionNumber(storyFolderName);
  const versionFolderName = formatVersionFolderName(versionNumber, now);

  onProgress?.({
    phase: 'packaging',
    completedSteps: totalSteps,
    totalSteps,
    sceneNumber: totalScenes,
    totalScenes,
    detail: `Compressing ${storyFolderName}/${versionFolderName}/ ZIP archive...`,
  });

  const { zipBlob, zipFilename } = await buildVersionedEpisodeZip({
    files: versionedFiles,
    versionFolderName,
  });
  recordLocalVersionNumber(storyFolderName, versionNumber);

  const url = URL.createObjectURL(zipBlob);
  triggerBlobDownload(url, zipFilename);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);

  return {
    count: animatedScenes.length,
    slots,
    exportMode: fallbackNotice ? 'zip_fallback' : 'zip',
    savedPathDisplay: `${storyFolderName}/${versionFolderName}`,
    fallbackNotice,
  };
}
