import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { manaSymbols } from '@/components/mana-symbol-data';

const order = ['W', 'U', 'B', 'R', 'G'];

export function readColorIdentity(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? order.filter((color) => parsed.includes(color)) : [];
  } catch {
    return [];
  }
}

/** A color identity as real mana symbols in WUBRG order; colorless shows {C}. */
export function ManaPips({ identity, size = 20 }: { identity: readonly string[]; size?: number }) {
  const codes = (['W', 'U', 'B', 'R', 'G'] as const).filter((code) => identity.includes(code));
  const shown = codes.length > 0 ? codes : (['C'] as const);
  return (
    <View style={styles.row} accessible accessibilityLabel={`Color identity: ${shown.join('')}`}>
      {shown.map((code) => (
        <SvgXml key={code} xml={manaSymbols[code].circle} width={size} height={size} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
});
