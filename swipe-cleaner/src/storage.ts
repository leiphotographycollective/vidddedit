// Saves progress on the phone so it survives closing the app.
// AsyncStorage is a simple key/value store: we save text under a name and read it back later.
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { MediaItem, Source } from './media';

const KEPT_KEY = 'swipe-cleaner/kept-ids';
const MARKED_KEY = 'swipe-cleaner/marked-items';
const DELETED_KEY = 'swipe-cleaner/deleted-count';

export type SavedProgress = {
  keptIds: Set<string>;
  marked: MediaItem[];
  deletedCount: number;
};

export async function loadProgress(): Promise<SavedProgress> {
  try {
    const [keptRaw, markedRaw, deletedRaw] = await Promise.all([
      AsyncStorage.getItem(KEPT_KEY),
      AsyncStorage.getItem(MARKED_KEY),
      AsyncStorage.getItem(DELETED_KEY),
    ]);
    const keptIds = new Set<string>(keptRaw ? (JSON.parse(keptRaw) as string[]) : []);
    const marked = markedRaw ? (JSON.parse(markedRaw) as MediaItem[]) : [];
    const deletedCount = deletedRaw ? Number(deletedRaw) || 0 : 0;
    return { keptIds, marked, deletedCount };
  } catch {
    // If the saved data is ever unreadable, start fresh rather than crash.
    return { keptIds: new Set(), marked: [], deletedCount: 0 };
  }
}

export async function saveKept(keptIds: Set<string>): Promise<void> {
  await AsyncStorage.setItem(KEPT_KEY, JSON.stringify([...keptIds]));
}

export async function saveMarked(marked: MediaItem[]): Promise<void> {
  await AsyncStorage.setItem(MARKED_KEY, JSON.stringify(marked));
}

export async function saveDeletedCount(count: number): Promise<void> {
  await AsyncStorage.setItem(DELETED_KEY, String(count));
}

// Which albums you chose to review, and the album you last added a photo to.
const SOURCE_KEY = 'swipe-cleaner/source';
const LAST_ALBUM_KEY = 'swipe-cleaner/last-album';

export type SavedChoices = {
  source: Source;
  sourceLabel: string;
  lastAlbum: { id: string; title: string } | null;
};

export async function loadChoices(): Promise<SavedChoices> {
  try {
    const [sourceRaw, lastRaw] = await Promise.all([
      AsyncStorage.getItem(SOURCE_KEY),
      AsyncStorage.getItem(LAST_ALBUM_KEY),
    ]);
    const saved = sourceRaw ? (JSON.parse(sourceRaw) as { source: Source; label: string }) : null;
    return {
      source: saved?.source ?? { kind: 'all' },
      sourceLabel: saved?.label ?? 'All photos',
      lastAlbum: lastRaw ? (JSON.parse(lastRaw) as { id: string; title: string }) : null,
    };
  } catch {
    return { source: { kind: 'all' }, sourceLabel: 'All photos', lastAlbum: null };
  }
}

export async function saveSource(source: Source, label: string): Promise<void> {
  await AsyncStorage.setItem(SOURCE_KEY, JSON.stringify({ source, label }));
}

export async function saveLastAlbum(album: { id: string; title: string } | null): Promise<void> {
  if (album) await AsyncStorage.setItem(LAST_ALBUM_KEY, JSON.stringify(album));
  else await AsyncStorage.removeItem(LAST_ALBUM_KEY);
}
