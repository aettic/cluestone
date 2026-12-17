import { type ReactNode, useMemo } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

/** How far a finger must travel, in points, for a swipe to count. */
const swipeDistance = 40;

/**
 * Tells which way a seat was swiped: sideways (commander damage) or up or down (who sits here).
 * Taps and holds on the seat's own tap zones keep working; the swipe only starts once the finger
 * has moved a little, and then the tap zones let go.
 */
export function SeatSwipe({ onSwipe, children }: { onSwipe: (direction: 'horizontal' | 'vertical', sign: 1 | -1) => void; children: ReactNode }) {
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-24, 24])
        .activeOffsetY([-24, 24])
        .onEnd((event, success) => {
          if (!success) return;
          const across = Math.abs(event.translationX);
          const down = Math.abs(event.translationY);
          if (Math.max(across, down) < swipeDistance) return;
          onSwipe(across > down ? 'horizontal' : 'vertical', (across > down ? event.translationX : event.translationY) < 0 ? -1 : 1);
        }),
    [onSwipe],
  );
  return <GestureDetector gesture={gesture}>{children}</GestureDetector>;
}
