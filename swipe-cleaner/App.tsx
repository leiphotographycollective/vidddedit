// The main screen: asks for photo access, shows the swipe stack, and keeps score.
import { usePermissions } from 'expo-media-library';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { deleteItems, formatBytes, loadPage, oldestItemDate, type MediaItem } from './src/media';
import { MonthPicker } from './src/MonthPicker';
import { ReviewScreen } from './src/ReviewScreen';
import { loadProgress, saveDeletedCount, saveKept, saveMarked } from './src/storage';
import { PreviewCard, SwipeCard, type SwipeCardHandle, type SwipeDirection } from './src/SwipeCard';

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <PermissionGate />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

// Step 1: make sure we're allowed to see the photo library.
function PermissionGate() {
  const [permission, requestPermission] = usePermissions();

  if (!permission) {
    return <Centered><ActivityIndicator color="#fff" /></Centered>;
  }
  if (!permission.granted) {
    return (
      <Centered>
        <Text style={styles.bigText}>Swipe Cleaner needs access to your photos.</Text>
        <Text style={styles.smallText}>Everything stays on your phone. Nothing is uploaded.</Text>
        <Pressable
          style={styles.primaryButton}
          onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
        >
          <Text style={styles.primaryButtonText}>
            {permission.canAskAgain ? 'Allow access' : 'Open Settings'}
          </Text>
        </Pressable>
      </Centered>
    );
  }
  return <Cleaner limitedAccess={permission.accessPrivileges === 'limited'} />;
}

type HistoryEntry = { item: MediaItem; action: SwipeDirection };
const PAGE_SIZE = 100;

