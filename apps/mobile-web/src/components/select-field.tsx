import { Check, ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A labelled drop-down: a button showing the choice, with the options in a list that opens under it. */
export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
  align = 'left',
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Which edge the open list lines up with; 'right' for a field at the right edge of the page. */
  align?: 'left' | 'right';
}) {
  const colors = usePalette();
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <View style={[styles.field, align === 'right' && styles.fieldRight, open && styles.raised]}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? value}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={[styles.button, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <Text style={[styles.value, styles.current, { color: colors.text }]}>{current?.label ?? String(value)}</Text>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      {open && (
        <View accessibilityRole="menu" style={[styles.menu, align === 'right' ? { left: undefined, right: 0 } : null, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={String(option.value)}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                onPress={() => {
                  setOpen(false);
                  onChange(option.value);
                }}
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                  styles.option,
                  (pressed || hovered) && { backgroundColor: colors.surface },
                ]}>
                <Text style={[styles.value, { color: colors.text }]}>{option.label}</Text>
                {selected && <Check size={18} color={colors.tint} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  fieldRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1, minWidth: 0 },
  // The open list sits above what follows.
  raised: { zIndex: 10 },
  label: { fontSize: 14, fontWeight: '600' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    flexShrink: 1,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  value: { fontSize: 17 },
  // A long choice wraps in a narrow column instead of running out of it.
  current: { flexShrink: 1 },
  menu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: 4,
    minWidth: 160,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: 12, paddingVertical: 9 },
});
