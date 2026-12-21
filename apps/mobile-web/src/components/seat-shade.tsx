import { useEffect } from 'react';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import { radius } from '@/theme/colors';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Sets the player whose turn it is apart: a solid white border around the active seat, and the other
 * seats dimmed, both fading as the turn passes. The active seat's art keeps its full color.
 */
export function SeatShade({ active, playing, corners }: { active: boolean; playing: boolean; corners?: StyleProp<ViewStyle> }) {
  const dim = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(playing && !active ? 1 : 0, { duration: 300 });
  }, [active, playing, dim]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const borderStyle = useAnimatedStyle(() => ({ opacity: 1 - dim.value }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.border, corners, borderStyle, !playing && styles.hidden]} />
    </>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.58)' },
  border: { borderWidth: 5, borderColor: '#fff', borderRadius: radius.lg - 3 },
  hidden: { display: 'none' },
});
