import { Check, ChevronDown } from 'lucide-react-native';
import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** The open list is never taller than this, and scrolls. */
const tallestMenu = 420;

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
  /**
   * Which edge the open list lines up with; 'right' for a field at the right edge of the page.
   * 'fill' is for a narrow column: the field takes the whole line and the list is as wide as it.
   */
  align?: 'left' | 'right' | 'fill';
}) {
  const colors = usePalette();
  const [open, setOpen] = useState(false);
  const field = useRef<ComponentRef<typeof View>>(null);
  // In pixels: a percentage put the list too low on iOS.
  const [fieldHeight, setFieldHeight] = useState(0);
  const [menuHeight, setMenuHeight] = useState(tallestMenu);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const toggle = () => {
    // The list ends above the bottom of the screen and scrolls from there.
    if (!open) {
      field.current?.measureInWindow((_x, y, _width, height) => {
        setMenuHeight(Math.max(160, Math.min(tallestMenu, windowHeight - insets.bottom - y - height - 20)));
      });
    }
    setOpen(!open);
  };
  const current = options.find((option) => option.value === value);
  return (
    <View
      ref={field}
      onLayout={(event) => setFieldHeight(event.nativeEvent.layout.height)}
      style={[styles.field, align !== 'left' && styles.fieldBeside, align === 'fill' && styles.fieldFill, open && styles.raised]}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? value}`}
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={[styles.button, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <Text style={[styles.value, styles.current, { color: colors.text }]}>{current?.label ?? String(value)}</Text>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      {open && (
        <ScrollView
          accessibilityRole="menu"
          nestedScrollEnabled
          style={[styles.menu, { top: fieldHeight + 4, maxHeight: menuHeight }, align !== 'right' && { left: 0 }, align !== 'left' && { right: 0 }, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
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
                <Text style={[styles.value, styles.current, { color: colors.text }]}>{option.label}</Text>
                {selected && <Check size={18} color={colors.tint} />}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  fieldFill: { width: '100%' },
  fieldBeside: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1, minWidth: 0 },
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
    minWidth: 160,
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
