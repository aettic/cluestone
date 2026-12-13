import { useEffect, useRef, useState } from 'react';

/** How long a quick tap keeps its highlight, so the flash is visible. */
const minimumFlashMs = 140;
/** Hold this long before the hold action starts. */
export const holdStartMs = 1000;
/** While held, the hold action repeats this often. */
export const holdRepeatMs = 500;

/**
 * Press handlers for a control that does one thing on a tap and another on a
 * hold: after a second of holding, `onHold` runs, then again every half second
 * until the press ends. `lit` is true while pressed (and briefly after a tap).
 */
export function useHoldRepeat(onTap: () => void, onHold: () => void) {
  const [lit, setLit] = useState(false);
  const pressedAt = useRef(0);
  const release = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const repeat = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(release.current);
      clearInterval(repeat.current);
    },
    [],
  );

  return {
    lit,
    handlers: {
      onPressIn: () => {
        clearTimeout(release.current);
        pressedAt.current = Date.now();
        setLit(true);
      },
      onPressOut: () => {
        clearInterval(repeat.current);
        repeat.current = undefined;
        const left = Math.max(0, minimumFlashMs - (Date.now() - pressedAt.current));
        release.current = setTimeout(() => setLit(false), left);
      },
      onPress: onTap,
      onLongPress: () => {
        onHold();
        clearInterval(repeat.current);
        repeat.current = setInterval(onHold, holdRepeatMs);
      },
      delayLongPress: holdStartMs,
    },
  };
}
