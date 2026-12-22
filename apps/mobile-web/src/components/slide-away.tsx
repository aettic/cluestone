import { type ReactNode, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useSeatDrag } from '@/components/seat-swipe';

/**
 * A layer (on a solid `color`, so what lies beneath is hidden at rest) filling its parent that slides off sideways
 * to reveal what lies beneath. In a swiping seat the swipe itself moves it, on the native thread: it follows the
 * finger and settles open or shut by itself. When `away` ends some other way (the Done button), it slides back.
 */
export function SlideAway({ away, color, children }: { away: boolean; color: string; children: ReactNode }) {
  const seatDrag = useSeatDrag();
  const ownPos = useSharedValue(0);
  const ownWidth = useSharedValue(0);
  const pos = seatDrag?.pos ?? ownPos;
  const width = seatDrag?.width ?? ownWidth;
  useEffect(() => {
    if (!away) pos.set(withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [away, pos]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: pos.get() }] }));
  return (
    <Animated.View
      onLayout={(event) => {
        width.set(event.nativeEvent.layout.width);
      }}
      style={[StyleSheet.absoluteFill, styles.layer, { backgroundColor: color }, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { alignItems: 'center', justifyContent: 'center' },
});
