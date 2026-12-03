// Everything that talks to the phone's photo library lives here.
import { Directory, File } from 'expo-file-system';
import { Album, Asset, AssetField, MediaType, Query } from 'expo-media-library';
import * as Sharing from 'expo-sharing';

// The small amount of info we keep about each photo or video.
export type MediaItem = {
  id: string; // e.g. "ph://ABC-123" — the phone's own ID for the photo
  type: 'photo' | 'video';
  width: number;
  height: number;
  durationMs: number | null; // videos only
  createdAt: number | null; // milliseconds since 1970
  estimatedBytes: number;
};

// Apple doesn't hand apps the exact file size cheaply, so we estimate it.
// Photos: roughly 0.25 bytes per pixel (a 12MP iPhone HEIC is about 3MB).
// Videos: a typical bitrate for the resolution multiplied by the length.
export function estimateBytes(
  type: 'photo' | 'video',
  width: number,
  height: number,
  durationMs: number | null,
): number {
  if (type === 'photo') {
    return Math.round(width * height * 0.25);
  }
  const seconds = (durationMs ?? 0) / 1000;
  const shortSide = Math.min(width, height);
  const bytesPerSecond = shortSide >= 2160 ? 5_500_000 : shortSide >= 1080 ? 1_500_000 : 800_000;
  return Math.round(seconds * bytesPerSecond);
}

function toMediaItem(row: {
  id: string;
  mediaType: MediaType;
  width: number | null;
  height: number | null;
  duration: number | null;
  creationTime: number | null;
}): MediaItem {
  const type = row.mediaType === MediaType.VIDEO ? 'video' : 'photo';
  const width = row.width ?? 0;
  const height = row.height ?? 0;
  return {
    id: row.id,
    type,
    width,
    height,
    durationMs: row.duration,
    createdAt: row.creationTime,
    estimatedBytes: estimateBytes(type, width, height, row.duration),
  };
}

// Which part of the library to review: everything, or a chosen list of albums.
export type Source = { kind: 'all' } | { kind: 'albums'; ids: string[] };

