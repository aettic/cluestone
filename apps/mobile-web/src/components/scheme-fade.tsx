import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

interface Fade {
  id: number;
  color: string;
}

let current: Fade | undefined;
const listeners = new Set<() => void>();

/**
 * Call just before switching light/dark. `from` is the background color being left behind: it is laid over
 * the screen at once, then fades away to show the new colors, so the switch is a soft fade, not a jump.
 */
export function startSchemeFade(from: string) {
  current = { id: (current?.id ?? 0) + 1, color: from };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sits above the whole app and plays the fade that `startSchemeFade` asks for. */
export function SchemeFade() {
  const fade = useSyncExternalStore(subscribe, () => current, () => current);
  const [done, setDone] = useState(0);
  const opacity = useSharedValue(0);
  useEffect(() => {
    if (!fade) return;
    opacity.value = 1;
    opacity.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) runOnJS(setDone)(fade.id);
    });
  }, [fade, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  if (!fade || done === fade.id) return null;
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fade.color }, style]} />;
}
