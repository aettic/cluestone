import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A labelled text box in the app's style. */
export function TextField({ label, error, style, ...props }: TextInputProps & { label: string; error?: string }) {
  const colors = usePalette();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceRaised, borderColor: error ? '#e5534b' : colors.border }, style]}
        {...props}
      />
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: '600' },
  input: { fontSize: 17, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  error: { color: '#e5534b', fontSize: 14 },
});
