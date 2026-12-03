// The main screen: asks for photo access, shows the swipe stack, and keeps score.
import { usePermissions } from 'expo-media-library';
import { StatusBar } from 'expo-status-bar';
import type { Directory } from 'expo-file-system';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlbumSheet } from './src/AlbumSheet';
import {
  addToAlbum,
  addToNamedAlbum,
  createAlbumWith,
  dayKey,
  deleteItems,
  formatBytes,
  formatCount,
  formatDay,
  loadAlbumMembership,
  loadAllItems,
  oldestDate,
  pickFilesFolder,
  removeFromAlbum,
  saveToFolder,
  shareItem,
  type MediaItem,
  type Source,
} from './src/media';
import { MonthPicker } from './src/MonthPicker';
import { ReviewScreen } from './src/ReviewScreen';
import { SourcePicker } from './src/SourcePicker';
import { VideoGallery } from './src/VideoGallery';
import {
  loadChoices,
  loadDayLabels,
  loadHideInAlbum,
  loadProgress,
  saveDayLabels,
  saveDeletedCount,
  saveHideInAlbum,
  saveKept,
  saveLastAlbum,
  saveMarked,
  saveSource,
} from './src/storage';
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


type AlbumRef = { id: string; title: string };
type HistoryEntry = {
  item: MediaItem;
  action: SwipeDirection | 'album';
  albumId?: string;
  albumTitle?: string;
};

