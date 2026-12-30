import { Button, Host, Menu } from '@expo/ui/swift-ui';
import { buttonStyle } from '@expo/ui/swift-ui/modifiers';
import { StyleSheet, Text, View } from 'react-native';

import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A labelled drop-down as a system menu button: the choice on the button, the options in the system's menu with a check after the current one. */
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
  align?: 'left' | 'right' | 'fill';
}) {
  const colors = usePalette();
  const current = options.find((option) => option.value === value);
  return (
    <View style={[styles.field, align === 'left' && styles.stacked, align === 'fill' && styles.fill]}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <Host matchContents>
        <Menu label={current?.label ?? String(value)} systemImage="chevron.up.chevron.down" modifiers={[buttonStyle('glass')]}>
          {options.map((option) => (
            <Button key={String(option.value)} label={option.value === value ? `${option.label} ✓` : option.label} onPress={() => onChange(option.value)} />
          ))}
        </Menu>
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: spacing.xs },
  fill: { alignSelf: 'stretch' },
  label: { fontSize: 15, fontWeight: '600' },
});
