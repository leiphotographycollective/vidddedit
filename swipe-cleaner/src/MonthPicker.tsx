// A pop-up list of months. Picking one starts the swiping from that month and works backwards.
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = {
  visible: boolean;
  oldest: number | null; // date of the oldest photo, in milliseconds
  onPick: (before: number | null, label: string) => void; // null = newest (no limit)
  onClose: () => void;
};

type MonthRow = { label: string; before: number };

function buildMonths(oldest: number | null): MonthRow[] {
  const now = new Date();
  const start = oldest ? new Date(oldest) : new Date(now.getFullYear() - 5, 0, 1);
  const rows: MonthRow[] = [];
  let year = now.getFullYear();
  let month = now.getMonth();
  while (year > start.getFullYear() || (year === start.getFullYear() && month >= start.getMonth())) {
    // "before" = the first moment of the NEXT month, so everything in this month is included.
    const before = new Date(year, month + 1, 1).getTime();
    const label = new Date(year, month, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    rows.push({ label, before });
    month -= 1;
    if (month < 0) {
      month = 11;
      year -= 1;
    }
  }
  return rows;
}

export function MonthPicker({ visible, oldest, onPick, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const months = buildMonths(oldest);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Start from…</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.close}>Close</Text>
          </Pressable>
        </View>
        <FlatList
          data={months}
          keyExtractor={(m) => String(m.before)}
          ListHeaderComponent={
            <Pressable style={styles.row} onPress={() => onPick(null, 'Newest')}>
              <Text style={[styles.rowText, styles.newest]}>Newest (everything)</Text>
            </Pressable>
          }
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => onPick(item.before, item.label)}>
              <Text style={styles.rowText}>{item.label}</Text>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#1a1a1a' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
  },
  title: { color: '#fff', fontSize: 20, fontWeight: '700' },
  close: { color: '#4da3ff', fontSize: 17 },
  row: {
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#333',
  },
  rowText: { color: '#fff', fontSize: 17 },
  newest: { fontWeight: '700' },
});
