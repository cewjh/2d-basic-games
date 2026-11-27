import { MAX_AUDIO_FILE_BYTES } from './decode';
import type { CustomAudioTrackConfig } from './slicer';

export const AUDIO_DB_NAME = '2d_basic_games_audio_v1';
export const AUDIO_STORE_NAME = 'tracks';
export const MAX_STORED_TRACKS = 12;

export interface StoredAudioTrackMeta {
  id: string;
  name: string;
  mimeType: string;
  byteLength: number;
  durationSec: number;
  sampleRate: number;
  peaks: number[];
  onsetsSec: number[];
  config: CustomAudioTrackConfig;
  createdAt: number;
}

export interface StoredAudioTrack extends StoredAudioTrackMeta {
  rawBytes: ArrayBuffer;
}

export interface TrackStore {
  listTracks(): Promise<StoredAudioTrackMeta[]>;
  getTrack(id: string): Promise<StoredAudioTrack | null>;
  saveTrack(track: StoredAudioTrack): Promise<StoredAudioTrackMeta[]>;
  updateTrackConfig(
    id: string,
    config: CustomAudioTrackConfig,
    onsetsSec?: number[]
  ): Promise<StoredAudioTrackMeta | null>;
  deleteTrack(id: string): Promise<StoredAudioTrackMeta[]>;
}

function toMeta(track: StoredAudioTrack | StoredAudioTrackMeta): StoredAudioTrackMeta {
  return {
    id: track.id,
    name: track.name,
    mimeType: track.mimeType,
    byteLength: track.byteLength,
    durationSec: track.durationSec,
    sampleRate: track.sampleRate,
    peaks: [...track.peaks],
    onsetsSec: [...track.onsetsSec],
    config: { ...track.config },
    createdAt: track.createdAt
  };
}

function cloneTrack(track: StoredAudioTrack): StoredAudioTrack {
  return {
    ...toMeta(track),
    rawBytes: track.rawBytes.slice(0)
  };
}

function sortNewestFirst(list: StoredAudioTrackMeta[]): StoredAudioTrackMeta[] {
  return [...list].sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}

function assertValidTrackSize(track: StoredAudioTrack): void {
  if (track.rawBytes.byteLength > MAX_AUDIO_FILE_BYTES) {
    throw new Error('Ses dosyası boyutu 25 MB sınırını aşıyor.');
  }
}

/**
 * Deterministic in-memory TrackStore for Node unit tests and non-IndexedDB environments.
 */
export function createMemoryTrackStore(): TrackStore {
  const tracks = new Map<string, StoredAudioTrack>();

  const evictOverflow = (keepId?: string): void => {
    if (tracks.size <= MAX_STORED_TRACKS) {
      return;
    }
    const oldestFirst = Array.from(tracks.values())
      .filter((t) => t.id !== keepId)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    while (tracks.size > MAX_STORED_TRACKS && oldestFirst.length > 0) {
      const victim = oldestFirst.shift();
      if (victim) {
        tracks.delete(victim.id);
      }
    }
  };

  return {
    async listTracks(): Promise<StoredAudioTrackMeta[]> {
      return sortNewestFirst(Array.from(tracks.values(), toMeta));
    },

    async getTrack(id: string): Promise<StoredAudioTrack | null> {
      const found = tracks.get(id);
      return found ? cloneTrack(found) : null;
    },

    async saveTrack(track: StoredAudioTrack): Promise<StoredAudioTrackMeta[]> {
      assertValidTrackSize(track);
      tracks.set(track.id, cloneTrack(track));
      evictOverflow(track.id);
      return sortNewestFirst(Array.from(tracks.values(), toMeta));
    },

    async updateTrackConfig(
      id: string,
      config: CustomAudioTrackConfig,
      onsetsSec?: number[]
    ): Promise<StoredAudioTrackMeta | null> {
      const existing = tracks.get(id);
      if (!existing) {
        return null;
      }
      const updated: StoredAudioTrack = {
        ...existing,
        config: { ...config },
        onsetsSec: onsetsSec ? [...onsetsSec] : [...existing.onsetsSec]
      };
      tracks.set(id, updated);
      return toMeta(updated);
    },

    async deleteTrack(id: string): Promise<StoredAudioTrackMeta[]> {
      tracks.delete(id);
      return sortNewestFirst(Array.from(tracks.values(), toMeta));
    }
  };
}

function openAudioDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AUDIO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        db.createObjectStore(AUDIO_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB açılmadı.'));
  });
}

function runIdbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB işlemi başarısız.'));
  });
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB işlemi başarısız.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB işlemi iptal edildi.'));
  });
}

/**
 * Browser IndexedDB-backed TrackStore (`2d_basic_games_audio_v1`) with transparent memory fallback.
 */
export function createIndexedDbTrackStore(): TrackStore {
  if (typeof indexedDB === 'undefined') {
    return createMemoryTrackStore();
  }

  let fallback: TrackStore | null = null;
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = async (): Promise<IDBDatabase | null> => {
    if (fallback) {
      return null;
    }
    if (!dbPromise) {
      dbPromise = openAudioDatabase();
    }
    try {
      return await dbPromise;
    } catch {
      fallback = createMemoryTrackStore();
      return null;
    }
  };

  const listFromDb = async (db: IDBDatabase): Promise<StoredAudioTrack[]> => {
    const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
    const store = tx.objectStore(AUDIO_STORE_NAME);
    const all = await runIdbRequest(store.getAll() as IDBRequest<StoredAudioTrack[]>);
    await waitTx(tx);
    return Array.isArray(all) ? all : [];
  };

  return {
    async listTracks(): Promise<StoredAudioTrackMeta[]> {
      const db = await getDb();
      if (!db) {
        return (fallback ??= createMemoryTrackStore()).listTracks();
      }
      const all = await listFromDb(db);
      return sortNewestFirst(all.map(toMeta));
    },

    async getTrack(id: string): Promise<StoredAudioTrack | null> {
      const db = await getDb();
      if (!db) {
        return (fallback ??= createMemoryTrackStore()).getTrack(id);
      }
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      const found = await runIdbRequest(store.get(id) as IDBRequest<StoredAudioTrack | undefined>);
      await waitTx(tx);
      return found ? cloneTrack(found) : null;
    },

    async saveTrack(track: StoredAudioTrack): Promise<StoredAudioTrackMeta[]> {
      assertValidTrackSize(track);
      const db = await getDb();
      if (!db) {
        return (fallback ??= createMemoryTrackStore()).saveTrack(track);
      }

      const existing = await listFromDb(db);
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      store.put(cloneTrack(track));

      const others = existing
        .filter((t) => t.id !== track.id)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      const overflowCount = Math.max(0, others.length + 1 - MAX_STORED_TRACKS);
      for (let i = 0; i < overflowCount; i += 1) {
        const victim = others[i];
        if (victim) {
          store.delete(victim.id);
        }
      }
      await waitTx(tx);

      const refreshed = await listFromDb(db);
      return sortNewestFirst(refreshed.map(toMeta));
    },

    async updateTrackConfig(
      id: string,
      config: CustomAudioTrackConfig,
      onsetsSec?: number[]
    ): Promise<StoredAudioTrackMeta | null> {
      const db = await getDb();
      if (!db) {
        return (fallback ??= createMemoryTrackStore()).updateTrackConfig(id, config, onsetsSec);
      }
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      const found = await runIdbRequest(store.get(id) as IDBRequest<StoredAudioTrack | undefined>);
      if (!found) {
        await waitTx(tx);
        return null;
      }
      const updated: StoredAudioTrack = {
        ...found,
        config: { ...config },
        onsetsSec: onsetsSec ? [...onsetsSec] : [...found.onsetsSec]
      };
      store.put(updated);
      await waitTx(tx);
      return toMeta(updated);
    },

    async deleteTrack(id: string): Promise<StoredAudioTrackMeta[]> {
      const db = await getDb();
      if (!db) {
        return (fallback ??= createMemoryTrackStore()).deleteTrack(id);
      }
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      store.delete(id);
      await waitTx(tx);
      const refreshed = await listFromDb(db);
      return sortNewestFirst(refreshed.map(toMeta));
    }
  };
}