// Step 2: the actual app.
function Cleaner({ limitedAccess }: { limitedAccess: boolean }) {
  const insets = useSafeAreaInsets();

  // ----- Saved progress -----
  const [ready, setReady] = useState(false);
  const [keptIds, setKeptIds] = useState<Set<string>>(new Set());
  const [marked, setMarked] = useState<MediaItem[]>([]);
  const [deletedCount, setDeletedCount] = useState(0);

  // ----- The pile of photos still to swipe -----
  const [queue, setQueue] = useState<MediaItem[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [feedVersion, setFeedVersion] = useState(0); // bumping this restarts the pile from the top
  const [before, setBefore] = useState<number | null>(null);
  const [startLabel, setStartLabel] = useState('Newest');

  // ----- Screens and messages -----
  const [screen, setScreen] = useState<'swipe' | 'review'>('swipe');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [oldest, setOldest] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // "Refs" are values that persist between redraws without causing one. Used for bookkeeping.
  const offsetRef = useRef(0);
  const loadingRef = useRef(false);
  const sessionRef = useRef(0);
  const beforeRef = useRef<number | null>(null);
  const [loadTick, setLoadTick] = useState(0);
  const keptRef = useRef(keptIds);
  const markedRef = useRef(marked);
  keptRef.current = keptIds;
  markedRef.current = marked;
  const cardRef = useRef<SwipeCardHandle>(null);

  // Load saved progress once when the app opens.
  useEffect(() => {
    loadProgress().then((saved) => {
      setKeptIds(saved.keptIds);
      setMarked(saved.marked);
      setDeletedCount(saved.deletedCount);
      setReady(true);
    });
  }, []);

  // Save progress whenever it changes (with a short delay so we don't save on every single swipe).
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => saveKept(keptIds), 800);
    return () => clearTimeout(t);
  }, [keptIds, ready]);
  useEffect(() => {
    if (ready) saveMarked(marked);
  }, [marked, ready]);
  useEffect(() => {
    if (ready) saveDeletedCount(deletedCount);
  }, [deletedCount, ready]);

  // Hide messages after a few seconds.
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(t);
  }, [message]);

  // Start the pile again from the top (after deleting, or picking a new month).
  const restartFeed = useCallback(() => {
    sessionRef.current += 1; // any load still running for the old pile gets thrown away
    offsetRef.current = 0;
    setQueue([]);
    setExhausted(false);
    setFeedVersion((v) => v + 1);
  }, []);

  // Keep at least a handful of photos ready. Skips anything already kept or marked.
  useEffect(() => {
    if (!ready || exhausted || loadingRef.current || queue.length >= 5) return;
    loadingRef.current = true;
    const session = sessionRef.current;
    const isStale = () => session !== sessionRef.current;
    (async () => {
      const found: MediaItem[] = [];
      let reachedEnd = false;
      try {
        while (found.length < 15) {
          const page = await loadPage(beforeRef.current, offsetRef.current, PAGE_SIZE);
          if (isStale()) break;
          offsetRef.current += page.length;
          const markedIds = new Set(markedRef.current.map((m) => m.id));
          for (const item of page) {
            if (!keptRef.current.has(item.id) && !markedIds.has(item.id)) found.push(item);
          }
          if (page.length < PAGE_SIZE) {
            reachedEnd = true;
            break;
          }
        }
      } catch (e) {
        setMessage(`Couldn't load photos: ${String(e)}`);
        reachedEnd = true;
      }
      loadingRef.current = false;
      if (isStale()) {
        setLoadTick((t) => t + 1); // the pile was restarted meanwhile: load again for the new one
        return;
      }
      setQueue((q) => {
        const ids = new Set(q.map((i) => i.id));
        return [...q, ...found.filter((f) => !ids.has(f.id))];
      });
      if (reachedEnd) setExhausted(true);
    })();
  }, [ready, exhausted, queue.length, feedVersion, loadTick]);

  // ----- Actions -----
  const handleSwiped = (item: MediaItem, action: SwipeDirection) => {
    setQueue((q) => q.filter((i) => i.id !== item.id));
    setHistory((h) => [...h.slice(-199), { item, action }]);
    if (action === 'keep') {
      setKeptIds((prev) => new Set(prev).add(item.id));
    } else {
      setMarked((m) => [...m.filter((x) => x.id !== item.id), item]);
    }
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setKeptIds((prev) => {
      const next = new Set(prev);
      next.delete(last.item.id);
      return next;
    });
    setMarked((m) => m.filter((x) => x.id !== last.item.id));
    setQueue((q) => [last.item, ...q.filter((x) => x.id !== last.item.id)]);
  };

  const keepRescued = (rescued: MediaItem[]) => {
    if (rescued.length === 0) return;
    const ids = new Set(rescued.map((r) => r.id));
    setMarked((m) => m.filter((x) => !ids.has(x.id)));
    setKeptIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const deleteBatch = async (toDelete: MediaItem[], rescued: MediaItem[]) => {
    setDeleting(true);
    try {
      await deleteItems(toDelete.map((m) => m.id)); // iPhone shows its one confirmation here
      const gone = new Set(toDelete.map((m) => m.id));
      keepRescued(rescued);
      setMarked((m) => m.filter((x) => !gone.has(x.id)));
      setHistory((h) => h.filter((e) => !gone.has(e.item.id)));
      setDeletedCount((c) => c + toDelete.length);
      setScreen('swipe');
      setMessage(
        `Deleted ${toDelete.length}. To free the space now, empty Photos › Albums › Recently Deleted.`,
      );
      restartFeed();
    } catch {
      setMessage('Nothing was deleted.');
    } finally {
      setDeleting(false);
    }
  };

  const openPicker = () => {
    setPickerOpen(true);
    if (oldest === null) oldestItemDate().then(setOldest).catch(() => {});
  };

  const pickMonth = (newBefore: number | null, label: string) => {
    setPickerOpen(false);
    setBefore(newBefore);
    beforeRef.current = newBefore;
    setStartLabel(label);
    restartFeed();
  };

  // ----- Screens -----
  if (!ready) {
    return <Centered><ActivityIndicator color="#fff" /></Centered>;
  }

  if (screen === 'review') {
    return (
      <ReviewScreen
        marked={marked}
        deleting={deleting}
        onDelete={deleteBatch}
        onClose={(rescued) => {
          keepRescued(rescued);
          setScreen('swipe');
        }}
      />
    );
  }

  const current = queue[0];
  const next = queue[1];
  const reviewed = keptIds.size + marked.length + deletedCount;
  const markedBytes = marked.reduce((sum, m) => sum + m.estimatedBytes, 0);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 4, paddingBottom: insets.bottom + 8 }]}>
      {/* Counter */}
      <View style={styles.stats}>
        <Stat label="Reviewed" value={String(reviewed)} />
        <Stat label="To delete" value={String(marked.length)} color="#ff4d4f" />
        <Stat label="Frees" value={`~${formatBytes(markedBytes)}`} color="#2ecc71" />
      </View>

      {/* Start-from and Review buttons */}
      <View style={styles.toolbar}>
        <Pressable style={styles.chip} onPress={openPicker}>
          <Text style={styles.chipText}>From: {startLabel} ▾</Text>
        </Pressable>
        <Pressable
          style={[styles.chip, marked.length > 0 && styles.chipAlert]}
          onPress={() => setScreen('review')}
        >
          <Text style={styles.chipText}>Review ({marked.length})</Text>
        </Pressable>
      </View>

      {limitedAccess && (
        <Pressable onPress={() => Linking.openSettings()}>
          <Text style={styles.banner}>
            You've only shared some photos with this app. Tap to allow all photos in Settings.
          </Text>
        </Pressable>
      )}

      {/* The swipe stack */}
      <View style={styles.stack}>
        {current ? (
          <>
            {next && <PreviewCard key={`preview-${next.id}`} item={next} />}
            <SwipeCard
              key={current.id}
              ref={cardRef}
              item={current}
              onSwiped={(action) => handleSwiped(current, action)}
            />
          </>
        ) : exhausted ? (
          <Centered>
            <Text style={styles.bigText}>All done{before ? ` from ${startLabel}` : ''}.</Text>
            <Text style={styles.smallText}>
              {marked.length > 0 ? `Tap Review to delete ${marked.length} items.` : 'Nothing left to swipe.'}
            </Text>
          </Centered>
        ) : (
          <Centered><ActivityIndicator color="#fff" /></Centered>
        )}
      </View>

      {/* Bottom buttons (you can tap these instead of swiping) */}
      <View style={styles.actions}>
        <RoundButton label="Delete" color="#ff4d4f" disabled={!current} onPress={() => cardRef.current?.swipe('delete')} />
        <RoundButton label="Undo" color="#aaa" small disabled={history.length === 0} onPress={undo} />
        <RoundButton label="Keep" color="#2ecc71" disabled={!current} onPress={() => cardRef.current?.swipe('keep')} />
      </View>

      {message && <Text style={[styles.toast, { bottom: insets.bottom + 110 }]}>{message}</Text>}

      <MonthPicker visible={pickerOpen} oldest={oldest} onPick={pickMonth} onClose={() => setPickerOpen(false)} />
    </View>
  );
}

