import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';

import { useLifeFont } from '@/components/life-font';

/** How long after the last change the net change stays up. */
const lingerMs = 2000;

function netSize(lifeSize: number): number {
  return Math.max(14, Math.round(lifeSize * 0.3));
}

/** Where the net change starts, from the top of a seat with its life total in the middle. Text lines are 1.2 times their font size. */
export function netChangeTop(seatHeight: number, lifeSize: number): number {
  return seatHeight / 2 - lifeSize * 0.4 - netSize(lifeSize) * 1.2;
}

/**
 * A seat's life total, with the net change since the player started adjusting
 * (+2, −5) centered just above it. The change clears after a couple of seconds
 * without a tap, and the next tap starts a new count.
 */
export function LifeNumber({ life, taps, fontSize, label }: { life: number; /** Counts the player's own life taps, so a rewind or new game doesn't show a change. */ taps: number; fontSize: number; label: string }) {
  const lifeFont = useLifeFont();
  const [net, setNet] = useState(0);
  const last = useRef(life);
  const base = useRef(life);
  const seenTaps = useRef(taps);
  useEffect(() => {
    if (life === last.current) return;
    last.current = life;
    if (taps === seenTaps.current) {
      // Not from a tap here (rewind, new game): start over without a change.
      base.current = life;
      setNet(0);
      return;
    }
    seenTaps.current = taps;
    setNet(life - base.current);
    const timer = setTimeout(() => {
      base.current = last.current;
      setNet(0);
    }, lingerMs);
    return () => clearTimeout(timer);
  }, [life, taps]);

  const badge: TextStyle = { fontSize: netSize(fontSize) };
  return (
    <View style={styles.wrap}>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.life, lifeFont, { fontSize }]} accessibilityLabel={label}>
        {life}
      </Text>
      {net !== 0 && (
        <Text style={[styles.net, lifeFont, badge, { marginBottom: -Math.round(fontSize * 0.2) }]} accessibilityLabel={`Net change ${net > 0 ? '+' : ''}${net}`}>
          {net > 0 ? `+${net}` : `−${Math.abs(net)}`}
        </Text>
      )}
    </View>
  );
}

const shadow = { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } } as const;
const styles = StyleSheet.create({
  wrap: { maxWidth: '94%', alignItems: 'center', pointerEvents: 'none' },
  life: { textAlign: 'center', color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'], ...shadow },
  // Just above the number and centered on it, out of the layout so the number doesn't move.
  // Wider than the number, so a long change over a short number (−12 over 8) isn't cut off.
  net: { position: 'absolute', bottom: '100%', left: -60, right: -60, textAlign: 'center', color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'], ...shadow },
});
