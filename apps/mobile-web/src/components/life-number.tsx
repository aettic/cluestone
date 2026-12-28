import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';

import { useLifeFont } from '@/components/life-font';

/** How long after the last change the net change stays up. */
const lingerMs = 2000;

/**
 * A seat's life total, with the net change since the player started adjusting
 * (+2, −5) in its top, centered above the number. The change clears after a couple of
 * seconds without a tap, and the next tap starts a new count.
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

  const badge: TextStyle = { fontSize: Math.max(14, Math.round(fontSize * 0.3)) };
  return (
    <View style={styles.wrap}>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.life, lifeFont, { fontSize }]} accessibilityLabel={label}>
        {life}
      </Text>
      {net !== 0 && (
        <Text style={[styles.net, lifeFont, badge, { marginBottom: -Math.round(fontSize * 0.1) }]} accessibilityLabel={`Net change ${net > 0 ? '+' : ''}${net}`}>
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
  // Hangs off the number's top, centered above the number.
  net: { position: 'absolute', left: '100%', marginLeft: 4, color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'], ...shadow },
});