// Step 2: the actual app.
function Cleaner({ limitedAccess }: { limitedAccess: boolean }) {
  const insets = useSafeAreaInsets();

  // ----- Saved progress -----
  const [ready, setReady] = useState(false);
  const [keptIds, setKeptIds] = useState<Set<string>>(new Set());
  const [marked, setMarked] = useState<MediaItem[]>([]);
  const [deletedCount, setDeletedCount] = useState(0);
  const [source, setSource] = useState<Source>({ kind: 'all' });
  const [sourceLabel, setSourceLabel] = useState('All photos');
  const [lastAlbum, setLastAlbum] = useState<AlbumRef | null>(null);
  const [dayLabels, setDayLabels] = useState<Record<string, string>>({});
  const [hideInAlbum, setHideInAlbum] = useState(false);

  // Which albums each photo is already in (null = still checking).
  const [membership, setMembership] = useState<Map<string, string[]> | null>(null);
  // "Label as you go": every photo you keep is also added to this album. Off when null.
  const [labelMode, setLabelMode] = useState<{ title: string } | null>(null);
  const [labelSheetOpen, setLabelSheetOpen] = useState(false);
  const labelQueueRef = useRef<Promise<void>>(Promise.resolve());

  // ----- Everything in the chosen albums, and where we are in it -----
  const [allItems, setAllItems] = useState<MediaItem[] | null>(null); // null = still loading
  const [reloadKey, setReloadKey] = useState(0);
  const [before, setBefore] = useState<number | null>(null);
  const [startLabel, setStartLabel] = useState('Newest');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  // Skipped items go to the back of the pile for this session (in the order you skipped them).
  const [skipped, setSkipped] = useState<string[]>([]);
  // A photo/video to show next, ahead of the normal order (from the Videos gallery, or after Undo).
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [backToVideos, setBackToVideos] = useState(false);

  // ----- Screens, pop-ups and messages -----
  const [screen, setScreen] = useState<'swipe' | 'review' | 'videos'>('swipe');
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);
  const [albumSheetOpen, setAlbumSheetOpen] = useState(false);
  const [filesFolder, setFilesFolder] = useState<Directory | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const cardRef = useRef<SwipeCardHandle>(null);
  // Set just before the card flies away after being added to an album, so Undo knows which album.
  const pendingAlbumRef = useRef<{ itemId: string; albumId: string; albumTitle: string } | null>(null);

  // Load saved progress and choices once when the app opens.
  useEffect(() => {
    Promise.all([loadProgress(), loadChoices(), loadDayLabels(), loadHideInAlbum()]).then(
      ([saved, choices, labels, hide]) => {
      setKeptIds(saved.keptIds);
      setMarked(saved.marked);
      setDeletedCount(saved.deletedCount);
      setSource(choices.source);
      setSourceLabel(choices.sourceLabel);
      setLastAlbum(choices.lastAlbum);
      setDayLabels(labels);
      setHideInAlbum(hide);
      setReady(true);
      },
    );
  }, []);

  // Check which albums each photo is in (in the background, once the app has opened).
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    loadAlbumMembership()
      .then((m) => !cancelled && setMembership(m))
      .catch(() => !cancelled && setMembership(new Map())); // e.g. only Limited access
    return () => {
      cancelled = true;
    };
  }, [ready]);

  // Keep our "which albums is it in" list up to date when we add or remove photos.
  const noteAdded = (itemIds: string[], title: string) =>
    setMembership((prev) => {
      if (!prev) return prev;
      const next = new Map(prev);
      for (const id of itemIds) {
        const list = next.get(id) ?? [];
        if (!list.includes(title)) next.set(id, [...list, title]);
      }
      return next;
    });
  const noteRemoved = (itemId: string, title: string) =>
    setMembership((prev) => {
      if (!prev) return prev;
      const next = new Map(prev);
      const list = (next.get(itemId) ?? []).filter((t) => t !== title);
      if (list.length > 0) next.set(itemId, list);
      else next.delete(itemId);
      return next;
    });

  // Save progress whenever it changes (kept list after a short pause, so we don't save on every swipe).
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

  // Load the list of photos for the chosen albums (again whenever the choice changes).
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setAllItems(null);
    loadAllItems(source)
      .then((items) => !cancelled && setAllItems(items))
      .catch((e) => {
        if (cancelled) return;
        setAllItems([]);
        setMessage(`Couldn't load photos: ${String(e)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, source, reloadKey]);

  // Hide messages after a few seconds.
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(t);
  }, [message]);

  // ----- Counting -----
  // "Remaining" = in the chosen albums (and month), not yet kept or marked. Newest first.
  const markedIds = useMemo(() => new Set(marked.map((m) => m.id)), [marked]);
  const remaining = useMemo(() => {
    const hiding = hideInAlbum && membership !== null;
    const open = (allItems ?? []).filter(
      (i) =>
        !keptIds.has(i.id) &&
        !markedIds.has(i.id) &&
        (before === null || (i.createdAt ?? 0) < before) &&
        !(hiding && membership.has(i.id)),
    );
    // Order: pinned item first, then normal (newest first), then skipped ones at the back.
    const skippedSet = new Set(skipped);
    const byId = new Map(open.map((i) => [i.id, i]));
    const later = skipped.map((id) => byId.get(id)).filter((i): i is MediaItem => !!i);
    const ordered = [...open.filter((i) => !skippedSet.has(i.id)), ...later];
    const pinned = pinnedId ? byId.get(pinnedId) : undefined;
    return pinned ? [pinned, ...ordered.filter((i) => i.id !== pinned.id)] : ordered;
  }, [allItems, keptIds, markedIds, before, skipped, pinnedId, hideInAlbum, membership]);
  // While hiding album photos, wait until we know which ones are in albums.
  const listLoading = allItems === null || (hideInAlbum && membership === null);
  const remainingVideos = useMemo(() => remaining.filter((i) => i.type === 'video'), [remaining]);
  const total = allItems?.length ?? 0;
  const scopeTotal = useMemo(
    () => (before === null ? total : (allItems ?? []).filter((i) => (i.createdAt ?? 0) < before).length),
    [allItems, before, total],
  );
  const oldest = useMemo(() => (allItems ? oldestDate(allItems) : null), [allItems]);
  const current = remaining[0];
  const next = remaining[1];

  // ----- Swiping -----
  const handleSwiped = (item: MediaItem, action: SwipeDirection) => {
    const pending = pendingAlbumRef.current;
    pendingAlbumRef.current = null;
    const viaAlbum = pending?.itemId === item.id ? pending : null;
    setHistory((h) => [
      ...h.slice(-199),
      viaAlbum
        ? { item, action: 'album', albumId: viaAlbum.albumId, albumTitle: viaAlbum.albumTitle }
        : { item, action },
    ]);
    if (action === 'keep') {
      setKeptIds((prev) => new Set(prev).add(item.id));
      if (labelMode && !viaAlbum) labelKept(item, labelMode.title);
    } else if (action === 'delete') {
      setMarked((m) => [...m.filter((x) => x.id !== item.id), item]);
    }
    // Skipped: move to the back. Kept/deleted: no longer skipped.
    setSkipped((s) => [...s.filter((id) => id !== item.id), ...(action === 'skip' ? [item.id] : [])]);
    if (item.id === pinnedId) {
      setPinnedId(null);
      // Picked from the Videos gallery: go back there to choose the next one.
      if (backToVideos) {
        setBackToVideos(false);
        setScreen('videos');
      }
    }
  };

  // Undo: put the last photo back on top. If it was added to an album, take it out again.
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setKeptIds((prev) => {
      const n = new Set(prev);
      n.delete(last.item.id);
      return n;
    });
    setMarked((m) => m.filter((x) => x.id !== last.item.id));
    setSkipped((s) => s.filter((id) => id !== last.item.id));
    setPinnedId(last.item.id); // show it again straight away
    setBackToVideos(false);
    if (last.action === 'album' && last.albumId) {
      const { albumId, albumTitle, item } = last;
      removeFromAlbum(albumId, item.id)
        .then(() => albumTitle && noteRemoved(item.id, albumTitle))
        .catch(() => setMessage("Couldn't remove it from the album. You can remove it in the Photos app."));
    }
  };

  // ----- Albums -----
  const fileIntoAlbum = async (album: AlbumRef, create = false) => {
    if (!current || busy) return;
    const item = current;
    setAlbumSheetOpen(false);
    setBusy(true);
    try {
      const target = create ? await createAlbumWith(album.title, item.id) : album;
      if (!create) await addToAlbum(album.id, item.id);
      const ref = { id: target.id, title: target.title };
      setLastAlbum(ref);
      saveLastAlbum(ref);
      setMessage(`Added to "${ref.title}"`);
      noteAdded([item.id], ref.title);
      pendingAlbumRef.current = { itemId: item.id, albumId: ref.id, albumTitle: ref.title };
      cardRef.current?.swipe('keep'); // fly away and count as kept
    } catch {
      setMessage("Couldn't add to that album. Check Photos access is set to Full Access.");
    } finally {
      setBusy(false);
    }
  };

  // ----- Label as you go -----
  // Adds a kept photo to the label's album. Runs one at a time, so a new album isn't made twice.
  const labelKept = (item: MediaItem, title: string) => {
    labelQueueRef.current = labelQueueRef.current.then(async () => {
      try {
        const ref = await addToNamedAlbum(title, [item.id]);
        noteAdded([item.id], ref.title);
        // Let Undo know it was added to an album, so Undo takes it back out.
        setHistory((h) =>
          h.map((e) =>
            e.item.id === item.id && e.action === 'keep'
              ? { ...e, action: 'album', albumId: ref.id, albumTitle: ref.title }
              : e,
          ),
        );
      } catch {
        setMessage(`Couldn't add to "${title}". Check Photos access is set to Full Access.`);
      }
    });
  };

  // ----- Naming days -----
  const nameDay = (item: MediaItem) => {
    const key = dayKey(item.createdAt);
    const sameDay = (allItems ?? []).filter((i) => dayKey(i.createdAt) === key && !markedIds.has(i.id));
    const save = (raw: string | undefined, makeAlbum: boolean) => {
      const name = (raw ?? '').trim();
      setDayLabels((prev) => {
        const next = { ...prev };
        if (name) next[key] = name;
        else delete next[key];
        saveDayLabels(next);
        return next;
      });
      if (!name || !makeAlbum) return;
      setBusy(true);
      addToNamedAlbum(
        name,
        sameDay.map((i) => i.id),
      )
        .then((ref) => {
          noteAdded(
            sameDay.map((i) => i.id),
            ref.title,
          );
          setMessage(`Added ${sameDay.length} items from that day to "${ref.title}".`);
        })
        .catch(() => setMessage("Couldn't make the album. Check Photos access is set to Full Access."))
        .finally(() => setBusy(false));
    };
    Alert.prompt(
      'Name this day',
      `${formatDay(item.createdAt)} · ${sameDay.length} items. Leave blank to remove the name.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save name', onPress: (v?: string) => save(v, false) },
        { text: 'Save + put whole day in an album', onPress: (v?: string) => save(v, true) },
      ],
      'plain-text',
      dayLabels[key] ?? '',
    );
  };

  const toggleHideInAlbum = () => {
    setHideInAlbum((h) => {
      saveHideInAlbum(!h);
      return !h;
    });
  };

  // ----- Files / iCloud Drive -----
  const chooseFolder = async (): Promise<Directory | null> => {
    try {
      const folder = await pickFilesFolder();
      setFilesFolder(folder);
      return folder;
    } catch {
      return null; // you tapped Cancel
    }
  };

  const saveCurrentToFiles = async () => {
    if (!current || busy) return;
    const item = current;
    const folder = filesFolder ?? (await chooseFolder());
    if (!folder) return;
    setBusy(true);
    try {
      const name = await saveToFolder(folder, item.id);
      setMessage(`Saved ${name} to "${folder.name}". Swipe left if you no longer need it on your phone.`);
    } catch {
      Alert.alert(
        "Couldn't save directly",
        'Use the iPhone share sheet instead? Choose "Save to Files" there.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open share sheet', onPress: () => shareItem(item.id).catch(() => {}) },
        ],
      );
    } finally {
      setBusy(false);
    }
  };

  // ----- Deleting -----
  const keepRescued = (rescued: MediaItem[]) => {
    if (rescued.length === 0) return;
    const ids = new Set(rescued.map((r) => r.id));
    setMarked((m) => m.filter((x) => !ids.has(x.id)));
    setKeptIds((prev) => {
      const n = new Set(prev);
      ids.forEach((id) => n.add(id));
      return n;
    });
  };

  const deleteBatch = async (toDelete: MediaItem[], rescued: MediaItem[]) => {
    setDeleting(true);
    try {
      await deleteItems(toDelete.map((m) => m.id)); // iPhone shows its one confirmation here
      const gone = new Set(toDelete.map((m) => m.id));
      keepRescued(rescued);
      setMarked((m) => m.filter((x) => !gone.has(x.id)));
      setAllItems((all) => all?.filter((x) => !gone.has(x.id)) ?? null);
      setHistory((h) => h.filter((e) => !gone.has(e.item.id)));
      setDeletedCount((c) => c + toDelete.length);
      setScreen('swipe');
      setMessage(`Deleted ${toDelete.length}. To free the space now, empty Photos › Albums › Recently Deleted.`);
    } catch {
      setMessage('Nothing was deleted.');
    } finally {
      setDeleting(false);
    }
  };

  // ----- Choosing what to review -----
  const applySource = (newSource: Source, label: string) => {
    setSourcePickerOpen(false);
    setSource(newSource);
    setSourceLabel(label);
    saveSource(newSource, label);
    setBefore(null);
    setStartLabel('Newest');
    setReloadKey((k) => k + 1);
  };

  const pickMonth = (newBefore: number | null, label: string) => {
    setMonthPickerOpen(false);
    setBefore(newBefore);
    setStartLabel(label);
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

  if (screen === 'videos') {
    return (
      <VideoGallery
        videos={remainingVideos}
        onPick={(item) => {
          setPinnedId(item.id);
          setBackToVideos(true);
          setScreen('swipe');
        }}
        onClose={() => setScreen('swipe')}
      />
    );
  }

  const reviewed = keptIds.size + marked.length + deletedCount;
  const markedBytes = marked.reduce((sum, m) => sum + m.estimatedBytes, 0);
  const progress = scopeTotal > 0 ? 1 - remaining.length / scopeTotal : 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 4, paddingBottom: insets.bottom + 8 }]}>
      {/* Progress: how many left out of the total */}
      <View style={styles.progressBox}>
        <Text style={styles.progressText}>
          {allItems === null ? (
            'Counting photos…'
          ) : (
            <>
              <Text style={styles.progressBig}>{formatCount(remaining.length)}</Text> left to review
              {before !== null ? ` (${startLabel} and older)` : ''}
              {hideInAlbum ? ', not in albums' : ''} ·{' '}
              <Text style={styles.progressBig}>{formatCount(total)}</Text> total in {sourceLabel}
            </>
          )}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>

      {/* Counter */}
      <View style={styles.stats}>
        <Stat label="Reviewed" value={formatCount(reviewed)} />
        <Stat label="To delete" value={formatCount(marked.length)} color="#ff4d4f" />
        <Stat label="Frees" value={`~${formatBytes(markedBytes)}`} color="#2ecc71" />
      </View>

      {/* What to review, which month, and the Review screen */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.toolbarScroll}
        contentContainerStyle={styles.toolbar}
      >
        <Chip label={`${sourceLabel} ▾`} onPress={() => setSourcePickerOpen(true)} />
        <Chip label={`From: ${startLabel} ▾`} onPress={() => setMonthPickerOpen(true)} />
        <Chip
          label={hideInAlbum ? '✓ Hiding album photos' : 'Hide album photos'}
          active={hideInAlbum}
          onPress={toggleHideInAlbum}
        />
        <Chip label={`▶ Videos (${formatCount(remainingVideos.length)})`} onPress={() => setScreen('videos')} />
        <Chip
          label={`Review (${marked.length})`}
          alert={marked.length > 0}
          onPress={() => setScreen('review')}
        />
      </ScrollView>

      {limitedAccess && (
        <Pressable onPress={() => Linking.openSettings()}>
          <Text style={styles.banner}>
            Only some photos are shared with this app, and albums won't work. Tap, then choose Photos › Full Access.
          </Text>
        </Pressable>
      )}

      {/* The swipe stack */}
      <View style={styles.stack}>
        {listLoading ? (
          <Centered><ActivityIndicator color="#fff" /></Centered>
        ) : current ? (
          <>
            {next && <PreviewCard key={`preview-${next.id}`} item={next} />}
            <SwipeCard
              key={current.id}
              ref={cardRef}
              item={current}
              onSwiped={(action) => handleSwiped(current, action)}
              albums={membership ? (membership.get(current.id) ?? []) : null}
              dayText={`${formatDay(current.createdAt)}${
                dayLabels[dayKey(current.createdAt)] ? ` · ${dayLabels[dayKey(current.createdAt)]}` : ''
              }`}
              onDayPress={() => nameDay(current)}
            />
          </>
        ) : (
          <Centered>
            <Text style={styles.bigText}>All done in {sourceLabel}.</Text>
            <Text style={styles.smallText}>
              {marked.length > 0 ? `Tap Review to delete ${marked.length} items.` : 'Nothing left to swipe.'}
            </Text>
          </Centered>
        )}
      </View>

      {/* Organise: albums and Files */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.toolbarScroll}
        contentContainerStyle={styles.organiseRow}
      >
        <Chip
          label={labelMode ? `Labelling: ${labelMode.title}  ✕` : 'Label as you go'}
          active={!!labelMode}
          onPress={() => (labelMode ? setLabelMode(null) : setLabelSheetOpen(true))}
        />
        <Chip label="＋ Album" onPress={() => setAlbumSheetOpen(true)} disabled={!current || busy} />
        {lastAlbum && (
          <Chip
            label={`＋ ${lastAlbum.title}`}
            onPress={() => fileIntoAlbum(lastAlbum)}
            disabled={!current || busy}
          />
        )}
        <Chip
          label={filesFolder ? `Save to ${filesFolder.name}` : 'Save to Files'}
          onPress={saveCurrentToFiles}
          onLongPress={chooseFolder}
          disabled={!current || busy}
        />
      </ScrollView>

      {/* Main buttons (you can tap these instead of swiping) */}
      <View style={styles.actions}>
        <RoundButton label="Delete" color="#ff4d4f" disabled={!current || busy} onPress={() => cardRef.current?.swipe('delete')} />
        <RoundButton label="↶ Undo" color="#ffd666" disabled={history.length === 0} onPress={undo} />
        <RoundButton label="Skip ↑" color="#4da3ff" disabled={!current || busy} onPress={() => cardRef.current?.swipe('skip')} />
        <RoundButton label="Keep" color="#2ecc71" disabled={!current || busy} onPress={() => cardRef.current?.swipe('keep')} />
      </View>

      {message && <Text style={[styles.toast, { bottom: insets.bottom + 150 }]}>{message}</Text>}

      <MonthPicker
        visible={monthPickerOpen}
        oldest={oldest}
        onPick={pickMonth}
        onClose={() => setMonthPickerOpen(false)}
      />
      <SourcePicker
        visible={sourcePickerOpen}
        current={source}
        onApply={applySource}
        onClose={() => setSourcePickerOpen(false)}
      />
      <AlbumSheet
        visible={albumSheetOpen}
        onPick={(album) => fileIntoAlbum(album)}
        onCreate={(name) => fileIntoAlbum({ id: '', title: name }, true)}
        onClose={() => setAlbumSheetOpen(false)}
      />
      <AlbumSheet
        visible={labelSheetOpen}
        title="Label as you go"
        hint="Pick or name a label, e.g. 'Smith shoot · BTS'. Every photo you keep goes into that album until you tap the label again to stop."
        onPick={(album) => {
          setLabelSheetOpen(false);
          setLabelMode({ title: album.title });
        }}
        onCreate={(name) => {
          setLabelSheetOpen(false);
          setLabelMode({ title: name }); // the album is made when you keep the first photo
        }}
        onClose={() => setLabelSheetOpen(false)}
      />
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

function Chip(props: {
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  alert?: boolean;
  active?: boolean;
}) {
  return (
    <Pressable
      style={[
        styles.chip,
        props.alert && styles.chipAlert,
        props.active && styles.chipActive,
        props.disabled && styles.disabled,
      ]}
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      disabled={props.disabled}
    >
      <Text style={styles.chipText} numberOfLines={1}>
        {props.label}
      </Text>
    </Pressable>
  );
}

function RoundButton(props: {
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  small?: boolean;
}) {
  const size = props.small ? 56 : 68;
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
  progressBox: { paddingHorizontal: 14, paddingTop: 2, paddingBottom: 6 },
  progressText: { color: '#aaa', fontSize: 13, textAlign: 'center' },
  progressBig: { color: '#fff', fontWeight: '800', fontSize: 15 },
  progressTrack: { height: 4, backgroundColor: '#222', borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: '#4da3ff' },
  stats: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 4 },
  stat: { alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { color: '#888', fontSize: 12, marginTop: 2 },
  toolbarScroll: { flexGrow: 0 },
  toolbar: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  organiseRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 6 },
  chip: {
    flexShrink: 1,
    backgroundColor: '#222',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  chipAlert: { backgroundColor: '#5a1d1e' },
  chipActive: { backgroundColor: '#1f4e85' },
  chipText: { color: '#fff', fontSize: 13, fontWeight: '600' },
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
  roundText: { fontSize: 13, fontWeight: '800' },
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
