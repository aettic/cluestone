import { DeviceMotion } from 'expo-sensors';
import { useEffect, useState } from 'react';

/**
 * How much of gravity must run along the screen (rather than into it) to count as standing up. Lying flat
 * on a table is near 0, upright is 1, and a tent's slightly leaning halves sit around 0.85 to 0.95.
 */
export const uprightMin = 0.6;
/** Gravity may drift this much (as a fraction of itself) between two readings and still count as still. */
const stillDrift = 0.02;
/** And the phone may turn at most this fast (degrees per second). */
const stillSpin = 15;
/** How long the phone must hold still and upright. */
const holdMs = 1000;
/**
 * Once propped, it stays propped through bumps and wobbles: the phone must be moved or lifted for this long
 * without settling before it counts as picked up. Standing up is also judged more loosely then.
 */
const graceMs = 3000;
const uprightKeep = 0.4;
const intervalMs = 200;

// Every platform Cluestone runs on has timers; the shared TypeScript settings leave out platform types.
declare function clearTimeout(id: unknown): void;

export interface Propped {
  /** Standing upright and still for a moment, as a phone propped up on a table is. */
  propped: boolean;
  /** Share of gravity along the screen: 1 is standing straight up, 0 is lying flat. */
  upright: number;
  /** Whether the last reading was steady. */
  still: boolean;
}

const unknown: Propped = { propped: false, upright: 0, still: false };

/**
 * Whether the phone is propped up and not being held or moved, from the motion sensors. The hinge says how
 * the phone is folded; this says how it is standing. While off (or where the sensor is missing) it reports
 * not propped, and `available` stays false so callers can leave this condition out.
 */
export function useProppedUp(enabled: boolean): Propped & { available: boolean } {
  const [state, setState] = useState<Propped>(unknown);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let subscription: { remove(): void } | undefined;
    let last: [number, number, number] | undefined;
    let steadySince: number | undefined;
    let lostSince: number | undefined;
    let isPropped = false;
    let timer: unknown;
    DeviceMotion.isAvailableAsync().then((ok) => {
      if (cancelled || !ok) return;
      setAvailable(true);
      DeviceMotion.setUpdateInterval(intervalMs);
      subscription = DeviceMotion.addListener((data) => {
        const g = data.accelerationIncludingGravity;
        const size = Math.hypot(g.x, g.y, g.z) || 1;
        const vector: [number, number, number] = [g.x / size, g.y / size, g.z / size];
        const upright = Math.hypot(vector[0], vector[1]);
        const spin = data.rotationRate ? Math.hypot(data.rotationRate.alpha, data.rotationRate.beta, data.rotationRate.gamma) : 0;
        const drift = last ? Math.hypot(vector[0] - last[0], vector[1] - last[1], vector[2] - last[2]) : 1;
        last = vector;
        const still = drift < stillDrift && spin < stillSpin;
        const now = Date.now();
        if (!isPropped) {
          if (still && upright >= uprightMin) steadySince ??= now;
          else steadySince = undefined;
          if (steadySince !== undefined && now - steadySince >= holdMs) {
            isPropped = true;
            lostSince = undefined;
          }
        } else if (upright >= uprightKeep) {
          // Bumped or shaken but still standing: carry on, and only let go once it has been disturbed for a while.
          if (still) lostSince = undefined;
          else lostSince ??= now;
          if (lostSince !== undefined && now - lostSince >= graceMs) {
            isPropped = false;
            steadySince = undefined;
          }
        } else {
          lostSince ??= now;
          if (now - lostSince >= graceMs / 2) {
            isPropped = false;
            steadySince = undefined;
          }
        }
        const propped = isPropped;
        setState((previous) =>
          previous.propped === propped && previous.still === still && Math.abs(previous.upright - upright) < 0.02
            ? previous
            : { propped, upright, still },
        );
      });
    }, () => {});
    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription?.remove();
    };
  }, [enabled]);
  return { ...(enabled ? state : unknown), available: enabled && available };
}
