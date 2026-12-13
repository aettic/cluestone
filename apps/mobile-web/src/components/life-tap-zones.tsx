import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** How long a quick tap keeps its highlight, so the flash is visible. */
const minimumFlashMs = 140;

/**
 * Covers a seat with two tap zones: the left half subtracts and the right half
 * adds. Long-press a half to change by 10. The − and + symbols are only hints;
 * the whole half brightens while it is pressed.
 *
 * Put it as the first child of a seat that has `position: 'relative'`, and give
 * the seat's text `pointerEvents: 'none'` so taps reach the zones.
 */
export function LifeTapZones({ label, onChange }: { label: string; onChange: (delta: number) => void }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={styles.row}>
        <TapZone side="left" symbol="−" name={`${label} lose 1 life`} onChange={(times) => onChange(-times)} />
        <TapZone side="right" symbol="+" name={`${label} gain 1 life`} onChange={onChange} />
      </View>
    </View>
  );
}

function TapZone({
  side,
  symbol,
  name,
  onChange,
}: {
  side: 'left' | 'right';
  symbol: string;
  name: string;
  onChange: (amount: number) => void;
}) {
  const [lit, setLit] = useState(false);
  const pressedAt = useRef(0);
  const release = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(release.current), []);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint="Long press to change by 10"
      onPressIn={() => {
        clearTimeout(release.current);
        pressedAt.current = Date.now();
        setLit(true);
      }}
      onPressOut={() => {
        const left = Math.max(0, minimumFlashMs - (Date.now() - pressedAt.current));
        release.current = setTimeout(() => setLit(false), left);
      }}
      onPress={() => onChange(1)}
      onLongPress={() => onChange(10)}
      delayLongPress={600}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.zone,
        side === 'left' ? styles.left : styles.right,
        hovered && !lit && styles.hovered,
        lit && styles.lit,
      ]}>
      <Text style={[styles.icon, lit && styles.iconLit]}>{symbol}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  zone: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
  left: { alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  hovered: { backgroundColor: 'rgba(255,255,255,0.06)' },
  lit: { backgroundColor: 'rgba(255,255,255,0.22)' },
  icon: { color: '#fff', fontSize: 30, fontWeight: '700', opacity: 0.45 },
  iconLit: { opacity: 1, transform: [{ scale: 1.15 }] },
});
