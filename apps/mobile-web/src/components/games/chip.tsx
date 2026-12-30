import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A choice that sizes to its label, for picking from a list of names that wraps. */
export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  icon: Icon,
}: {
  label: string;
  /** An icon before the label. */
  icon?: LucideIcon;
  selected?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        Icon && styles.withIcon,
        { backgroundColor: selected ? colors.accent : colors.surfaceRaised, borderColor: colors.border },
        pressed && styles.pressed,
      ]}>
      {Icon && <Icon size={17} color={selected ? colors.background : colors.text} />}
      <Text numberOfLines={1} style={[styles.text, { color: selected ? colors.background : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '100%',
  },
  withIcon: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12 },
  text: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
