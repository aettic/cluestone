import { useEffect, useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { useHinge } from '../../modules/duo-hinge';
import { isIPhoneDuo } from '@/components/use-small-screen';

/** Hinge angles above this (radians, about 11 degrees) count as propped open rather than shut. */
export const tentMinAngle = 0.2;
/** How long the pose must hold before it counts, since Apple says hinge updates come at the system's pace. */
const settleMs = 1200;

// Every platform Cluestone runs on has timers; the shared TypeScript settings leave out platform types.
declare function setTimeout(callback: () => void, ms: number): unknown;
declare function clearTimeout(id: unknown): void;

/**
 * Whether an iPhone Duo is standing in tent pose. In that pose the outer screen is the one on, so the app
 * runs there, in landscape, and the hinge reads shut but at a small angle (the two halves lean apart like a
 * tent). Apple publishes no pose value or angle limits, so this combines the hinge reading with the window's
 * shape, and waits a moment for the reading to settle. Always false on other devices.
 */
export function useTentPose(enabled: boolean): boolean {
  const { width, height } = useWindowDimensions();
  const hinge = useHinge(enabled && isIPhoneDuo);
  const looksLikeTent = hinge.status === 'closed' && hinge.angle > tentMinAngle && width > height;
  const [tent, setTent] = useState(false);
  useEffect(() => {
    if (!looksLikeTent) return;
    const timer = setTimeout(() => setTent(true), settleMs);
    return () => {
      clearTimeout(timer);
      setTent(false);
    };
  }, [looksLikeTent]);
  return tent && looksLikeTent;
}
