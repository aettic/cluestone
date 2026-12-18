import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Sets the player whose turn it is apart: the other seats are dimmed a little more, and the active
 * seat gets a soft lift of light, fading between the two as the turn passes.
 */
export function SeatShade({ active, playing }: { active: boolean; playing: boolean }) {
  const dim = useSharedValue(0);
  const lift = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(playing && !active ? 1 : 0, { duration: 300 });
    lift.value = withTiming(playing && active ? 1 : 0, { duration: 300 });
  }, [active, playing, dim, lift]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const liftStyle = useAnimatedStyle(() => ({ opacity: lift.value }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.lift, liftStyle]} />
    </>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.3)' },
  lift: { backgroundColor: 'rgba(255,255,255,0.18)' },
});
