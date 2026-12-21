import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { mixColors, radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A dashed "add one" tile: on hover it brightens and turns solid. A border can't animate from
 * dashed to solid, so a solid outline on top fades in over the dashed one. `style` sizes it.
 */
export function NewTile({ label, text, onPress, style }: { label: string; text: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const colors = usePalette();
  const [hovered, setHovered] = useState(false);
  const ink = hovered ? colors.text : colors.textMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.tile,
        styles.fade,
        { borderColor: colors.border, backgroundColor: hovered ? mixColors(colors.background, colors.surface, 0.5) : 'transparent' },
        style,
        pressed && styles.pressed,
      ]}>
      <View pointerEvents="none" style={[styles.solid, styles.fade, { borderColor: colors.textMuted, opacity: hovered ? 1 : 0 }]} />
      <Plus size={40} color={ink} />
      <Text style={[styles.text, styles.fade, { color: ink }]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: radius.lg,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  text: { fontSize: 18, fontWeight: '700' },
  // Sits exactly over the dashed border.
  solid: { position: 'absolute', top: -2, left: -2, right: -2, bottom: -2, borderRadius: radius.lg, borderWidth: 2 },
  fade: Platform.select({
    web: {
      transitionProperty: 'opacity, background-color, color',
      transitionDuration: '200ms',
      transitionTimingFunction: 'ease',
    } as object,
    default: {},
  }),
  pressed: { opacity: 0.7 },
});
