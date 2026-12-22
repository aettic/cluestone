import { type ReactNode, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useSeatDrag } from '@/components/seat-swipe';

/**
 * A layer (on a solid `color`, so what lies beneath is hidden at rest) filling its parent that slides off sideways (by the parent's own width, so it is fully
 * gone) to reveal what lies beneath, and slides back when `away` ends. `direction` is the way it
 * goes: 1 to the right, -1 to the left. Inside a swiping seat it also follows the finger while
 * the seat is being dragged, and carries on from where the finger let go.
 */
export function SlideAway({ away, direction, color, children }: { away: boolean; direction: 1 | -1; color: string; children: ReactNode }) {
  const seatDrag = useSeatDrag();
  const ownDrag = useSharedValue(0);
  const ownWidth = useSharedValue(0);
  const drag = seatDrag?.drag ?? ownDrag;
  const width = seatDrag?.width ?? ownWidth;
  const offset = useSharedValue(0);
  useEffect(() => {
    // Take over from the finger's position, so letting go does not jump.
    const w = width.get();
    const here = Math.max(-w, Math.min(w, offset.get() + drag.get()));
    drag.set(0);
    offset.set(here);
    offset.set(withTiming(away ? direction * w : 0, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [away, direction, width, offset, drag]);
  const style = useAnimatedStyle(() => {
    const w = width.value;
    // The face never leaves the seat's own width, and never crosses its resting place on the way back.
    const o = offset.value;
    const raw = o + drag.value;
    const x = o > 0 ? Math.max(0, Math.min(o, raw)) : o < 0 ? Math.min(0, Math.max(o, raw)) : Math.max(-w, Math.min(w, raw));
    return { transform: [{ translateX: x }] };
  });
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
