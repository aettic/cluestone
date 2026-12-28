import { type ReactNode, useEffect } from 'react';
import { type ViewStyle, StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useSeatDrag } from '@/components/seat-swipe';

/**
 * A layer (on a solid `color`, so what lies beneath is hidden at rest) filling its parent that slides off to reveal
 * what lies beneath: sideways for the commander damage view, up or down for the player drawer. In a swiping seat the
 * swipe itself moves it, on the native thread: it follows the finger and settles open or shut by itself. When `away`
 * ends some other way (the Done button), it slides back. `corners` are the seat's own corner radii, so the layer keeps
 * the seat's rounded corners as it slides in or out of view.
 */
export function SlideAway({ away, color, corners, children }: { away: boolean; color: string; corners?: ViewStyle; children: ReactNode }) {
  const seatDrag = useSeatDrag();
  const ownPos = useSharedValue(0);
  const ownWidth = useSharedValue(0);
  const ownHeight = useSharedValue(0);
  const ownY = useSharedValue(0);
  const pos = seatDrag?.pos ?? ownPos;
  const width = seatDrag?.width ?? ownWidth;
  const height = seatDrag?.height ?? ownHeight;
  const faceY = seatDrag?.faceY ?? ownY;
  useEffect(() => {
    if (!away) pos.set(withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [away, pos]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: pos.get() }, { translateY: faceY.get() }] }));
  return (
    <Animated.View
      onLayout={(event) => {
        width.set(event.nativeEvent.layout.width);
        height.set(event.nativeEvent.layout.height);
      }}
      style={[StyleSheet.absoluteFill, styles.layer, corners, { backgroundColor: color }, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
