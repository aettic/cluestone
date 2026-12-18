import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Sets the player whose turn it is apart: the other seats are dimmed a little more, fading as the
 * turn passes. The active seat gets no overlay at all, so its art keeps its full color.
 */
export function SeatShade({ active, playing }: { active: boolean; playing: boolean }) {
  const dim = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(playing && !active ? 1 : 0, { duration: 300 });
  }, [active, playing, dim]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
    </>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.42)' },
});
