import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export interface SwitchOption<Key extends string> {
  key: Key;
  label: string;
  Icon?: LucideIcon;
  /** Icon only; the label still names it for screen readers. */
  iconOnly?: boolean;
}

/**
 * A pill-shaped switch between views, the chosen one filled in teal. On iPhone Duo this
 * stands in for the toolbar's switch: Apple keeps segmented controls in the page, because
 * they are too wide for the side bar.
 */
export function SegmentedSwitch<Key extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly SwitchOption<Key>[];
  value: Key;
  onChange: (key: Key) => void;
}) {
  const colors = usePalette();
  return (
    <View accessibilityRole="tablist" style={[styles.track, { backgroundColor: withAlpha(colors.surfaceRaised, 0.55) }]}>
      {options.map(({ key, label, Icon, iconOnly }) => {
        const selected = key === value;
        const color = selected ? '#fff' : colors.textMuted;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => onChange(key)}
            style={({ pressed }) => [styles.option, selected && { backgroundColor: colors.tint }, pressed && styles.pressed]}>
            {Icon && <Icon size={18} strokeWidth={2} color={color} />}
            {!iconOnly && <Text style={[styles.text, { color }]}>{label}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', borderRadius: 22, padding: 4, gap: 2 },
  option: { height: 36, minWidth: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 18 },
  text: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
