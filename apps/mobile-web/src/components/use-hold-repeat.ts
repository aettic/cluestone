import { useEffect, useRef, useState } from 'react';
import type { GestureResponderEvent } from 'react-native';

/** A touch that moves farther than this (points) between touching down and lifting was a swipe, not a tap. */
const tapSlop = 10;
/** How long the highlight stays after a tap, so the flash is visible. */
const flashMs = 200;
/** Hold this long before the hold action starts. */
export const holdStartMs = 1000;
/** While held, the hold action repeats this often. */
export const holdRepeatMs = 500;

/**
 * Press handlers for a control that does one thing on a tap and another on a
 * hold: after a second of holding, `onHold` runs, then again every half second
 * until the press ends. `lit` flashes for a moment when a tap is released and at each step of a hold;
 * merely touching the control doesn't light it.
 */
export function useHoldRepeat(onTap: () => void, onHold: () => void) {
  const [lit, setLit] = useState(false);
  const release = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const repeat = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const down = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  useEffect(
    () => () => {
      clearTimeout(release.current);
      clearInterval(repeat.current);
    },
    [],
  );

  // One flash of the highlight: for each tap released and each by-10 step of a hold.
  const pulse = () => {
    clearTimeout(release.current);
    setLit(true);
    release.current = setTimeout(() => setLit(false), flashMs);
  };
  const hold = () => {
    onHold();
    pulse();
  };

  return {
    lit,
    handlers: {
      // Touching alone lights nothing: it may be the start of a swipe.
      onPressIn: (event: GestureResponderEvent) => {
        down.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      },
      onPressOut: () => {
        clearInterval(repeat.current);
        repeat.current = undefined;
      },
      onPress: (event: GestureResponderEvent) => {
        // A swipe across the zone (to open the damage view or the player drawer) isn't a tap.
        const moved = Math.hypot(event.nativeEvent.pageX - down.current.x, event.nativeEvent.pageY - down.current.y);
        if (moved > tapSlop) return;
        onTap();
        pulse();
      },
      onLongPress: () => {
        hold();
        clearInterval(repeat.current);
        repeat.current = setInterval(hold, holdRepeatMs);
      },
      delayLongPress: holdStartMs,
    },
  };
}
