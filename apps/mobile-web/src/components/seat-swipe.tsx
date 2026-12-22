import { type ReactNode, createContext, useContext, useMemo } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { type SharedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** How far a finger must travel, in points, for a swipe to count. */
const swipeDistance = 40;
/** A flick this fast, in points a second, counts even when it was short. */
const flickSpeed = 600;

/** What a seat's swipe shares with the layers that follow the finger (all on the native thread). */
type SeatDrag = {
  /** How far the finger has moved sideways, in the seat's own view (the top row is turned around). */
  drag: SharedValue<number>;
  /** The width of the layer that slides, set by that layer. */
  width: SharedValue<number>;
};
const SeatDragContext = createContext<SeatDrag | undefined>(undefined);
/** The sideways drag of the seat this is in, or nothing outside a swiping seat. */
export function useSeatDrag() {
  return useContext(SeatDragContext);
}

/**
 * Tells which way a seat was swiped: sideways (commander damage) or up or down (who sits here).
 * Taps and holds on the seat's own tap zones keep working; the swipe only starts once the finger
 * has moved a little, and then the tap zones let go. A sideways swipe is also published as a shared
 * `drag` value so the commander damage view can open under the finger instead of after it.
 */
export function SeatSwipe({
  onSwipe,
  slide = false,
  turned = false,
  openDirection = 0,
  closing = false,
  enabled = true,
  children,
}: {
  onSwipe: (direction: 'horizontal' | 'vertical', sign: 1 | -1) => void;
  /** Whether a sideways swipe moves the seat's face (opening or closing the damage view). */
  slide?: boolean;
  /** The seat is upside down, so a sideways drag runs the other way. */
  turned?: boolean;
  /** Which way the face has slid away (1 or -1), or 0 while it is in place. */
  openDirection?: 0 | 1 | -1;
  /** The player drawer is open: only a vertical swipe counts (it closes the drawer), and sideways stays for scrolling its lines. */
  closing?: boolean;
  enabled?: boolean;
  children: ReactNode;
}) {
  const drag = useSharedValue(0);
  const width = useSharedValue(0);
  const gesture = useMemo(() => {
    const pan = Gesture.Pan().enabled(enabled).activeOffsetY([-12, 12]);
    if (closing) pan.failOffsetX([-12, 12]);
    else pan.activeOffsetX([-12, 12]);
    return pan
      .onUpdate((event) => {
        if (!slide || closing) return;
        if (Math.abs(event.translationX) < Math.abs(event.translationY)) return;
        drag.set(turned ? -event.translationX : event.translationX);
      })
      .onEnd((event, success) => {
        const across = Math.abs(event.translationX);
        const down = Math.abs(event.translationY);
        const sideways = !closing && across > down;
        const far = sideways ? Math.max(swipeDistance, width.get() * 0.25) : swipeDistance;
        const fast = Math.abs(sideways ? event.velocityX : event.velocityY) > flickSpeed;
        const length = sideways ? across : down;
        let counts = success && (length >= far || (fast && length >= 12));
        if (counts && sideways && slide) {
          // Closed: either way opens it. Open: only moving back toward where it was counts.
          const local = turned ? -event.translationX : event.translationX;
          if (openDirection !== 0 && local * openDirection > 0) counts = false;
        }
        if (sideways && slide) {
          if (counts) {
            // The layer takes over from here and animates on from where the finger left it.
            scheduleOnRN(onSwipe, 'horizontal', event.translationX < 0 ? -1 : 1);
          } else {
            drag.set(withTiming(0, { duration: 200 }));
          }
          return;
        }
        if (!counts) return;
        scheduleOnRN(onSwipe, sideways ? 'horizontal' : 'vertical', (sideways ? event.translationX : event.translationY) < 0 ? -1 : 1);
      });
  }, [onSwipe, enabled, slide, turned, openDirection, closing, drag, width]);
  const shared = useMemo(() => ({ drag, width }), [drag, width]);
  return (
    <SeatDragContext.Provider value={shared}>
      <GestureDetector gesture={gesture}>{children}</GestureDetector>
    </SeatDragContext.Provider>
  );
}
