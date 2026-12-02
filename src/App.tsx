import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Check,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  X,
} from 'lucide-react';
import {
  DEFAULT_DELIVERY_AR,
  DEFAULT_VOICE_AR,
  SLOT_PADDING_SECONDS,
  synthesizeNarrationClip,
  type CachedAudioClip,
  type SyncedSceneSlot,
} from '../services/audioService';
import {
  downloadAnimatedMp4Bundle,
  pickBaseDriveFolder,
  saveEpisodeVersion,
  triggerBlobDownload,
  type ArabicMasterBundle,
  type ExportProgressUpdate,
  type WritableDirectoryHandle,
} from '../services/exportService';
import {
  animateSceneClip,
  batchAnimateScenes,
  batchGenerateAllSceneImages,
  batchGenerateStoryBibleAnchors,
  generateSceneIllustration,
  generateStoryBibleAnchorImage,
  getVideoExtensionFromMime,
  type AnchorSubjectItem,
  type GeneratedImageResult,
  type GeneratedVideoResult,
} from '../services/mediaService';
import { AIStudioSetupView } from './components/AIStudioSetupView';
import { ApiSettingsModal } from './components/ApiSettingsModal';
import { AudioEngineBar } from './components/AudioEngineBar';
import { HeroSection } from './components/HeroSection';
import { ImportJsonModal } from './components/ImportJsonModal';
import { ParableComposerModal } from './components/ParableComposerModal';
import { RawStoryInputSection } from './components/RawStoryInputSection';
import { StoryFilePanel } from './components/StoryFilePanel';
import { AnimaticPlayer } from './components/AnimaticPlayer';
import { SceneCard } from './components/SceneCard';
import { applyCameraPlan } from './media/shotDirector';
import { applyPromptDirector, reviseCharacterDescription } from './media/promptDirector';
import { SceneLightbox } from './components/SceneLightbox';
import { ShortsCutView } from './components/ShortsCutView';
import {
  StoryBibleSection,
  type AnchorBatchProgress,
} from './components/StoryBibleSection';
import { TopNav, type StudioTab } from './components/TopNav';
import { VoiceoverStudioView } from './components/VoiceoverStudioView';
import {
  countConfiguredFallbackProviders,
  type FallbackImageApiKeys,
} from './utils/apiSettings';
import { INITIAL_STORYBOARD } from './data/presets';
import {
  ANIMATION_ENGINE_OPTIONS,
  DEFAULT_ANIMATION_ENGINE_ID,
  buildStoryContextFromStoryboard,
  getAnimationEngineOption,
  type AnimationEngineId,
  type ParableStoryboard,
  type StoryAct,
  type StoryContext,
  type StoryboardScene,
  type VoiceName,
} from './types/storyboard';
import {
  formatTimecode,
  formatYoutubeChaptersBlock,
  groupScenesByChapter,
} from './utils/editorial';
import {
  loadWorkspaceStoryboard,
  saveWorkspaceStoryboard,
} from './utils/projectStorage';

type SceneFilter = 'All' | 'Hero Clips' | 'Shorts Cut' | StoryAct;

