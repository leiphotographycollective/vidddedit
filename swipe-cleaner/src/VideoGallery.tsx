// Scrollable grid of the videos still waiting to be reviewed. Tap one to jump straight to it.
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatBytes, formatCount, formatDuration, type MediaItem } from './media';

type Props = {
  videos: MediaItem[];
  onPick: (item: MediaItem) => void;
  onClose: () => void;
};

const COLUMNS = 3;
const GAP = 3;

export function VideoGallery({ videos, onPick, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = (width - GAP * (COLUMNS - 1)) / COLUMNS;
  // "Biggest first" puts the videos that free the most space at the top.
  const [sort, setSort] = useState<'newest' | 'biggest'>('newest');

  const sorted = useMemo(
    () =>
      [...videos].sort((a, b) =>
        sort === 'biggest' ? b.estimatedBytes - a.estimatedBytes : (b.createdAt ?? 0) - (a.createdAt ?? 0),
      ),
    [videos, sort],
  );
  const totalBytes = videos.reduce((sum, v) => sum + v.estimatedBytes, 0);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Videos ({formatCount(videos.length)})</Text>
        <View style={{ width: 60 }} />
      </View>
      <Text style={styles.hint}>
        Not yet reviewed · about {formatBytes(totalBytes)} in total. Tap one to review it.
      </Text>

      <View style={styles.sortRow}>
        {(['newest', 'biggest'] as const).map((option) => (
          <Pressable
            key={option}
            style={[styles.sortChip, sort === option && styles.sortChipOn]}
            onPress={() => setSort(option)}
          >
            <Text style={styles.sortText}>{option === 'newest' ? 'Newest first' : 'Biggest first'}</Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={sorted}
        keyExtractor={(v) => v.id}
        numColumns={COLUMNS}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: insets.bottom + 20 }}
        ListEmptyComponent={<Text style={styles.empty}>No videos left to review here.</Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => onPick(item)} style={{ width: tileSize, height: tileSize }}>
            <Image
              source={{ uri: item.id }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              recyclingKey={item.id}
            />
            <View style={styles.infoBar}>
              <Text style={styles.infoText}>▶ {formatDuration(item.durationMs)}</Text>
              <Text style={styles.infoText}>~{formatBytes(item.estimatedBytes)}</Text>
            </View>
          </Pressable>
        )}
      />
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
  hint: { color: '#999', textAlign: 'center', paddingHorizontal: 16 },
  sortRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 10 },
  sortChip: { backgroundColor: '#222', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  sortChipOn: { backgroundColor: '#4da3ff' },
  sortText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  empty: { color: '#999', textAlign: 'center', marginTop: 60 },
  infoBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 5,
    paddingVertical: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  infoText: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
