import { useEffect, useMemo, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { withAlpha } from '@/theme/colors';

type Edge = 'top' | 'bottom' | 'left' | 'right';

const depth = 54;
const segmentSize = 46;

/** One tongue of the flame: it flickers in length and brightness, on its own rhythm. */
function Tongue({ edge, color, seed }: { edge: Edge; color: string; seed: number }) {
  const flicker = useSharedValue(0.7);
  const still = useReducedMotion();
  useEffect(() => {
    // With Reduce Motion on, the edges stay vivid but hold still.
    if (still) return;
    // Each tongue gets its own pace and phase so the edge never pulses in unison.
    const slow = 520 + ((seed * 137) % 480);
    const fast = 260 + ((seed * 71) % 240);
    const high = 0.85 + ((seed * 29) % 15) / 100;
    const low = 0.25 + ((seed * 53) % 30) / 100;
    flicker.value = withDelay(
      (seed * 97) % 500,
      withRepeat(
        withSequence(
          withTiming(high, { duration: slow, easing: Easing.inOut(Easing.quad) }),
          withTiming(low, { duration: fast, easing: Easing.inOut(Easing.quad) }),
          withTiming(high * 0.8, { duration: fast, easing: Easing.inOut(Easing.quad) }),
          withTiming(low + 0.1, { duration: slow, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
      ),
    );
  }, [flicker, seed, still]);
  const vertical = edge === 'left' || edge === 'right';
  const style = useAnimatedStyle(() => ({
    opacity: 0.45 + flicker.value * 0.55,
    transform: vertical ? [{ scaleX: 0.35 + flicker.value * 0.9 }] : [{ scaleY: 0.35 + flicker.value * 0.9 }],
  }));
  const direction = { top: 'to bottom', bottom: 'to top', left: 'to right', right: 'to left' }[edge];
  const origin = { top: 'top', bottom: 'bottom', left: 'left', right: 'right' }[edge];
  return (
    <Animated.View
      style={[
        styles.tongue,
        {
          experimental_backgroundImage: `linear-gradient(${direction}, ${withAlpha(color, 0.95)}, ${withAlpha(color, 0)})`,
          transformOrigin: origin,
        },
        style,
      ]}
    />
  );
}

/**
 * Marks the active seat: flame-like tongues dance along the seat's edges, and where they fall they
 * crank up the saturation of whatever is underneath (the deck's art, or the seat's plain color)
 * instead of laying a white glow over it.
 */
export function FlameEdge({ color }: { color: string }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = (event: LayoutChangeEvent) => setSize(event.nativeEvent.layout);
  const across = Math.max(1, Math.round(size.width / segmentSize));
  const down = Math.max(1, Math.round(size.height / segmentSize));
  const horizontal = useMemo(() => Array.from({ length: across }, (_, i) => i), [across]);
  const vertical = useMemo(() => Array.from({ length: down }, (_, i) => i), [down]);
  return (
    <Animated.View
      entering={FadeIn.duration(300)}
      exiting={FadeOut.duration(300)}
      pointerEvents="none"
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, styles.root]}>
      <View style={[styles.edge, styles.top, styles.row]}>
        {horizontal.map((i) => (
          <Tongue key={i} edge="top" color={color} seed={i + 1} />
        ))}
      </View>
      <View style={[styles.edge, styles.bottom, styles.row]}>
        {horizontal.map((i) => (
          <Tongue key={i} edge="bottom" color={color} seed={i + 11} />
        ))}
      </View>
      <View style={[styles.edge, styles.left, styles.column]}>
        {vertical.map((i) => (
          <Tongue key={i} edge="left" color={color} seed={i + 21} />
        ))}
      </View>
      <View style={[styles.edge, styles.right, styles.column]}>
        {vertical.map((i) => (
          <Tongue key={i} edge="right" color={color} seed={i + 31} />
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // The whole flame blends with what is behind it, boosting saturation rather than covering it.
  root: { mixBlendMode: 'saturation', overflow: 'hidden' },
  edge: { position: 'absolute' },
  row: { flexDirection: 'row', left: 0, right: 0, height: depth },
  column: { flexDirection: 'column', top: 0, bottom: 0, width: depth },
  top: { top: 0 },
  bottom: { bottom: 0 },
  left: { left: 0 },
  right: { right: 0 },
  tongue: { flex: 1 },
});