// Load every photo and video in the chosen albums (or the whole library), newest first.
// This only reads lightweight details (no images), so it's quick even for big libraries.
export async function loadAllItems(source: Source): Promise<MediaItem[]> {
  const base = () =>
    new Query()
      .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
      .orderBy({ key: AssetField.CREATION_TIME, ascending: false });

  if (source.kind === 'all') {
    return (await base().exeForMetadata()).map(toMediaItem);
  }

  // Several albums: load each, merge, remove duplicates (a photo can be in more than one album).
  const byId = new Map<string, MediaItem>();
  for (const id of source.ids) {
    try {
      const rows = await base().album(new Album(id)).exeForMetadata();
      for (const row of rows) byId.set(row.id, toMediaItem(row));
    } catch {
      // The album was probably deleted in the Photos app; skip it.
    }
  }
  return [...byId.values()].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export type AlbumInfo = {
  id: string;
  title: string;
  count: number;
  kind: 'album' | 'smart'; // "smart" = ones iPhone makes itself, like Screenshots or Videos
};

// Your own albums. Only these can have photos added to them.
export async function listUserAlbums(): Promise<AlbumInfo[]> {
  const albums = await Album.getAll();
  const infos = await Promise.all(
    albums.map(async (a) => ({
      id: a.id,
      title: (await a.getTitle()) || 'Untitled',
      count: await a.getAssetCount(),
      kind: 'album' as const,
    })),
  );
  return infos.sort((a, b) => a.title.localeCompare(b.title));
}

// iPhone's automatic albums (Screenshots, Videos, Selfies, Favourites, etc.). Review only.
export async function listSmartAlbums(): Promise<AlbumInfo[]> {
  const albums = await Album.getSmartAlbums();
  const infos = await Promise.all(
    albums.map(async (a) => ({
      id: a.id,
      title: (await a.getTitle()) || 'Untitled',
      count: await a.getAssetCount(),
      kind: 'smart' as const,
    })),
  );
  return infos.filter((a) => a.count > 0).sort((a, b) => a.title.localeCompare(b.title));
}

// Albums: adding a photo here puts it in that album in the Photos app.
// With iCloud Photos switched on, the album then appears on your Mac and iPad too.
export async function addToAlbum(albumId: string, itemId: string): Promise<void> {
  await new Album(albumId).add(new Asset(itemId));
}

export async function removeFromAlbum(albumId: string, itemId: string): Promise<void> {
  await new Album(albumId).removeAssets([new Asset(itemId)]);
}

export async function createAlbumWith(name: string, itemId: string): Promise<AlbumInfo> {
  const album = await Album.create(name, [new Asset(itemId)]);
  return { id: album.id, title: name, count: 1, kind: 'album' };
}

// Which of your albums each photo is in: photo ID -> album names.
// Reads every one of your albums once (IDs only), so it's quick.
export async function loadAlbumMembership(): Promise<Map<string, string[]>> {
  const membership = new Map<string, string[]>();
  const albums = await Album.getAll();
  for (const album of albums) {
    try {
      const [title, rows] = await Promise.all([
        album.getTitle(),
        new Query().album(album).exeForMetadata(),
      ]);
      for (const row of rows) {
        const list = membership.get(row.id);
        if (list) list.push(title || 'Untitled');
        else membership.set(row.id, [title || 'Untitled']);
      }
    } catch {
      // Skip albums iPhone won't let us read (for example some shared albums).
    }
  }
  return membership;
}

// Adds photos to the album with this name, creating the album if it doesn't exist yet.
// Used for labels like "Smith shoot · BTS" so they show up in the Photos app.
export async function addToNamedAlbum(name: string, itemIds: string[]): Promise<{ id: string; title: string }> {
  const assets = itemIds.map((id) => new Asset(id));
  const existing = await Album.get(name);
  if (existing) {
    if (assets.length > 0) await existing.add(assets);
    return { id: existing.id, title: name };
  }
  const created = await Album.create(name, assets);
  return { id: created.id, title: name };
}

// "2026-10-12" style key for the day a photo was taken (in your local time zone).
export function dayKey(ms: number | null): string {
  const d = new Date(ms ?? 0);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function formatDay(ms: number | null): string {
  if (ms === null) return 'Unknown date';
  return new Date(ms).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// Files: asks you to pick a folder (for example in iCloud Drive) using iPhone's own folder picker.
export async function pickFilesFolder(): Promise<Directory> {
  return Directory.pickDirectoryAsync();
}

// Copies the original photo or video file into the chosen folder.
// Returns the file name it was saved as. Throws if it couldn't save.
export async function saveToFolder(folder: Directory, itemId: string): Promise<string> {
  const asset = new Asset(itemId);
  const [sourceUri, originalName] = await Promise.all([asset.getUri(), asset.getFilename()]);

  // Don't overwrite something already in the folder: add (1), (2)... if needed.
  const dot = originalName.lastIndexOf('.');
  const stem = dot > 0 ? originalName.slice(0, dot) : originalName;
  const ext = dot > 0 ? originalName.slice(dot) : '';
  let name = originalName;
  for (let n = 1; new File(folder, name).exists; n++) name = `${stem} (${n})${ext}`;

  await new File(sourceUri).copy(new File(folder, name));
  return name;
}

// Back-up plan if saving straight to the folder fails: open the iPhone share sheet,
// where "Save to Files" lets you pick the folder by hand.
export async function shareItem(itemId: string): Promise<void> {
  const uri = await new Asset(itemId).getUri();
  await Sharing.shareAsync(uri);
}

// Date of the oldest item, so the month picker knows how far back to go.
export function oldestDate(items: MediaItem[]): number | null {
  let oldest: number | null = null;
  for (const i of items) if (i.createdAt !== null && (oldest === null || i.createdAt < oldest)) oldest = i.createdAt;
  return oldest;
}

// Delete many items in one go. iPhone shows ONE system "Allow deletion?" prompt for the whole batch.
// If you tap "Don't Allow", this throws and nothing is deleted.
export async function deleteItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await Asset.delete(ids.map((id) => new Asset(id)));
}

export function formatCount(n: number): string {
  return n.toLocaleString('en-GB');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(0)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
}

export function formatDuration(ms: number | null): string {
  const total = Math.round((ms ?? 0) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
