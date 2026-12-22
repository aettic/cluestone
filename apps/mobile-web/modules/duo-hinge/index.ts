import { type EventSubscription, requireOptionalNativeModule } from 'expo-modules-core';
import { useEffect, useState } from 'react';

/** What the iPhone Duo hinge reports. The angle is in radians (π is flat, 0 is shut). */
export interface Hinge {
  status: 'closed' | 'partial' | 'open' | 'unknown';
  angle: number;
}

interface Native {
  current(): Hinge;
  addListener(event: 'onHinge', listener: (hinge: Hinge) => void): EventSubscription;
}

// Null on the web, in tests, and in a build made before this module existed.
const native = requireOptionalNativeModule<Native>('DuoHinge');

const unknown: Hinge = { status: 'unknown', angle: 0 };

/** The live hinge reading. Always "unknown" off iPhone Duo or in a build with an older iOS SDK. */
export function useHinge(enabled = true): Hinge {
  const [hinge, setHinge] = useState<Hinge>(unknown);
  useEffect(() => {
    if (!native || !enabled) {
      setHinge(unknown);
      return;
    }
    setHinge(native.current());
    const subscription = native.addListener('onHinge', setHinge);
    return () => subscription.remove();
  }, [enabled]);
  return hinge;
}
