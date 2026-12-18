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

import { mixColors, withAlpha } from '@/theme/colors';

/** The same hue at full saturation and a bright, even lightness, so the flames read as vivid color. */
function vivid(hex: string): string {
  const value = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255);
  const max = Math.max(r!, g!, b!);
  const min = Math.min(r!, g!, b!);
  let hue = 0;
  if (max !== min) {
    const d = max - min;
    hue = max === r ? ((g! - b!) / d) % 6 : max === g ? (b! - r!) / d + 2 : (r! - g!) / d + 4;
  }
  hue = (hue * 60 + 360) % 360;
  const lightness = 0.55;
  const chroma = 1 - Math.abs(2 * lightness - 1);
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lightness - chroma / 2;
  const [rr, gg, bb] = hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0] : hue < 180 ? [0, chroma, x] : hue < 240 ? [0, x, chroma] : hue < 300 ? [x, 0, chroma] : [chroma, 0, x];
  const to = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${to(rr!)}${to(gg!)}${to(bb!)}`;
}

type Edge = 'top' | 'bottom' | 'left' | 'right';

const depth = 34;
const segmentSize = 40;

/** One tongue of the flame: it flickers in length and brightness, on its own rhythm. */
function Tongue({ edge, color, seed }: { edge: Edge; color: string; seed: number }) {
  const flicker = useSharedValue(0.7);
  const still = useReducedMotion();
  useEffect(() => {
    // With Reduce Motion on, the edges stay vivid but hold still.
    if (still) return;
    // Each tongue gets its own pace and phase so the edge never pulses in unison.
    const slow = 1100 + ((seed * 137) % 900);
    const fast = 600 + ((seed * 71) % 500);
    const high = 0.75 + ((seed * 29) % 15) / 100;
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
    opacity: 0.4 + flicker.value * 0.5,
    transform: vertical ? [{ scaleX: 0.4 + flicker.value * 0.6 }] : [{ scaleY: 0.4 + flicker.value * 0.6 }],
  }));
  const direction = { top: 'to bottom', bottom: 'to top', left: 'to right', right: 'to left' }[edge];
  const origin = { top: 'top', bottom: 'bottom', left: 'left', right: 'right' }[edge];
  return (
    <Animated.View
      style={[
        styles.tongue,
        {
          experimental_backgroundImage: `linear-gradient(${direction}, ${withAlpha(mixColors(vivid(color), '#ffffff', 0.15), 0.95)}, ${withAlpha(vivid(color), 0)})`,
          transformOrigin: origin,
        },
        style,
      ]}
    />
  );
}

/**
 * Marks the active seat: tongues of the seat's color flicker along the seat's edges like flame.
 */
export const flameColor = '#fffaf0';

export function FlameEdge({ color = flameColor }: { color?: string }) {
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
  // 'screen' lets the gold glow like light over both art and plain seat color.
  root: { mixBlendMode: 'screen', overflow: 'hidden' },
  edge: { position: 'absolute' },
  row: { flexDirection: 'row', left: 0, right: 0, height: depth },
  column: { flexDirection: 'column', top: 0, bottom: 0, width: depth },
  top: { top: 0 },
  bottom: { bottom: 0 },
  left: { left: 0 },
  right: { right: 0 },
  tongue: { flex: 1 },
});
