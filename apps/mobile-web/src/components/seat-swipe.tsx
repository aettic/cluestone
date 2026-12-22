import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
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
  /** How far the finger has moved down, in the seat's own view. */
  dragY: SharedValue<number>;
  /** The height of the drawer that slides, set by that drawer. */
  height: SharedValue<number>;
};
const SeatDragContext = createContext<SeatDrag | undefined>(undefined);
/** The drag of the seat this is in, or nothing outside a swiping seat. */
export function useSeatDrag() {
  return useContext(SeatDragContext);
}

/**
 * A seat's swipes. Sideways opens and closes the commander damage view, up or down opens and closes
 * the player drawer. Both follow the finger: the swipe is published as shared `drag` and `dragY`
 * values that the layers read on the native thread, and only the end of the swipe (and the start
 * of one that opens the drawer) goes through React. Taps and holds on the seat's own tap zones keep
 * working; the swipe only starts once the finger has moved a little.
 */
export function SeatSwipe({
  onSwipe,
  onDrawerStart,
  onDrawerCancel,
  canSlide = false,
  canOpenDrawer = false,
  closeEdge = 0,
  turned = false,
  openDirection = 0,
  enabled = true,
  children,
}: {
  /** A swipe that counted: the way it went on screen. A drawer swipe means open it, or close it if it is open. */
  onSwipe: (direction: 'horizontal' | 'vertical', sign: 1 | -1) => void;
  /** An upward or downward drag began that will open the drawer (from the seat's bottom edge or its top). */
  onDrawerStart: (fromBottom: boolean) => void;
  /** The drag that was opening the drawer let go short of it, and the drawer is back out of sight. */
  onDrawerCancel: () => void;
  /** Whether a sideways swipe moves the seat's face (opening or closing the damage view). */
  canSlide?: boolean;
  /** Whether an up or down swipe opens the drawer. */
  canOpenDrawer?: boolean;
  /** While the drawer is open: the edge it sits on (1 bottom, -1 top), so a swipe toward it closes it. */
  closeEdge?: 0 | 1 | -1;
  /** The seat is upside down, so a drag runs the other way. */
  turned?: boolean;
  /** Which way the face has slid away (1 or -1), or 0 while it is in place. */
  openDirection?: 0 | 1 | -1;
  enabled?: boolean;
  children: ReactNode;
}) {
  const drag = useSharedValue(0);
  const width = useSharedValue(0);
  const dragY = useSharedValue(0);
  const height = useSharedValue(0);
  // What the swipe may do, kept where the gesture can read it, so that it does not change halfway through one.
  const slideOk = useSharedValue(false);
  const openOk = useSharedValue(false);
  const edge = useSharedValue(0);
  const openDir = useSharedValue(0);
  useEffect(() => {
    slideOk.set(canSlide);
    openOk.set(canOpenDrawer);
    edge.set(closeEdge);
    openDir.set(openDirection);
  }, [canSlide, canOpenDrawer, closeEdge, openDirection, slideOk, openOk, edge, openDir]);
  // The swipe as it began: 0 not decided, 1 sideways, 2 up or down; and what it may do.
  const axis = useSharedValue(0);
  const startedDrawer = useSharedValue(false);
  const openingDown = useSharedValue(0);
  // The finger's last position (on screen), because the numbers the end of a swipe reports are not always where it was.
  const lastX = useSharedValue(0);
  const lastY = useSharedValue(0);
  const began = useSharedValue({ slide: false, open: false, edge: 0, direction: 0 });

  // The handlers change with every render of the screen; the gesture keeps these steady ones.
  const handlers = useRef({ onSwipe, onDrawerStart, onDrawerCancel });
  useEffect(() => {
    handlers.current = { onSwipe, onDrawerStart, onDrawerCancel };
  }, [onSwipe, onDrawerStart, onDrawerCancel]);
  const swipe = useCallback((direction: 'horizontal' | 'vertical', sign: 1 | -1) => handlers.current.onSwipe(direction, sign), []);
  const drawerStart = useCallback((fromBottom: boolean) => handlers.current.onDrawerStart(fromBottom), []);
  const drawerCancel = useCallback(() => handlers.current.onDrawerCancel(), []);

  const closing = closeEdge !== 0;
  const gesture = useMemo(() => {
    const pan = Gesture.Pan().enabled(enabled).activeOffsetY([-12, 12]);
    // With the drawer open, its lines scroll sideways, so only up and down is ours.
    if (closing) pan.failOffsetX([-12, 12]);
    else pan.activeOffsetX([-12, 12]);
    return pan
      .onBegin(() => {
        axis.set(0);
        startedDrawer.set(false);
        lastX.set(0);
        lastY.set(0);
        began.set({ slide: slideOk.get(), open: openOk.get(), edge: edge.get(), direction: openDir.get() });
      })
      // eslint-disable-next-line react-hooks/refs -- the steady handlers only read the ref when called, not while rendering
      .onUpdate((event) => {
        lastX.set(event.translationX);
        lastY.set(event.translationY);
        if (axis.get() === 0) axis.set(Math.abs(event.translationX) >= Math.abs(event.translationY) ? 1 : 2);
        const mode = began.get();
        if (axis.get() === 1) {
          if (mode.slide) drag.set(turned ? -event.translationX : event.translationX);
          return;
        }
        if (!mode.open && mode.edge === 0) return;
        const down = turned ? -event.translationY : event.translationY;
        dragY.set(down);
        if (mode.open && !startedDrawer.get()) {
          startedDrawer.set(true);
          openingDown.set(down < 0 ? -1 : 1);
          scheduleOnRN(drawerStart, down < 0);
        }
      })
      // eslint-disable-next-line react-hooks/refs -- as above
      .onEnd((event) => {
        const tx = lastX.get();
        const ty = lastY.get();
        const mode = began.get();
        if (axis.get() === 1) {
          if (!mode.slide) return;
          const across = Math.abs(tx);
          const far = swipeDistance;
          const fast = Math.abs(event.velocityX) > flickSpeed;
          let counts = (across >= far || fast);
          // Closed: either way opens it. Open: only moving back toward where it was counts.
          const local = turned ? -tx : tx;
          if (mode.direction !== 0 && local * mode.direction > 0) counts = false;
          if (counts) scheduleOnRN(swipe, 'horizontal', tx < 0 ? -1 : 1);
          else drag.set(withTiming(0, { duration: 200 }));
          return;
        }
        if (axis.get() !== 2 || (!mode.open && mode.edge === 0)) return;
        const down = turned ? -ty : ty;
        const length = Math.abs(down);
        const far = swipeDistance;
        const fast = Math.abs(event.velocityY) > flickSpeed;
        // Opening: the way it started. Closing: toward the edge it sits on.
        const rightWay = mode.open ? down * openingDown.get() > 0 : down * mode.edge > 0;
        const counts = rightWay && (length >= far || fast);
        if (counts) {
          scheduleOnRN(swipe, 'vertical', ty < 0 ? -1 : 1);
        } else {
          dragY.set(withTiming(0, { duration: 200 }, (finished) => {
            if (finished) scheduleOnRN(drawerCancel);
          }));
        }
      });
  }, [enabled, closing, turned, axis, startedDrawer, openingDown, lastX, lastY, began, slideOk, openOk, edge, openDir, drag, dragY, swipe, drawerStart, drawerCancel]);
  const shared = useMemo(() => ({ drag, width, dragY, height }), [drag, width, dragY, height]);
  return (
    <SeatDragContext.Provider value={shared}>
      <GestureDetector gesture={gesture}>{children}</GestureDetector>
    </SeatDragContext.Provider>
  );
}
