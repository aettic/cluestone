import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * A layer (on a solid `color`, so what lies beneath is hidden at rest) filling its parent that slides off sideways (by the parent's own width, so it is fully
 * gone) to reveal what lies beneath, and slides back when `away` ends. `direction` is the way it
 * goes: 1 to the right, -1 to the left.
 */
export function SlideAway({ away, direction, color, children }: { away: boolean; direction: 1 | -1; color: string; children: ReactNode }) {
  const [width, setWidth] = useState(0);
  const offset = useSharedValue(0);
  useEffect(() => {
    offset.value = withTiming(away ? direction * width : 0, { duration: 320, easing: Easing.out(Easing.cubic) });
  }, [away, direction, width, offset]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
  return (
    <Animated.View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={[StyleSheet.absoluteFill, styles.layer, { backgroundColor: color }, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { alignItems: 'center', justifyContent: 'center' },
});
