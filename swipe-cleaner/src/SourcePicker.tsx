// Choose what to review: your whole library, or one or more specific albums.
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatCount, listSmartAlbums, listUserAlbums, type AlbumInfo, type Source } from './media';

type Props = {
  visible: boolean;
  current: Source;
  onApply: (source: Source, label: string) => void;
  onClose: () => void;
};

export function SourcePicker({ visible, current, onApply, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [albums, setAlbums] = useState<AlbumInfo[] | null>(null);
  const [smart, setSmart] = useState<AlbumInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Each time the list opens, reload albums (you may have made new ones) and tick the current choice.
  const refresh = () => {
    setAlbums(null);
    setSelected(new Set(current.kind === 'albums' ? current.ids : []));
    setError(null);
    Promise.all([listUserAlbums(), listSmartAlbums()])
      .then(([user, iphone]) => {
        setAlbums(user);
        setSmart(iphone);
      })
      .catch(() => {
        setAlbums([]);
        setError('Albums need Full Access to Photos. Go to Settings › Expo Go › Photos › Full Access.');
      });
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const all = [...(albums ?? []), ...smart];
  const apply = () => {
    if (selected.size === 0) {
      onApply({ kind: 'all' }, 'All photos');
      return;
    }
    const ids = [...selected];
    const names = all.filter((a) => selected.has(a.id)).map((a) => a.title);
    const label = names.length === 1 ? names[0] : `${names.length} albums`;
    onApply({ kind: 'albums', ids }, label);
  };

  const sections = [
    { title: 'Your albums', data: albums ?? [] },
    { title: 'iPhone albums', data: smart },
  ].filter((s) => s.data.length > 0);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onShow={refresh}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 10 }]}>
        <View style={styles.header}>
          <Text style={styles.title}>What to review</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>Tick one or more albums. Tick none to review everything.</Text>

        {albums === null ? (
          <ActivityIndicator color="#fff" style={{ marginTop: 40 }} />
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={(a) => a.id}
            ListHeaderComponent={
              <>
                {error && <Text style={styles.error}>{error}</Text>}
                <Pressable style={styles.row} onPress={() => setSelected(new Set())}>
                  <Text style={[styles.rowText, styles.bold]}>All photos</Text>
                  <Check on={selected.size === 0} />
                </Pressable>
              </>
            }
            renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
            renderItem={({ item }) => (
              <Pressable style={styles.row} onPress={() => toggle(item.id)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowText}>{item.title}</Text>
                  <Text style={styles.count}>{formatCount(item.count)} items</Text>
                </View>
                <Check on={selected.has(item.id)} />
              </Pressable>
            )}
          />
        )}

        <Pressable style={styles.applyButton} onPress={apply}>
          <Text style={styles.applyText}>
            {selected.size === 0 ? 'Review all photos' : `Review ${selected.size} album${selected.size > 1 ? 's' : ''}`}
          </Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function Check({ on }: { on: boolean }) {
  return (
    <View style={[styles.check, on && styles.checkOn]}>
      {on && <Text style={styles.checkMark}>✓</Text>}
    </View>
  );
}

export const sheetStyles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#1a1a1a' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18 },
  title: { color: '#fff', fontSize: 20, fontWeight: '700' },
  link: { color: '#4da3ff', fontSize: 17 },
  hint: { color: '#999', paddingHorizontal: 18, marginBottom: 8 },
  section: {
    color: '#888',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 6,
    backgroundColor: '#1a1a1a',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#333',
  },
  rowText: { color: '#fff', fontSize: 17, flex: 1 },
  bold: { fontWeight: '700' },
  count: { color: '#888', fontSize: 13, marginTop: 2 },
  error: { color: '#ffd666', paddingHorizontal: 18, paddingVertical: 10 },
});

const styles = StyleSheet.create({
  ...sheetStyles,
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#555',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: '#4da3ff', borderColor: '#4da3ff' },
  checkMark: { color: '#fff', fontWeight: '800' },
  applyButton: {
    marginHorizontal: 16,
    marginTop: 10,
    backgroundColor: '#4da3ff',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },
  applyText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
