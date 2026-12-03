// One full-screen card you can drag left (delete), right (keep) or up (skip for now).
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useImperativeHandle, useState, type Ref } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { formatDuration, type MediaItem } from './media';

export type SwipeDirection = 'keep' | 'delete' | 'skip';
export type SwipeCardHandle = { swipe: (direction: SwipeDirection) => void };

type Props = {
  item: MediaItem;
  onSwiped: (direction: SwipeDirection) => void;
  ref?: Ref<SwipeCardHandle>;
  albums: string[] | null; // albums this photo is already in (null = still checking)
  dayText: string; // e.g. "Sat 12 Oct 2026 · Smith wedding"
  onDayPress: () => void; // tap the date to name that day
};

export function SwipeCard({ item, onSwiped, ref, albums, dayText, onDayPress }: Props) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  // How far the card has been dragged sideways. A "shared value" lives on the animation
  // thread, so the card follows your finger smoothly without waiting on the rest of the app.
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const threshold = screenWidth * 0.28; // drag past ~a quarter of the screen to count as a swipe
  const upThreshold = screenHeight * 0.18;

  const flyAway = (direction: SwipeDirection) => {
    'worklet';
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(onSwiped, direction);
    };
    if (direction === 'skip') {
      translateY.set(withTiming(-screenHeight * 1.2, { duration: 220 }, done));
      return;
    }
    const target = (direction === 'keep' ? 1 : -1) * screenWidth * 1.5;
    translateX.set(withTiming(target, { duration: 220 }, done));
  };

  // Lets the Keep / Delete / Skip buttons trigger the same fly-away animation.
  useImperativeHandle(ref, () => ({ swipe: (direction) => flyAway(direction) }));

  const pan = usePanGesture({
    // Ignore tiny movements so taps still work (e.g. to play a video).
    activeOffsetX: [-12, 12],
    activeOffsetY: [-12, 12],
    onUpdate: (e) => {
      'worklet';
      translateX.set(e.translationX);
      translateY.set(Math.min(0, e.translationY)); // only follows your finger upwards
    },
    onDeactivate: (e) => {
      'worklet';
      // Mostly upwards and far enough (or a quick flick up) = skip.
      const mostlyUp = -e.translationY > Math.abs(e.translationX);
      if (mostlyUp && (-e.translationY > upThreshold || e.velocityY < -900)) {
        flyAway('skip');
        return;
      }
      translateY.set(withSpring(0));
      const fastFlick = Math.abs(e.velocityX) > 900;
      if (Math.abs(e.translationX) > threshold || fastFlick) {
        const goingRight = Math.abs(e.translationX) > threshold ? e.translationX > 0 : e.velocityX > 0;
        flyAway(goingRight ? 'keep' : 'delete');
      } else {
        translateX.set(withSpring(0)); // not far enough: snap back to the middle
      }
    },
  });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.get() },
      { translateY: translateY.get() },
      { rotate: `${interpolate(translateX.get(), [-screenWidth, screenWidth], [-12, 12])}deg` },
    ],
  }));
  const keepLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.get(), [0, threshold], [0, 1], 'clamp'),
  }));
  const deleteLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.get(), [-threshold, 0], [1, 0], 'clamp'),
  }));
  const skipLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [-upThreshold, 0], [1, 0], 'clamp'),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, cardStyle]}>
        {item.type === 'video' ? <VideoContent item={item} /> : <PhotoContent item={item} />}

        {/* Which albums it's already in */}
        <View style={styles.albumPill} pointerEvents="none">
          <Text style={styles.pillText} numberOfLines={2}>
            {albums === null
              ? 'Checking albums…'
              : albums.length === 0
                ? 'Not in any album'
                : `In: ${albums.join(', ')}`}
          </Text>
        </View>

        {/* Date (and day name). Tap to name the day. */}
        <Pressable style={styles.dayPill} onPress={onDayPress} hitSlop={8}>
          <Text style={styles.pillText} numberOfLines={1}>
            {dayText} ✎
          </Text>
        </Pressable>

        <Animated.View style={[styles.stamp, styles.keepStamp, keepLabelStyle]} pointerEvents="none">
          <Text style={[styles.stampText, { color: '#2ecc71' }]}>KEEP</Text>
        </Animated.View>
        <Animated.View style={[styles.stamp, styles.deleteStamp, deleteLabelStyle]} pointerEvents="none">
          <Text style={[styles.stampText, { color: '#ff4d4f' }]}>DELETE</Text>
        </Animated.View>
        <Animated.View style={[styles.stamp, styles.skipStamp, skipLabelStyle]} pointerEvents="none">
          <Text style={[styles.stampText, { color: '#4da3ff' }]}>LATER</Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

// A static, non-draggable copy shown underneath, so the next photo is already loaded.
export function PreviewCard({ item }: { item: MediaItem }) {
  return (
    <View style={[styles.card, styles.preview]} pointerEvents="none">
      <Image source={{ uri: item.id }} style={StyleSheet.absoluteFill} contentFit="contain" />
    </View>
  );
}

function PhotoContent({ item }: { item: MediaItem }) {
  return (
    <Image
      source={{ uri: item.id }}
      style={StyleSheet.absoluteFill}
      contentFit="contain"
      transition={120}
    />
  );
}

// Videos show a still frame first. Tapping loads the real video and plays it.
function VideoContent({ item }: { item: MediaItem }) {
  const [started, setStarted] = useState(false);
  if (started) return <VideoPlayer item={item} />;
  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={() => setStarted(true)}>
      <Image source={{ uri: item.id }} style={StyleSheet.absoluteFill} contentFit="contain" />
      <View style={styles.playBadge}>
        <Text style={styles.playIcon}>▶</Text>
        <Text style={styles.playText}>Tap to play · {formatDuration(item.durationMs)}</Text>
      </View>
    </Pressable>
  );
}

function VideoPlayer({ item }: { item: MediaItem }) {
  // The "ph://..." ID works directly as a video source on iPhone.
  const player = useVideoPlayer(item.id, (p) => {
    p.loop = true;
    p.play();
  });
  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      onPress={() => (player.playing ? player.pause() : player.play())}
    >
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: '#111',
    borderRadius: 18,
    overflow: 'hidden',
  },
  preview: {
    transform: [{ scale: 0.94 }],
    opacity: 0.6,
  },
  stamp: {
    position: 'absolute',
    top: 80,
    borderWidth: 4,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  keepStamp: { left: 24, borderColor: '#2ecc71', transform: [{ rotate: '-14deg' }] },
  deleteStamp: { right: 24, borderColor: '#ff4d4f', transform: [{ rotate: '14deg' }] },
  skipStamp: { alignSelf: 'center', top: undefined, bottom: 70, borderColor: '#4da3ff' },
  stampText: { fontSize: 34, fontWeight: '900', letterSpacing: 2 },
  albumPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    alignItems: 'center',
  },
  dayPill: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    maxWidth: '90%',
  },
  pillText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: 'hidden',
  },
  playBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '45%',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 16,
  },
  playIcon: { color: '#fff', fontSize: 36 },
  playText: { color: '#fff', fontSize: 14, marginTop: 4 },
});