// ----- Small building blocks -----
function Centered({ children }: { children: React.ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

function Stat({ label, value, color = '#fff' }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function RoundButton(props: {
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  small?: boolean;
}) {
  const size = props.small ? 58 : 74;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      style={[
        styles.round,
        { width: size, height: size, borderRadius: size / 2, borderColor: props.color },
        props.disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.roundText, { color: props.color }]}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#000',
  },
  bigText: { color: '#fff', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  smallText: { color: '#aaa', fontSize: 15, textAlign: 'center', marginTop: 8 },
  primaryButton: {
    marginTop: 24,
    backgroundColor: '#4da3ff',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 12,
  },
  primaryButtonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  stats: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 6 },
  stat: { alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '800' },
  statLabel: { color: '#888', fontSize: 12, marginTop: 2 },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chip: { backgroundColor: '#222', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 },
  chipAlert: { backgroundColor: '#5a1d1e' },
  chipText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  banner: {
    color: '#ffd666',
    backgroundColor: '#3a2f0b',
    marginHorizontal: 14,
    marginBottom: 6,
    padding: 10,
    borderRadius: 10,
    fontSize: 13,
  },
  stack: { flex: 1, marginHorizontal: 10, marginVertical: 6 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingTop: 10,
  },
  round: { borderWidth: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111' },
  roundText: { fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.3 },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    color: '#fff',
    backgroundColor: 'rgba(40,40,40,0.95)',
    padding: 12,
    borderRadius: 12,
    textAlign: 'center',
    overflow: 'hidden',
  },
});
