// Grid of everything marked for deletion. Tap a tile to rescue it, then delete the rest in one batch.
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatBytes, formatDuration, type MediaItem } from './media';

type Props = {
  marked: MediaItem[];
  deleting: boolean;
  // `toDelete` = items still marked; `rescued` = items you tapped to keep.
  onDelete: (toDelete: MediaItem[], rescued: MediaItem[]) => void;
  onClose: (rescued: MediaItem[]) => void;
};

const COLUMNS = 3;
const GAP = 3;

export function ReviewScreen({ marked, deleting, onDelete, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = (width - GAP * (COLUMNS - 1)) / COLUMNS;
  const [rescuedIds, setRescuedIds] = useState<Set<string>>(new Set());

  const toDelete = useMemo(() => marked.filter((m) => !rescuedIds.has(m.id)), [marked, rescuedIds]);
  const rescued = useMemo(() => marked.filter((m) => rescuedIds.has(m.id)), [marked, rescuedIds]);
  const bytes = toDelete.reduce((sum, m) => sum + m.estimatedBytes, 0);

  const toggle = (id: string) =>
    setRescuedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => onClose(rescued)} hitSlop={12} disabled={deleting}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Review ({marked.length})</Text>
        <View style={{ width: 60 }} />
      </View>
      <Text style={styles.hint}>Tap any photo you want to keep after all.</Text>

      <FlatList
        data={marked}
        keyExtractor={(m) => m.id}
        numColumns={COLUMNS}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: 140 }}
        ListEmptyComponent={<Text style={styles.empty}>Nothing marked for deletion yet.</Text>}
        renderItem={({ item }) => {
          const isRescued = rescuedIds.has(item.id);
          return (
            <Pressable onPress={() => toggle(item.id)} style={{ width: tileSize, height: tileSize }}>
              <Image source={{ uri: item.id }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.id} />
              {item.type === 'video' && (
                <Text style={styles.videoTag}>▶ {formatDuration(item.durationMs)}</Text>
              )}
              <View style={[styles.badge, isRescued ? styles.badgeKeep : styles.badgeDelete]}>
                <Text style={styles.badgeText}>{isRescued ? 'KEEP' : '✕'}</Text>
              </View>
              {isRescued && <View style={styles.rescuedTint} />}
            </Pressable>
          );
        }}
      />

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.deleteButton, (toDelete.length === 0 || deleting) && styles.disabled]}
          disabled={toDelete.length === 0 || deleting}
          onPress={() => onDelete(toDelete, rescued)}
        >
          <Text style={styles.deleteText}>
            {deleting ? 'Waiting for iPhone…' : `Delete ${toDelete.length} · frees ~${formatBytes(bytes)}`}
          </Text>
        </Pressable>
        <Text style={styles.footnote}>
          iPhone will ask you to confirm once. Deleted items go to Recently Deleted for 30 days.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  back: { color: '#4da3ff', fontSize: 17, width: 60 },
  title: { color: '#fff', fontSize: 17, fontWeight: '700' },
  hint: { color: '#999', textAlign: 'center', marginBottom: 10 },
  empty: { color: '#999', textAlign: 'center', marginTop: 60 },
  videoTag: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 4,
    borderRadius: 4,
    overflow: 'hidden',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDelete: { backgroundColor: '#ff4d4f' },
  badgeKeep: { backgroundColor: '#2ecc71' },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 11 },
  rescuedTint: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: 'rgba(0,0,0,0.92)',
  },
  deleteButton: {
    backgroundColor: '#ff4d4f',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  disabled: { opacity: 0.4 },
  deleteText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  footnote: { color: '#888', fontSize: 12, textAlign: 'center', marginTop: 8 },
});
