// "Add to album" list. Picking an album files the current photo there (in the Photos app) and keeps it.
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatCount, listUserAlbums, type AlbumInfo } from './media';
import { sheetStyles as styles } from './SourcePicker';

type Props = {
  visible: boolean;
  title?: string;
  hint?: string;
  onPick: (album: { id: string; title: string }) => void;
  onCreate: (name: string) => void;
  onClose: () => void;
};

export function AlbumSheet({ visible, title = 'Add to album', hint, onPick, onCreate, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [albums, setAlbums] = useState<AlbumInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    setAlbums(null);
    setError(null);
    listUserAlbums()
      .then(setAlbums)
      .catch(() => {
        setAlbums([]);
        setError('Albums need Full Access to Photos. Go to Settings › Expo Go › Photos › Full Access.');
      });
  };

  const askForName = () =>
    Alert.prompt('New album', 'It will appear in the Photos app.', (name) => {
      const trimmed = name?.trim();
      if (trimmed) onCreate(trimmed);
    });

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onShow={refresh}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>{hint ?? 'The photo is added to the album and counted as kept.'}</Text>

        {albums === null ? (
          <ActivityIndicator color="#fff" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={albums}
            keyExtractor={(a) => a.id}
            ListHeaderComponent={
              <>
                {error && <Text style={styles.error}>{error}</Text>}
                <Pressable style={styles.row} onPress={askForName}>
                  <Text style={[styles.rowText, styles.bold, { color: '#4da3ff' }]}>＋ New album…</Text>
                </Pressable>
              </>
            }
            renderItem={({ item }) => (
              <Pressable style={styles.row} onPress={() => onPick({ id: item.id, title: item.title })}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowText}>{item.title}</Text>
                  <Text style={styles.count}>{formatCount(item.count)} items</Text>
                </View>
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}
