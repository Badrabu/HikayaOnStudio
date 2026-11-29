import { type ParableStoryboard } from '../types/storyboard';

const DB_NAME = 'hikayah_studio_workspace_v1';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const ACTIVE_KEY = 'active_storyboard';

interface StoredWorkspaceRecord {
  id: string;
  storyboard: ParableStoryboard;
  savedAt: string;
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open workspace DB'));
  });
}

/**
 * Persists the active storyboard — including all generated cartoon illustrations,
 * Story Bible anchor images, and binary MP4 video Blobs — into browser IndexedDB
 * so page reloads never lose generated media.
 */
export async function saveWorkspaceStoryboard(
  storyboard: ParableStoryboard
): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    const serializable: ParableStoryboard = {
      ...storyboard,
      scenes: storyboard.scenes.map((scene) => ({
        ...scene,
        // Blob URLs expire across reloads; preserve the binary Blob and re-hydrate URL on load
        video_url: scene.video_blob ? undefined : scene.video_url,
      })),
    };

    const record: StoredWorkspaceRecord = {
      id: ACTIVE_KEY,
      storyboard: serializable,
      savedAt: new Date().toISOString(),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save workspace'));
    });
    db.close();
  } catch {
    // Non-fatal if browser storage is restricted
  }
}

/**
 * Loads the last saved storyboard and re-hydrates fresh object URLs for every
 * persisted MP4 video Blob.
 */
export async function loadWorkspaceStoryboard(): Promise<{
  storyboard: ParableStoryboard;
  createdVideoUrls: string[];
} | null> {
  try {
    const db = await openWorkspaceDb();
    const record = await new Promise<StoredWorkspaceRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => resolve(req.result as StoredWorkspaceRecord | undefined);
      req.onerror = () => reject(req.error || new Error('Failed to load workspace'));
    });
    db.close();

    if (!record?.storyboard || !Array.isArray(record.storyboard.scenes)) {
      return null;
    }

    const createdVideoUrls: string[] = [];
    const hydrated: ParableStoryboard = {
      ...record.storyboard,
      scenes: record.storyboard.scenes.map((scene) => {
        if (scene.video_blob instanceof Blob) {
          const objectUrl = URL.createObjectURL(scene.video_blob);
          createdVideoUrls.push(objectUrl);
          return { ...scene, video_url: objectUrl };
        }
        return scene;
      }),
    };

    return { storyboard: hydrated, createdVideoUrls };
  } catch {
    return null;
  }
}
