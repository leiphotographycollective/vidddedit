// Everything that talks to the phone's photo library lives here.
import { Asset, AssetField, MediaType, Query } from 'expo-media-library';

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

// Fetch one "page" of the camera roll, newest first.
// `before` (optional) means "only things taken before this moment" — used for "start from a month".
export async function loadPage(
  before: number | null,
  offset: number,
  limit: number,
): Promise<MediaItem[]> {
  let query = new Query()
    .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
    .orderBy({ key: AssetField.CREATION_TIME, ascending: false });
  if (before !== null) {
    query = query.lt(AssetField.CREATION_TIME, before);
  }
  const rows = await query.offset(offset).limit(limit).exeForMetadata();

  return rows.map((row) => {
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
  });
}

// Date of the oldest item, so the month picker knows how far back to go.
export async function oldestItemDate(): Promise<number | null> {
  const [row] = await new Query()
    .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
    .orderBy({ key: AssetField.CREATION_TIME, ascending: true })
    .limit(1)
    .exeForMetadata();
  return row?.creationTime ?? null;
}

// Delete many items in one go. iPhone shows ONE system "Allow deletion?" prompt for the whole batch.
// If you tap "Don't Allow", this throws and nothing is deleted.
export async function deleteItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await Asset.delete(ids.map((id) => new Asset(id)));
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