const BASE_FILTER_TABS: SceneFilter[] = [
  'All',
  'Shorts Cut',
  'Hook',
  'Setup',
  'Turning Point',
  'Climax',
  'Reflection',
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('storyboard');
  const [storyboard, setStoryboard] = useState<ParableStoryboard>(() => {
    const initialContext = buildStoryContextFromStoryboard(INITIAL_STORYBOARD);
    return {
      ...INITIAL_STORYBOARD,
      raw_story_text: initialContext.rawStoryText,
      story_context: initialContext,
    };
  });
  const [storyContext, setStoryContext] = useState<StoryContext>(() =>
    buildStoryContextFromStoryboard(INITIAL_STORYBOARD)
  );
  const [sceneFilter, setSceneFilter] = useState<SceneFilter>('All');
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isApiSettingsOpen, setIsApiSettingsOpen] = useState(false);
  const [configuredFallbackCount, setConfiguredFallbackCount] = useState<number>(() =>
    countConfiguredFallbackProviders()
  );
  const [lightboxSceneNumber, setLightboxSceneNumber] = useState<number | null>(null);
  const [approvedCutSignature, setApprovedCutSignature] = useState<string | null>(null);
  const [copiedChapters, setCopiedChapters] = useState(false);

  // Local Google Drive Base Folder handle (File System Access API with automatic ZIP fallback)
  const [baseDirHandle, setBaseDirHandle] = useState<WritableDirectoryHandle | null>(null);
  const [baseDriveFolderName, setBaseDriveFolderName] = useState<string | null>(null);
  const [driveFallbackNotice, setDriveFallbackNotice] = useState<string | null>(null);

  // Arabic-only Gemini 3.8 Flash TTS & DaVinci Resolve Export state
  const [arVoice, setArVoice] = useState<VoiceName>(DEFAULT_VOICE_AR); // Orus
  const [customDelivery, setCustomDelivery] = useState<string | null>(null);

  const [playingAudioKey, setPlayingAudioKey] = useState<string | null>(null);
  const [loadingAudioKey, setLoadingAudioKey] = useState<string | null>(null);
  const [cachedClips, setCachedClips] = useState<Record<string, CachedAudioClip>>({});
  const [exactArDurations, setExactArDurations] = useState<Record<number, number>>({});
  const [syncedSlots, setSyncedSlots] = useState<Record<number, SyncedSceneSlot>>({});

  const [exportProgress, setExportProgress] = useState<ExportProgressUpdate | null>(null);
  const [masterBundle, setMasterBundle] = useState<ArabicMasterBundle | null>(null);
  const [isPlayingMasterAr, setIsPlayingMasterAr] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);

  // Real Gemini Image Generation, Motion Extension, Scene Splitting & Video Animation state
  const [generatingAnchorId, setGeneratingAnchorId] = useState<string | null>(null);
  const [batchAnchorProgress, setBatchAnchorProgress] =
    useState<AnchorBatchProgress | null>(null);
  const [generatingImageScene, setGeneratingImageScene] = useState<number | null>(null);
  const [animatingVideoScene, setAnimatingVideoScene] = useState<number | null>(null);
  const [extendingMotionScene, setExtendingMotionScene] = useState<number | null>(null);
  const [splittingSceneNumber, setSplittingSceneNumber] = useState<number | null>(null);
  const [animationStatusByScene, setAnimationStatusByScene] = useState<
    Record<number, string>
  >({});
  const [animateScope, setAnimateScope] = useState<'hero' | 'all'>('hero');
  const [animationEngine, setAnimationEngine] = useState<AnimationEngineId>(() => {
    try {
      const saved = window.localStorage.getItem('hikayah_animation_engine_v1');
      if (
        saved &&
        ANIMATION_ENGINE_OPTIONS.some((opt) => opt.id === saved)
      ) {
        return saved as AnimationEngineId;
      }
    } catch {
      // ignore storage restrictions
    }
    return DEFAULT_ANIMATION_ENGINE_ID;
  });
  const [isDownloadingMp4Zip, setIsDownloadingMp4Zip] = useState(false);
  const [mediaBatchProgress, setMediaBatchProgress] = useState<{
    kind: 'images' | 'videos';
    current: number;
    total: number;
    message: string;
    retrying?: boolean;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cancelRenderRef = useRef(false);
  const cancelAnchorBatchRef = useRef(false);
  const cancelMediaBatchRef = useRef(false);
  const masterBundleRef = useRef<ArabicMasterBundle | null>(null);
  const createdVideoUrlsRef = useRef<Set<string>>(new Set());
  const workspaceHydratedRef = useRef(false);

  const activeDeliveryDisplay =
    customDelivery !== null ? customDelivery : DEFAULT_DELIVERY_AR;

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingAudioKey(null);
    setIsPlayingMasterAr(false);
  };

  const revokeBundleUrls = (bundle: ArabicMasterBundle | null) => {
    if (!bundle) return;
    URL.revokeObjectURL(bundle.arBlobUrl);
    if (bundle.zipBlobUrl) {
      URL.revokeObjectURL(bundle.zipBlobUrl);
    }
  };

  const revokeAllTrackedVideos = () => {
    for (const url of createdVideoUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    createdVideoUrlsRef.current.clear();
  };

  // Restore last active storyboard + generated PNGs & MP4 clips from IndexedDB on load
  useEffect(() => {
    let active = true;
    loadWorkspaceStoryboard().then((restored) => {
      if (!active) return;
      if (restored) {
        for (const url of restored.createdVideoUrls) {
          createdVideoUrlsRef.current.add(url);
        }
        const restoredContext = buildStoryContextFromStoryboard(restored.storyboard);
        setStoryContext(restoredContext);
        setStoryboard({
          ...restored.storyboard,
          raw_story_text: restoredContext.rawStoryText,
          story_context: restoredContext,
        });
      }
      workspaceHydratedRef.current = true;
    });
    return () => {
      active = false;
      stopAudio();
      revokeBundleUrls(masterBundleRef.current);
      revokeAllTrackedVideos();
    };
  }, []);

  // Auto-save storyboard, anchor images, scene illustrations & MP4 video blobs to IndexedDB
  useEffect(() => {
    if (!workspaceHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveWorkspaceStoryboard(storyboard);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [storyboard]);

  const clearAudioCache = () => {
    stopAudio();
    revokeBundleUrls(masterBundleRef.current);
    masterBundleRef.current = null;
    setMasterBundle(null);
    setSyncedSlots({});
    setCachedClips({});
    setExactArDurations({});
  };

  const handleSelectArVoice = (voice: VoiceName) => {
    if (voice === arVoice) return;
    setArVoice(voice);
    clearAudioCache();
  };

  const handleChangeDeliveryInstruction = (value: string) => {
    setCustomDelivery(value);
    clearAudioCache();
  };

  const handleResetDeliveryInstruction = () => {
    setCustomDelivery(null);
    clearAudioCache();
  };

  const recordClip = (key: string, clip: CachedAudioClip) => {
    const sceneNumber = Number(key.split('-')[0]);
    setCachedClips((prev) => ({ ...prev, [key]: clip }));
    if (Number.isFinite(sceneNumber)) {
      setExactArDurations((prev) => ({
        ...prev,
        [sceneNumber]: clip.durationSec,
      }));
    }
  };

  const handlePlayAudio = async (scene: StoryboardScene) => {
    const key = `${scene.scene_number}-ar`;
    setToastError(null);

    if (playingAudioKey === key) {
      stopAudio();
      return;
    }

    stopAudio();

    const delivery = customDelivery !== null ? customDelivery : DEFAULT_DELIVERY_AR;

    try {
      let clip = cachedClips[key];
      if (!clip || clip.voice !== arVoice) {
        setLoadingAudioKey(key);
        clip = await synthesizeNarrationClip({
          text: scene.narration_ar,
          voiceName: arVoice,
          deliveryInstruction: delivery,
        });
        recordClip(key, clip);
      }

      const audio = new Audio(clip.dataUrl);
      audioRef.current = audio;
      setPlayingAudioKey(key);

      audio.onended = () => {
        setPlayingAudioKey(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingAudioKey(null);
        audioRef.current = null;
        setToastError('WAV playback failed in the browser.');
      };

      await audio.play();
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Arabic audio synthesis failed.');
    } finally {
      setLoadingAudioKey(null);
    }
  };

  const handleCancelRender = () => {
    cancelRenderRef.current = true;
  };

  const invalidateMasterBundle = () => {
    if (masterBundleRef.current) {
      revokeBundleUrls(masterBundleRef.current);
      masterBundleRef.current = null;
      setMasterBundle(null);
    }
  };

  const applyAnchorImageToState = (
    item: AnchorSubjectItem,
    result: GeneratedImageResult
  ) => {
    invalidateMasterBundle();
    setStoryboard((prev) => {
      if (!prev.story_bible) return prev;
      if (item.kind === 'character') {
        return {
          ...prev,
          story_bible: {
            ...prev.story_bible,
            characters: prev.story_bible.characters.map((c) =>
              c.id === item.data.id
                ? {
                    ...c,
                    reference_image_url: result.dataUrl,
                    image_provider: result.provider,
                  }
                : c
            ),
          },
        };
      }
      return {
        ...prev,
        story_bible: {
          ...prev.story_bible,
          key_locations: prev.story_bible.key_locations.map((l) =>
            l.id === item.data.id
              ? {
                  ...l,
                  reference_image_url: result.dataUrl,
                  image_provider: result.provider,
                }
              : l
          ),
        },
      };
    });
  };

  const applySceneImageToState = (sceneNumber: number, result: GeneratedImageResult) => {
    invalidateMasterBundle();
    setStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.scene_number === sceneNumber
          ? {
              ...s,
              artwork_url: result.dataUrl,
              image_provider: result.provider,
            }
          : s
      ),
    }));
  };

  const applySceneVideoToState = (sceneNumber: number, result: GeneratedVideoResult) => {
    invalidateMasterBundle();
    createdVideoUrlsRef.current.add(result.objectUrl);
    setStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => {
        if (s.scene_number !== sceneNumber) return s;
        if (s.video_url && createdVideoUrlsRef.current.has(s.video_url)) {
          URL.revokeObjectURL(s.video_url);
          createdVideoUrlsRef.current.delete(s.video_url);
        }
        return {
          ...s,
          video_url: result.objectUrl,
          video_blob: result.blob,
          video_mime_type: result.mimeType,
          video_engine_label: result.engineLabel,
          video_duration_sec: result.durationSec,
        };
      }),
    }));
  };

  const handleVideoDurationMeasured = (sceneNumber: number, durationSec: number) => {
    setStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.scene_number === sceneNumber
          ? { ...s, video_duration_sec: Number(durationSec.toFixed(2)) }
          : s
      ),
    }));
  };

  const getCompactStoryContextForApi = (): StoryContext => {
    const activeBible = storyboard.story_bible || storyContext.storyBible;
    return {
      rawStoryText: storyContext.rawStoryText,
      styleSuffix: storyContext.styleSuffix,
      ...(activeBible
        ? {
            storyBible: {
              ...activeBible,
              characters: activeBible.characters.map(({ reference_image_url: _drop, ...c }) => c),
              key_locations: activeBible.key_locations.map(
                ({ reference_image_url: _drop, ...l }) => l
              ),
            },
          }
        : {}),
    };
  };

  const stripHeavySceneMedia = (scene: StoryboardScene): StoryboardScene => {
    const { artwork_url: _img, video_url: _vid, video_blob: _blob, ...light } = scene;
    return light;
  };

  const getAdjacentScenesForApi = (sceneNumber: number) => {
    const ordered = [...storyboard.scenes].sort((a, b) => a.scene_number - b.scene_number);
    const idx = ordered.findIndex((s) => s.scene_number === sceneNumber);
    return {
      prevScene: idx > 0 ? stripHeavySceneMedia(ordered[idx - 1]) : undefined,
      nextScene:
        idx >= 0 && idx < ordered.length - 1
          ? stripHeavySceneMedia(ordered[idx + 1])
          : undefined,
    };
  };

  const handleSelectBaseDriveFolder = async () => {
    setToastError(null);
    const res = await pickBaseDriveFolder();
    if (res.ok) {
      setBaseDirHandle(res.handle);
      setBaseDriveFolderName(res.folderName);
      setDriveFallbackNotice(null);
      return;
    }
    if (res.cancelled) {
      return;
    }
    setBaseDirHandle(null);
    setBaseDriveFolderName(null);
    setDriveFallbackNotice(
      res.reason ||
        'Direct local folder picking is unavailable here. Saving will export a versioned ZIP automatically.'
    );
  };

  const handleExtendMotionPrompt = async (
    scene: StoryboardScene,
    videoDurationSec: number,
    speakerDurationSec: number
  ) => {
    setToastError(null);
    setExtendingMotionScene(scene.scene_number);
    try {
      const { prevScene, nextScene } = getAdjacentScenesForApi(scene.scene_number);
      const response = await fetch('/api/storyboard/extend-motion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyboardTitle: storyboard.title_en,
          scene: stripHeavySceneMedia(scene),
          videoDurationSec,
          speakerDurationSec,
          storyContext: getCompactStoryContextForApi(),
          prevScene,
          nextScene,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        motion_prompt?: string;
        split_suggestion?: string;
        error?: string;
      };
      if (!response.ok || !payload.motion_prompt) {
        throw new Error(payload.error || 'Failed to extend motion prompt.');
      }
      setStoryboard((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.scene_number === scene.scene_number
            ? {
                ...s,
                motion_prompt: payload.motion_prompt!,
                split_suggestion: payload.split_suggestion || undefined,
              }
            : s
        ),
      }));
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : `Failed to extend motion prompt for Scene ${scene.scene_number}.`
      );
    } finally {
      setExtendingMotionScene(null);
    }
  };

  const handleSplitScene = async (
    scene: StoryboardScene,
    videoDurationSec: number,
    speakerDurationSec: number
  ) => {
    setToastError(null);
    stopAudio();
    setSplittingSceneNumber(scene.scene_number);
    try {
      const { prevScene, nextScene } = getAdjacentScenesForApi(scene.scene_number);
      const response = await fetch('/api/storyboard/split-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyboardTitle: storyboard.title_en,
          sourceReference: storyboard.source_reference,
          scene: stripHeavySceneMedia(scene),
          videoDurationSec,
          speakerDurationSec,
          storyContext: getCompactStoryContextForApi(),
          prevScene,
          nextScene,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        scene_a?: StoryboardScene;
        scene_b?: StoryboardScene;
        error?: string;
      };

      if (!response.ok || !payload.scene_a || !payload.scene_b) {
        throw new Error(payload.error || 'Failed to split scene into two.');
      }

      const targetNum = scene.scene_number;
      const inheritedEngine = scene.animation_engine;
      const splitSceneA: StoryboardScene = {
        ...payload.scene_a,
        animation_engine: inheritedEngine,
      };
      const splitSceneB: StoryboardScene = {
        ...payload.scene_b,
        animation_engine: inheritedEngine,
      };

      // Release blob URL on the replaced scene if we created it
      if (scene.video_url && createdVideoUrlsRef.current.has(scene.video_url)) {
        URL.revokeObjectURL(scene.video_url);
        createdVideoUrlsRef.current.delete(scene.video_url);
      }

      // Splice [scene_a, scene_b] and renumber all subsequent scenes cleanly
      setStoryboard((prev) => {
        const ordered = [...prev.scenes].sort((a, b) => a.scene_number - b.scene_number);
        const idx = ordered.findIndex((s) => s.scene_number === targetNum);
        if (idx === -1) return prev;

        const nextList: StoryboardScene[] = [
          ...ordered.slice(0, idx),
          splitSceneA,
          splitSceneB,
          ...ordered.slice(idx + 1),
        ].map((item, position) => ({
          ...item,
          scene_number: position + 1,
        }));

        const { start_scene: prevStart, end_scene: prevEnd } = prev.shorts_scene_range;
        const nextStart = prevStart > targetNum ? prevStart + 1 : prevStart;
        const nextEnd = prevEnd >= targetNum ? prevEnd + 1 : prevEnd;

        return {
          ...prev,
          shorts_scene_range: {
            ...prev.shorts_scene_range,
            start_scene: nextStart,
            end_scene: Math.min(nextList.length, nextEnd),
          },
          scenes: nextList,
        };
      });

      // Shift cached audio keys & exact AR durations for scenes after targetNum (+1) and drop split scene audio
      setCachedClips((prev) => {
        const next: Record<string, CachedAudioClip> = {};
        for (const [key, clip] of Object.entries(prev)) {
          const [numStr, lang] = key.split('-');
          const num = Number(numStr);
          if (!Number.isFinite(num) || num === targetNum) continue;
          const shiftedNum = num > targetNum ? num + 1 : num;
          next[`${shiftedNum}-${lang || 'ar'}`] = clip;
        }
        return next;
      });

      setExactArDurations((prev) => {
        const next: Record<number, number> = {};
        for (const [numStr, dur] of Object.entries(prev)) {
          const num = Number(numStr);
          if (!Number.isFinite(num) || num === targetNum) continue;
          const shiftedNum = num > targetNum ? num + 1 : num;
          next[shiftedNum] = dur;
        }
        return next;
      });

      setSyncedSlots({});
      invalidateMasterBundle();
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : `Failed to split Scene ${scene.scene_number} into 2 scenes.`
      );
    } finally {
      setSplittingSceneNumber(null);
    }
  };

  const handleSelectAnimationEngine = (nextId: AnimationEngineId) => {
    setAnimationEngine(nextId);
    try {
      window.localStorage.setItem('hikayah_animation_engine_v1', nextId);
    } catch {
      // ignore storage restrictions
    }
  };

  const handleGenerateAnchor = async (item: AnchorSubjectItem) => {
    setToastError(null);
    setGeneratingAnchorId(item.data.id);
    try {
      const result = await generateStoryBibleAnchorImage(
        item,
        storyboard.story_bible?.series_art_style
      );
      applyAnchorImageToState(item, result);
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : `Failed to generate illustration for ${item.data.name}.`
      );
    } finally {
      setGeneratingAnchorId(null);
    }
  };

  const handleGenerateAllAnchors = async () => {
    if (!storyboard.story_bible) return;
    setToastError(null);
    cancelAnchorBatchRef.current = false;

    const total =
      (storyboard.story_bible.characters?.length || 0) +
      (storyboard.story_bible.key_locations?.length || 0);
    if (total === 0) return;

    try {
      await batchGenerateStoryBibleAnchors({
        storyBible: storyboard.story_bible,
        onlyMissing: false,
        shouldCancel: () => cancelAnchorBatchRef.current,
        onAnchorGenerated: (item, result) => {
          applyAnchorImageToState(item, result);
        },
        onProgress: (update) => {
          setGeneratingAnchorId(
            update.status === 'completed' ? null : update.item.data.id
          );
          setBatchAnchorProgress({
            current: update.status === 'completed' ? update.index + 1 : update.index,
            total: update.total,
            message: update.message,
            retrying: update.status === 'retrying',
          });
        },
      });
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : 'Failed while generating Story Bible anchor illustrations.'
      );
    } finally {
      setGeneratingAnchorId(null);
      setBatchAnchorProgress(null);
    }
  };

  const handleCancelAnchorBatch = () => {
    cancelAnchorBatchRef.current = true;
  };

  const handleGenerateSceneImage = async (scene: StoryboardScene) => {
    setToastError(null);
    setGeneratingImageScene(scene.scene_number);
    try {
      const result = await generateSceneIllustration({
        scene,
        storyBible: storyboard.story_bible,
      });
      applySceneImageToState(scene.scene_number, result);
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : `Failed to generate cartoon illustration for Scene ${scene.scene_number}.`
      );
    } finally {
      setGeneratingImageScene(null);
    }
  };

  const cutSignature = storyboard.scenes
    .map((scene) => `${scene.scene_number}:${scene.duration_sec}:${scene.narration_ar}`)
    .join('|');
  const cutApproved = approvedCutSignature === cutSignature;

  const patchScene = (sceneNumber: number, patch: Partial<StoryboardScene>) => {
    setStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) =>
        scene.scene_number === sceneNumber ? { ...scene, ...patch } : scene
      ),
    }));
  };

  const handleAnimateScene = async (
    scene: StoryboardScene,
    engineOverride?: AnimationEngineId
  ) => {
    setToastError(null);
    const chosenEngineId = engineOverride || scene.animation_engine || animationEngine;
    const activeEngine = getAnimationEngineOption(chosenEngineId);
    if (activeEngine.provider === 'gemini-omni' && !cutApproved) {
      setToastError(
        'Play the episode cut and approve it before an Omni clip. Local Ken Burns can still render this scene.'
      );
      return;
    }
    setAnimatingVideoScene(scene.scene_number);
    setAnimationStatusByScene((prev) => ({
      ...prev,
      [scene.scene_number]: scene.artwork_url
        ? `Starting ${activeEngine.shortLabel} animation...`
        : 'Generating scene illustration first...',
    }));

    try {
      let imageDataUrl = scene.artwork_url;
      if (!imageDataUrl) {
        const generatedImage = await generateSceneIllustration({
          scene,
          storyBible: storyboard.story_bible,
        });
        imageDataUrl = generatedImage.dataUrl;
        applySceneImageToState(scene.scene_number, generatedImage);
      }

      const videoResult = await animateSceneClip({
        scene,
        imageDataUrl,
        engineId: chosenEngineId,
        onStatus: (statusMessage) => {
          setAnimationStatusByScene((prev) => ({
            ...prev,
            [scene.scene_number]: statusMessage,
          }));
        },
      });

      applySceneVideoToState(scene.scene_number, videoResult);
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : `Failed to animate Scene ${scene.scene_number} (${activeEngine.shortLabel}).`
      );
    } finally {
      setAnimatingVideoScene(null);
      setAnimationStatusByScene((prev) => {
        const next = { ...prev };
        delete next[scene.scene_number];
        return next;
      });
    }
  };

  const handleBatchGenerateSceneImages = async () => {
    setToastError(null);
    cancelMediaBatchRef.current = false;

    try {
      await batchGenerateAllSceneImages({
        storyboard,
        onlyMissing: false,
        shouldCancel: () => cancelMediaBatchRef.current,
        onSceneImageGenerated: (sceneNumber, result) => {
          applySceneImageToState(sceneNumber, result);
        },
        onProgress: (update) => {
          setGeneratingImageScene(
            update.status === 'completed' ? null : update.item.scene_number
          );
          setMediaBatchProgress({
            kind: 'images',
            current: update.status === 'completed' ? update.index + 1 : update.index,
            total: update.total,
            message: update.message,
            retrying: update.status === 'retrying',
          });
        },
      });
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : 'Batch cartoon illustration generation failed.'
      );
    } finally {
      setGeneratingImageScene(null);
      setMediaBatchProgress(null);
    }
  };

  const handleBatchAnimateScenes = async () => {
    setToastError(null);
    if (getAnimationEngineOption(animationEngine).provider === 'gemini-omni' && !cutApproved) {
      setToastError(
        'Play the episode cut and approve it before Omni animation. Local Ken Burns can still render.'
      );
      return;
    }
    cancelMediaBatchRef.current = false;

    const explicitHeroClips = storyboard.scenes.filter((s) => Boolean(s.is_hero_clip));
    const { start_scene: shortStart, end_scene: shortEnd } =
      storyboard.shorts_scene_range;
    const totalCount = storyboard.scenes.length;

    const targetScenes =
      animateScope === 'all'
        ? storyboard.scenes
        : explicitHeroClips.length > 0
          ? explicitHeroClips
          : storyboard.scenes.filter(
              (s) =>
                s.scene_number === 1 ||
                (s.scene_number >= shortStart && s.scene_number <= shortEnd) ||
                s.scene_number === totalCount
            );

    try {
      await batchAnimateScenes({
        scenes: targetScenes,
        storyBible: storyboard.story_bible,
        engineId: animationEngine,
        shouldCancel: () => cancelMediaBatchRef.current,
        onSceneImageGenerated: (sceneNumber, result) => {
          applySceneImageToState(sceneNumber, result);
        },
        onSceneVideoGenerated: (sceneNumber, result) => {
          applySceneVideoToState(sceneNumber, result);
        },
        onProgress: (update) => {
          const sn = update.item.scene_number;
          setAnimatingVideoScene(update.status === 'completed' ? null : sn);
          setAnimationStatusByScene((prev) => {
            const next = { ...prev };
            if (update.status === 'completed') {
              delete next[sn];
            } else {
              next[sn] = update.message;
            }
            return next;
          });
          setMediaBatchProgress({
            kind: 'videos',
            current: update.status === 'completed' ? update.index + 1 : update.index,
            total: update.total,
            message: update.message,
            retrying: update.status === 'retrying',
          });
        },
      });
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : 'Batch scene animation failed.'
      );
    } finally {
      setAnimatingVideoScene(null);
      setAnimationStatusByScene({});
      setMediaBatchProgress(null);
    }
  };

  const handleCancelMediaBatch = () => {
    cancelMediaBatchRef.current = true;
  };

  const handleRenderFullEpisodeZip = async () => {
    stopAudio();
    setToastError(null);
    cancelRenderRef.current = false;

    const deliveryAr = customDelivery !== null ? customDelivery : DEFAULT_DELIVERY_AR;

    try {
      const bundle = await saveEpisodeVersion({
        storyboard,
        storyContext,
        baseDirHandle,
        arVoice,
        deliveryAr,
        existingCache: cachedClips,
        onClipRendered: recordClip,
        onAnchorGenerated: applyAnchorImageToState,
        onSceneImageGenerated: applySceneImageToState,
        onProgress: setExportProgress,
        shouldCancel: () => cancelRenderRef.current,
      });

      if (!bundle) {
        return;
      }

      revokeBundleUrls(masterBundleRef.current);
      masterBundleRef.current = bundle;
      setMasterBundle(bundle);

      const slotMap: Record<number, SyncedSceneSlot> = {};
      for (const s of bundle.slots) {
        slotMap[s.sceneNumber] = s;
      }
      setSyncedSlots(slotMap);

      if (bundle.fallbackNotice) {
        setDriveFallbackNotice(bundle.fallbackNotice);
      }

      // Only trigger browser .zip download when NOT written directly to the user's local Drive folder
      if (bundle.exportMode !== 'directory' && bundle.zipBlobUrl) {
        triggerBlobDownload(bundle.zipBlobUrl, bundle.zipFilename);
      }
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : 'Failed while rendering full episode Arabic audio and saving episode version.'
      );
    } finally {
      setExportProgress(null);
    }
  };

  const handleTogglePlayMasterAr = async () => {
    if (!masterBundle) return;
    if (isPlayingMasterAr) {
      stopAudio();
      return;
    }
    stopAudio();
    try {
      const audio = new Audio(masterBundle.arBlobUrl);
      audioRef.current = audio;
      setIsPlayingMasterAr(true);
      audio.onended = () => {
        setIsPlayingMasterAr(false);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setIsPlayingMasterAr(false);
        audioRef.current = null;
        setToastError('Unable to play master_vo_ar.wav.');
      };
      await audio.play();
    } catch (err) {
      setIsPlayingMasterAr(false);
      setToastError(err instanceof Error ? err.message : 'Unable to start playback.');
    }
  };

  const handleDownloadMasterArWav = () => {
    if (!masterBundle) return;
    triggerBlobDownload(masterBundle.arBlobUrl, 'master_vo_ar.wav');
  };

  const handleStoryboardGenerated = (next: ParableStoryboard) => {
    clearAudioCache();
    revokeAllTrackedVideos();
    const nextContext = buildStoryContextFromStoryboard(next);
    setStoryContext(nextContext);
    setStoryboard({
      ...next,
      raw_story_text: nextContext.rawStoryText,
      story_context: nextContext,
    });
    setSceneFilter('All');
    setActiveTab('storyboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateScene = (updated: StoryboardScene) => {
    const previousScene = storyboard.scenes.find(
      (s) => s.scene_number === updated.scene_number
    );
    const arabicChanged =
      !previousScene || previousScene.narration_ar !== updated.narration_ar;

    setStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.scene_number === updated.scene_number ? updated : s
      ),
    }));

    if (arabicChanged) {
      setCachedClips((prev) => {
        const next = { ...prev };
        delete next[`${updated.scene_number}-ar`];
        return next;
      });
      setExactArDurations((prev) => {
        const nextAr = { ...prev };
        delete nextAr[updated.scene_number];
        return nextAr;
      });
      setSyncedSlots({});
      revokeBundleUrls(masterBundleRef.current);
      masterBundleRef.current = null;
      setMasterBundle(null);
    }
  };

  const handleWritePrompts = async () => {
    const result = await applyPromptDirector(storyboard);
    setStoryboard(result.storyboard);
    if (result.blocked.length > 0) {
      setToastError(result.blocked.join(' '));
    }
  };

  const handleWriteOnePrompt = async (sceneNumber: number) => {
    const result = await applyPromptDirector(storyboard);
    const written = result.storyboard.scenes.find((scene) => scene.scene_number === sceneNumber);
    if (!written) return;
    setStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) => (scene.scene_number === sceneNumber ? written : scene)),
    }));
    const blocked = result.blocked.find((line) => line.startsWith(`Scene ${sceneNumber}:`));
    if (blocked) setToastError(blocked);
  };

  const handleLockCharacter = async (characterId: string, visualTraits: string) => {
    const result = await reviseCharacterDescription(storyboard, characterId, visualTraits);
    if (!result.ok) {
      setToastError(result.error);
      return;
    }
    setStoryboard(result.storyboard);
  };

  const handleRefineScene = async (scene: StoryboardScene, instruction: string) => {
    const { prevScene, nextScene } = getAdjacentScenesForApi(scene.scene_number);
    const response = await fetch('/api/storyboard/refine-scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storyboardTitle: storyboard.title_en,
        sourceReference: storyboard.source_reference,
        totalScenes: storyboard.scenes.length,
        scene: stripHeavySceneMedia(scene),
        instruction,
        storyContext: getCompactStoryContextForApi(),
        prevScene,
        nextScene,
      }),
    });

    const payload = (await response.json()) as {
      scene?: StoryboardScene;
      error?: string;
    };

    if (!response.ok || !payload.scene) {
      throw new Error(payload.error || 'Scene revision failed.');
    }

    handleUpdateScene(payload.scene);
  };

  const handleUpdateShortsRange = (startScene: number, endScene: number) => {
    setStoryboard((prev) => ({
      ...prev,
      shorts_scene_range: {
        ...prev.shorts_scene_range,
        start_scene: startScene,
        end_scene: endScene,
      },
    }));
  };

  const cachedAudioUrls: Record<string, string> = {};
  for (const [k, v] of Object.entries(cachedClips)) {
    cachedAudioUrls[k] = v.dataUrl;
  }

  const syncedArCount = Object.keys(exactArDurations).length;

  // Compute cumulative scene start timecodes using synced Arabic slots when available
  const startSecByScene: Record<number, number> = {};
  const timecodeByScene: Record<number, string> = {};
  let elapsed = 0;
  for (const s of storyboard.scenes) {
    const slot = syncedSlots[s.scene_number];
    if (slot) {
      startSecByScene[s.scene_number] = slot.startSec;
      timecodeByScene[s.scene_number] = formatTimecode(slot.startSec);
      elapsed = slot.slotEndSec;
    } else {
      startSecByScene[s.scene_number] = elapsed;
      timecodeByScene[s.scene_number] = formatTimecode(elapsed);
      const arDur = exactArDurations[s.scene_number];
      const dur =
        typeof arDur === 'number'
          ? arDur + SLOT_PADDING_SECONDS
          : s.duration_sec;
      elapsed += dur;
    }
  }

  const { start_scene, end_scene } = storyboard.shorts_scene_range;
  const heroClipScenes = storyboard.scenes.filter((s) => Boolean(s.is_hero_clip));
  const activeFilterTabs: SceneFilter[] =
    heroClipScenes.length > 0
      ? ['All', 'Hero Clips', ...BASE_FILTER_TABS.slice(1)]
      : BASE_FILTER_TABS;

  const filteredScenes = storyboard.scenes.filter((scene) => {
    if (sceneFilter === 'All') return true;
    if (sceneFilter === 'Hero Clips') return Boolean(scene.is_hero_clip);
    if (sceneFilter === 'Shorts Cut') {
      return scene.scene_number >= start_scene && scene.scene_number <= end_scene;
    }
    return scene.act === sceneFilter;
  });

  const allChapterGroups = groupScenesByChapter(storyboard.scenes, startSecByScene);
  const visibleChapterGroups = groupScenesByChapter(filteredScenes, startSecByScene);

  const handleCopyYoutubeChapters = async () => {
    const block = formatYoutubeChaptersBlock(storyboard.scenes, startSecByScene);
    await navigator.clipboard.writeText(block);
    setCopiedChapters(true);
    setTimeout(() => setCopiedChapters(false), 1800);
  };

  const handleDownloadAllMp4Clips = async () => {
    // If every scene is animated, run the full episode ZIP builder (includes story_bible + master playback state)
    if (animatedScenesList.length === storyboard.scenes.length) {
      await handleRenderFullEpisodeZip();
      return;
    }

    stopAudio();
    setToastError(null);
    cancelRenderRef.current = false;
    setIsDownloadingMp4Zip(true);

    const deliveryAr = customDelivery !== null ? customDelivery : DEFAULT_DELIVERY_AR;

    try {
      const result = await downloadAnimatedMp4Bundle({
        storyboard,
        storyContext,
        baseDirHandle,
        arVoice,
        deliveryAr,
        existingCache: cachedClips,
        onClipRendered: recordClip,
        onProgress: setExportProgress,
        shouldCancel: () => cancelRenderRef.current,
      });

      if (!result) return;

      if (result.count === 0) {
        setToastError('No animated video clips are ready yet.');
        return;
      }

      if (result.fallbackNotice) {
        setDriveFallbackNotice(result.fallbackNotice);
      }

      if (result.slots.length > 0) {
        setSyncedSlots((prev) => {
          const next = { ...prev };
          for (const s of result.slots) {
            next[s.sceneNumber] = s;
          }
          return next;
        });
      }
    } catch (err) {
      setToastError(
        err instanceof Error
          ? err.message
          : 'Unable to conform clips and save versioned DaVinci Resolve package.'
      );
    } finally {
      setIsDownloadingMp4Zip(false);
      setExportProgress(null);
    }
  };

  const illustratedCount = storyboard.scenes.filter((s) => Boolean(s.artwork_url)).length;
  const animatedScenesList = storyboard.scenes
    .filter((s) => Boolean(s.video_url))
    .sort((a, b) => a.scene_number - b.scene_number);
  const animatedCount = animatedScenesList.length;
  const mediaBatchPct =
    mediaBatchProgress && mediaBatchProgress.total > 0
      ? Math.round((mediaBatchProgress.current / mediaBatchProgress.total) * 100)
      : 0;
  const isMediaBusy = Boolean(
    mediaBatchProgress ||
      batchAnchorProgress ||
      exportProgress ||
      generatingImageScene !== null ||
      animatingVideoScene !== null
  );

  return (
    <div className="min-h-screen bg-[#0B0D14] text-[#F3EFE6] flex flex-col">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenComposer={() => setIsComposerOpen(true)}
        onOpenImportJson={() => setIsImportModalOpen(true)}
        onOpenApiSettings={() => setIsApiSettingsOpen(true)}
        configuredFallbackCount={configuredFallbackCount}
        baseDriveFolderName={baseDriveFolderName}
        driveFallbackActive={Boolean(driveFallbackNotice && !baseDriveFolderName)}
        onSelectBaseDriveFolder={handleSelectBaseDriveFolder}
      />

      {/* Visible Error Toast (never silently falls back to fake canvas cards) */}
      {toastError && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed right-5 bottom-5 z-50 w-[calc(100%-2.5rem)] max-w-md rounded-xl border border-red-400/45 bg-[#1D0F14]/95 p-4 text-xs text-red-100 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <div className="font-semibold text-red-200">Studio Media Notice</div>
                <p className="leading-relaxed text-red-100/90">{toastError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToastError(null)}
              aria-label="Dismiss error toast"
              className="rounded-md p-1 text-red-200 hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'storyboard' && (
          <>
            <HeroSection
              storyboard={storyboard}
              onLaunchScreening={() => setLightboxSceneNumber(1)}
              onOpenComposer={() => setIsComposerOpen(true)}
              onJumpToShorts={() => setActiveTab('shorts')}
            />

            <section className="mx-auto max-w-[1360px] px-6 pt-6">
              <AnimaticPlayer
                storyboard={storyboard}
                audioUrlByScene={Object.fromEntries(
                  storyboard.scenes.map((scene) => [
                    scene.scene_number,
                    cachedClips[`${scene.scene_number}-ar`]?.dataUrl,
                  ])
                )}
                cutApproved={cutApproved}
                omniSelected={getAnimationEngineOption(animationEngine).provider === 'gemini-omni'}
                onApplyCameras={() => setStoryboard((prev) => applyCameraPlan(prev))}
                onToggleHero={(scene) =>
                  patchScene(scene.scene_number, { is_hero_clip: !scene.is_hero_clip })
                }
                onToggleLock={(scene) =>
                  patchScene(scene.scene_number, { prompt_locked: !scene.prompt_locked })
                }
                onApproveCut={() => setApprovedCutSignature(cutSignature)}
              />
            </section>

            {/* Storyboard Sequence Section */}
            <section className="mx-auto max-w-[1360px] px-6 pt-4 pb-16 space-y-6">
              {/* Inline Paste Raw Story / Hadith Input */}
              <RawStoryInputSection onGenerated={handleStoryboardGenerated} />
              <StoryFilePanel
                animationEngine={animationEngine}
                onUseStory={handleStoryboardGenerated}
              />

              {/* Arabic-Only Audio & Versioned DaVinci Resolve Export Bar */}
              <AudioEngineBar
                arVoice={arVoice}
                onSelectArVoice={handleSelectArVoice}
                deliveryInstruction={activeDeliveryDisplay}
                onChangeDeliveryInstruction={handleChangeDeliveryInstruction}
                onResetDeliveryInstruction={handleResetDeliveryInstruction}
                isDefaultDelivery={customDelivery === null}
                exportProgress={exportProgress}
                onRenderFullEpisodeZip={handleRenderFullEpisodeZip}
                onCancelRender={handleCancelRender}
                masterBundle={masterBundle}
                isPlayingMasterAr={isPlayingMasterAr}
                onTogglePlayMasterAr={handleTogglePlayMasterAr}
                onDownloadZip={() =>
                  masterBundle?.zipBlobUrl &&
                  triggerBlobDownload(masterBundle.zipBlobUrl, masterBundle.zipFilename)
                }
                onDownloadMasterArWav={handleDownloadMasterArWav}
                syncedArCount={syncedArCount}
                totalScenes={storyboard.scenes.length}
                baseDriveFolderName={baseDriveFolderName}
                driveFallbackNotice={driveFallbackNotice}
              />

              {/* Story Bible Anchor Assets (Animal Companions, Silhouettes & Key Landmarks) */}
              <StoryBibleSection
                storyBible={storyboard.story_bible}
                generatingAnchorId={generatingAnchorId}
                batchAnchorProgress={batchAnchorProgress}
                onGenerateAnchor={handleGenerateAnchor}
                onGenerateAllAnchors={handleGenerateAllAnchors}
                onCancelAnchorBatch={handleCancelAnchorBatch}
                onLockCharacter={(characterId, visualTraits) => {
                  void handleLockCharacter(characterId, visualTraits);
                }}
              />

              {/* Real Cartoon Illustration & Selectable Video Animation Pipeline Bar */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="text-xs text-[#E8B24B]">
                      Visual Media Pipeline · Gemini Cartoon Illustrations & Selectable Animation Engine
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#9B9CA8] tabular-nums">
                      <span className="font-medium text-[#F3EFE6]">
                        {illustratedCount}/{storyboard.scenes.length} Scenes Illustrated
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#F3EFE6]">
                        {animatedCount}/{storyboard.scenes.length} Video Clips Ready
                      </span>
                      {heroClipScenes.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-emerald-300">
                            {heroClipScenes.length} Hero Clips (is_hero_clip)
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        Active Engine:{' '}
                        <strong className="font-medium text-[#F3EFE6]">
                          {getAnimationEngineOption(animationEngine).shortLabel}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {mediaBatchProgress ? (
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-2 text-xs tabular-nums ${
                            mediaBatchProgress.retrying
                              ? 'text-amber-300'
                              : 'text-[#E8B24B]'
                          }`}
                        >
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin shrink-0"
                            aria-hidden="true"
                          />
                          {mediaBatchProgress.message} ({mediaBatchPct}%)
                        </span>
                        <button
                          type="button"
                          onClick={handleCancelMediaBatch}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.14] px-3 py-1.5 text-xs font-medium text-[#D5D0C5] hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isMediaBusy}
                          onClick={() => {
                            void handleWritePrompts();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] px-4 py-2 text-xs font-semibold text-[#F3EFE6] transition-colors hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Write shot prompts
                        </button>
                        <button
                          type="button"
                          disabled={isMediaBusy}
                          onClick={handleBatchGenerateSceneImages}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-4 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          Generate All {storyboard.scenes.length} Scene Images
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <label htmlFor="animate-scope-select" className="sr-only">
                            Batch animate scope
                          </label>
                          <select
                            id="animate-scope-select"
                            value={animateScope}
                            disabled={isMediaBusy}
                            onChange={(e) =>
                              setAnimateScope(e.target.value as 'hero' | 'all')
                            }
                            className="rounded-lg border border-white/[0.12] bg-[#0B0D14] px-2.5 py-2 text-xs font-medium text-[#D5D0C5] focus:border-[#D99B26] focus:outline-none disabled:opacity-50"
                          >
                            <option value="hero" className="bg-[#121520]">
                              {heroClipScenes.length > 0
                                ? `Hero Clips (${heroClipScenes.length} marked)`
                                : 'Hero & Shorts Scenes'}
                            </option>
                            <option value="all" className="bg-[#121520]">
                              All {storyboard.scenes.length} Scenes
                            </option>
                          </select>

                          <button
                            type="button"
                            disabled={isMediaBusy}
                            onClick={handleBatchAnimateScenes}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99B26]/55 bg-[#D99B26]/12 px-3.5 py-2 text-xs font-semibold text-[#E8B24B] transition-colors hover:bg-[#D99B26]/22 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Film className="h-3.5 w-3.5" aria-hidden="true" />
                            Batch Animate
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Animation Model & Cost Tier Selector Row */}
                <div className="mt-4 flex flex-col gap-2 border-t border-white/[0.07] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="animation-engine-select"
                      className="text-xs font-medium text-[#D5D0C5] whitespace-nowrap"
                    >
                      Animation Engine / Cost Tier:
                    </label>
                    <select
                      id="animation-engine-select"
                      value={animationEngine}
                      disabled={isMediaBusy}
                      onChange={(e) =>
                        handleSelectAnimationEngine(e.target.value as AnimationEngineId)
                      }
                      className="rounded-lg border border-white/[0.14] bg-[#0B0D14] px-3 py-1.5 text-xs font-medium text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none disabled:opacity-50"
                    >
                      <optgroup label="Free Local Motion ($0 API Quota)" className="bg-[#121520]">
                        {ANIMATION_ENGINE_OPTIONS.filter((o) => o.provider === 'local').map(
                          (opt) => (
                            <option key={opt.id} value={opt.id} className="bg-[#121520]">
                              {opt.label}
                            </option>
                          )
                        )}
                      </optgroup>
                      <optgroup
                        label="Gemini Omni Flash AI Video (gemini-omni-1.2-flash)"
                        className="bg-[#121520]"
                      >
                        {ANIMATION_ENGINE_OPTIONS.filter(
                          (o) => o.provider === 'gemini-omni'
                        ).map((opt) => (
                          <option key={opt.id} value={opt.id} className="bg-[#121520]">
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                  <p className="text-[11px] text-[#9B9CA8]">
                    {getAnimationEngineOption(animationEngine).description}
                  </p>
                </div>

                {mediaBatchProgress && (
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#9B9CA8] tabular-nums">
                      <span>{mediaBatchProgress.message}</span>
                      <span>
                        {mediaBatchProgress.current}/{mediaBatchProgress.total} ({mediaBatchPct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full transition-all duration-300 ${
                          mediaBatchProgress.retrying ? 'bg-amber-400' : 'bg-[#D99B26]'
                        }`}
                        style={{ width: `${Math.max(4, mediaBatchPct)}%` }}
                      />
                    </div>
                    {mediaBatchProgress.kind === 'videos' && (
                      <p className="text-[11px] text-[#9B9CA8]">
                        Completed video clips appear below automatically — click any clip to preview or download immediately.
                      </p>
                    )}
                  </div>
                )}

                {/* Production Video Clips Ready Shelf */}
                {animatedScenesList.length > 0 && (
                  <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-medium text-[#E8B24B] tabular-nums">
                        Production Video Clips Ready ({animatedScenesList.length})
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {exportProgress ? (
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs tabular-nums ${
                                exportProgress.retrying
                                  ? 'text-amber-300'
                                  : 'text-[#E8B24B]'
                              }`}
                            >
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin shrink-0"
                                aria-hidden="true"
                              />
                              {exportProgress.detail}
                            </span>
                            <button
                              type="button"
                              onClick={handleCancelRender}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.14] px-2.5 py-1 text-xs font-medium text-[#D5D0C5] hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isDownloadingMp4Zip || isMediaBusy}
                            onClick={handleDownloadAllMp4Clips}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99B26]/60 bg-[#D99B26]/12 px-3 py-1.5 text-xs font-semibold text-[#E8B24B] transition-colors hover:bg-[#D99B26]/22 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {isDownloadingMp4Zip ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {animatedScenesList.length === storyboard.scenes.length
                              ? `Save Episode Version (${animatedScenesList.length} Scenes · H.264 + XML)`
                              : `Save ${animatedScenesList.length} Clips Version (H.264 + AR WAV + XML)`}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {animatedScenesList.map((scene) => {
                        const idx = String(scene.scene_number).padStart(2, '0');
                        const ext = getVideoExtensionFromMime(
                          scene.video_mime_type || scene.video_blob?.type
                        );
                        const filename = `scene_${idx}.${ext}`;
                        return (
                          <div
                            key={scene.scene_number}
                            className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0D14] p-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setLightboxSceneNumber(scene.scene_number)}
                                aria-label={`Play ${filename}`}
                                className="group relative h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-white/[0.1] bg-[#121520] cursor-pointer"
                              >
                                {scene.artwork_url ? (
                                  <img
                                    src={scene.artwork_url}
                                    alt={scene.title_en}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="h-full w-full bg-[#161B2B]" />
                                )}
                                <div className="absolute inset-0 flex items-center justify-center bg-[#0B0D14]/45 transition-colors group-hover:bg-[#0B0D14]/25">
                                  <Play className="h-3.5 w-3.5 fill-current text-[#E8B24B]" />
                                </div>
                              </button>
                              <div className="min-w-0">
                                <div className="truncate font-mono text-xs font-medium text-[#F3EFE6]">
                                  {filename}
                                </div>
                                <div className="truncate text-[11px] text-[#9B9CA8]">
                                  {scene.video_engine_label
                                    ? `${scene.title_en} · ${scene.video_engine_label}`
                                    : scene.title_en}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setLightboxSceneNumber(scene.scene_number)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] px-2.5 py-1.5 text-xs text-[#D5D0C5] hover:border-[#D99B26]/60 hover:text-[#E8B24B] whitespace-nowrap cursor-pointer"
                              >
                                <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                                Play
                              </button>
                              <a
                                href={scene.video_url}
                                download={filename}
                                title={`Download ${filename}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#D99B26]/50 bg-[#D99B26]/10 text-[#E8B24B] hover:bg-[#D99B26]/20"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="sr-only">Download {filename}</span>
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5 pt-2">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#F3EFE6]">
                    {storyboard.scenes.length}-Scene Illustrated Sequence
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9B9CA8] tabular-nums">
                    <span>{allChapterGroups.length} YouTube Chapters</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Play Arabic ({arVoice}) per scene
                    </span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={handleCopyYoutubeChapters}
                      className="inline-flex items-center gap-1 font-medium text-[#E8B24B] transition-colors hover:text-[#F3EFE6] whitespace-nowrap cursor-pointer"
                    >
                      {copiedChapters ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Chapters Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy YouTube Chapters
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Interactive Filter Tabs */}
                <div
                  role="tablist"
                  aria-label="Filter storyboard scenes by act"
                  className="flex items-center gap-1 overflow-x-auto rounded-lg border border-white/[0.08] bg-[#121520] p-1"
                >
                  {activeFilterTabs.map((tab) => {
                    const active = sceneFilter === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSceneFilter(tab)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#D99B26] text-[#0B0D14]'
                            : 'text-[#9B9CA8] hover:text-[#F3EFE6]'
                        }`}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Chapter-Grouped Storyboard Sequence */}
              <div className="space-y-12">
                {visibleChapterGroups.map((chapter) => {
                  const rangeLabel =
                    chapter.startScene === chapter.endScene
                      ? `Scene ${String(chapter.startScene).padStart(2, '0')}`
                      : `Scenes ${String(chapter.startScene).padStart(2, '0')}–${String(chapter.endScene).padStart(2, '0')}`;
                  return (
                    <div
                      key={`${chapter.chapterIndex}-${chapter.title}-${chapter.startScene}`}
                      className="space-y-6"
                    >
                      {/* Clean Visual Act / Chapter Divider */}
                      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-white/[0.08] pb-3.5 pt-2">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <h3 className="font-display text-2xl font-semibold text-[#F3EFE6]">
                            {chapter.title}
                          </h3>
                          <span className="text-xs text-[#9B9CA8] tabular-nums">
                            Chapter {String(chapter.chapterIndex).padStart(2, '0')} · {rangeLabel} ·{' '}
                            {chapter.scenes.length}{' '}
                            {chapter.scenes.length === 1 ? 'scene' : 'scenes'}
                          </span>
                        </div>
                        <span className="font-mono text-xs font-medium text-[#E8B24B] tabular-nums">
                          {chapter.startTimecode}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                        {chapter.scenes.map((scene) => (
                          <SceneCard
                            key={scene.scene_number}
                            scene={scene}
                            totalScenes={storyboard.scenes.length}
                            isShortScene={
                              scene.scene_number >= start_scene &&
                              scene.scene_number <= end_scene
                            }
                            startTimecode={timecodeByScene[scene.scene_number] || '00:00'}
                            exactArDurationSec={exactArDurations[scene.scene_number]}
                            syncedSlotDurationSec={
                              syncedSlots[scene.scene_number]?.slotDurationSec
                            }
                            playingAudioKey={playingAudioKey}
                            loadingAudioKey={loadingAudioKey}
                            cachedAudioUrls={cachedAudioUrls}
                            isGeneratingImage={generatingImageScene === scene.scene_number}
                            isAnimatingVideo={animatingVideoScene === scene.scene_number}
                            isExtendingMotion={extendingMotionScene === scene.scene_number}
                            isSplittingScene={splittingSceneNumber === scene.scene_number}
                            animationStatusText={animationStatusByScene[scene.scene_number]}
                            isMediaBatchBusy={Boolean(
                              mediaBatchProgress || batchAnchorProgress || exportProgress
                            )}
                            defaultAnimationEngine={animationEngine}
                            onGenerateImage={handleGenerateSceneImage}
                            onAnimateScene={handleAnimateScene}
                            onExtendMotionPrompt={handleExtendMotionPrompt}
                            onSplitScene={handleSplitScene}
                            onVideoDurationMeasured={handleVideoDurationMeasured}
                            onPlayAudio={handlePlayAudio}
                            onUpdateScene={handleUpdateScene}
                            onRefineScene={handleRefineScene}
                            onOpenLightbox={setLightboxSceneNumber}
                            onWritePrompt={(sceneNumber) => {
                              void handleWriteOnePrompt(sceneNumber);
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Closing Reflection Banner */}
              <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#121520] p-8">
                <div className="text-xs text-[#E8B24B]">Closing Documentary Reflection</div>
                <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-center">
                  <p className="font-display text-2xl font-medium leading-snug text-[#F3EFE6] sm:text-3xl">
                    “{storyboard.moral_reflection_en}”
                  </p>
                  <p
                    dir="rtl"
                    lang="ar"
                    className="font-arabic text-right text-2xl leading-[2] text-[#E8B24B]/95"
                  >
                    «{storyboard.moral_reflection_ar}»
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === 'shorts' && (
          <ShortsCutView
            storyboard={storyboard}
            playingAudioKey={playingAudioKey}
            loadingAudioKey={loadingAudioKey}
            onPlayAudio={handlePlayAudio}
            onUpdateShortsRange={handleUpdateShortsRange}
          />
        )}

        {activeTab === 'voiceover' && (
          <VoiceoverStudioView
            storyboard={storyboard}
            arVoice={arVoice}
            onSelectArVoice={handleSelectArVoice}
            deliveryInstruction={activeDeliveryDisplay}
            onChangeDeliveryInstruction={handleChangeDeliveryInstruction}
            onResetDeliveryInstruction={handleResetDeliveryInstruction}
            isDefaultDelivery={customDelivery === null}
            playingAudioKey={playingAudioKey}
            loadingAudioKey={loadingAudioKey}
            exactArDurations={exactArDurations}
            syncedSlots={syncedSlots}
            onPlayAudio={handlePlayAudio}
            exportProgress={exportProgress}
            onRenderFullEpisodeZip={handleRenderFullEpisodeZip}
            onCancelRender={handleCancelRender}
            masterBundle={masterBundle}
            isPlayingMasterAr={isPlayingMasterAr}
            onTogglePlayMasterAr={handleTogglePlayMasterAr}
            onDownloadZip={() =>
              masterBundle?.zipBlobUrl &&
              triggerBlobDownload(masterBundle.zipBlobUrl, masterBundle.zipFilename)
            }
            onDownloadMasterArWav={handleDownloadMasterArWav}
            baseDriveFolderName={baseDriveFolderName}
            driveFallbackNotice={driveFallbackNotice}
          />
        )}

        {activeTab === 'setup' && (
          <AIStudioSetupView
            storyboard={storyboard}
            onFallbackKeysChanged={(keys: FallbackImageApiKeys) =>
              setConfiguredFallbackCount(countConfiguredFallbackProviders(keys))
            }
          />
        )}
      </main>

      <footer className="border-t border-white/[0.08] bg-[#090B11]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-[#9B9CA8]">
          <span>Hikayah Studio · Arabic Master & DaVinci Resolve Storyboard Workspace</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('storyboard')}
              className="hover:text-[#F3EFE6] cursor-pointer"
            >
              Storyboard
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('shorts')}
              className="hover:text-[#F3EFE6] cursor-pointer"
            >
              Shorts Cut
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className="hover:text-[#F3EFE6] cursor-pointer"
            >
              JSON Schema & Export
            </button>
          </div>
        </div>
      </footer>

      <ApiSettingsModal
        isOpen={isApiSettingsOpen}
        onClose={() => setIsApiSettingsOpen(false)}
        onKeysChanged={(keys) =>
          setConfiguredFallbackCount(countConfiguredFallbackProviders(keys))
        }
      />

      <ImportJsonModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImported={handleStoryboardGenerated}
      />

      <ParableComposerModal
        isOpen={isComposerOpen}
        onClose={() => setIsComposerOpen(false)}
        onGenerated={handleStoryboardGenerated}
      />

      <SceneLightbox
        storyboard={storyboard}
        sceneNumber={lightboxSceneNumber}
        playingAudioKey={playingAudioKey}
        loadingAudioKey={loadingAudioKey}
        onClose={() => setLightboxSceneNumber(null)}
        onNavigate={setLightboxSceneNumber}
        onPlayAudio={handlePlayAudio}
      />
    </div>
  );
}
