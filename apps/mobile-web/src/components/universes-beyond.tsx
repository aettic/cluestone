import { Galaxy } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { useAppSettings } from '@/components/app-settings';
import { usePalette } from '@/theme/use-palette';

/** The orange that marks Universes Beyond printings. */
export const universesBeyondColor = '#f28c28';

/**
 * Whether one search hides Universes Beyond printings. It starts from the
 * global setting and is kept only while the search is open.
 */
export function useHideUniversesBeyond(): [boolean, (hide: boolean) => void] {
  const { hideUniversesBeyond } = useAppSettings();
  // Follows the global setting (which loads a moment after the app starts) until the switch is used.
  const [choice, setChoice] = useState<boolean>();
  return [choice ?? hideUniversesBeyond, setChoice];
}

/** The switch in a search that hides Universes Beyond printings for that search only. */
export function UniversesBeyondToggle({ value, onChange }: { value: boolean; onChange: (hide: boolean) => void }) {
  const colors = usePalette();
  return (
    <View style={styles.toggle}>
      <Galaxy size={18} color={universesBeyondColor} />
      <Text style={[styles.toggleText, { color: colors.textMuted }]}>Hide Universes Beyond</Text>
      <Switch
        accessibilityLabel="Hide Universes Beyond printings"
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
        thumbColor="#fff"
        {...{ activeThumbColor: '#fff' }}
      />
    </View>
  );
}

/** The orange galaxy badge on a Universes Beyond printing. */
export function UniversesBeyondMark({ size = 16 }: { size?: number }) {
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Universes Beyond"
      style={[styles.mark, { width: size + 10, height: size + 10, borderRadius: (size + 10) / 2 }]}>
      <Galaxy size={size} color={universesBeyondColor} strokeWidth={2.25} />
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-end' },
  toggleText: { fontSize: 15 },
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(20, 16, 12, 0.82)',
    borderWidth: 1.5,
    borderColor: universesBeyondColor,
  },
});
