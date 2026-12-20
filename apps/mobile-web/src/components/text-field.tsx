import { useState } from 'react';
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { ClearButton, noWebOutline } from '@/components/search-field';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A labelled text box in the app's style. `clearable` adds an X that empties
 * it (for search boxes). The box's own rounded border shows focus.
 */
export function TextField({
  label,
  error,
  style,
  clearable,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & { label: string; error?: string; clearable?: boolean }) {
  const colors = usePalette();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? '#e5534b' : focused ? colors.tint : colors.border;
  const showClear = !!clearable && !!props.value && !!props.onChangeText;
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.textMuted}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surfaceRaised, borderColor },
            focused && styles.focused,
            showClear && styles.roomForClear,
            noWebOutline,
            style,
          ]}
          {...props}
        />
        {showClear && (
          <View style={styles.clear}>
            <ClearButton visible onPress={() => props.onChangeText?.('')} />
          </View>
        )}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: '600' },
  input: { fontSize: 17, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  // A thicker ring while typing; the padding shrinks to match so the text doesn't shift.
  focused: { borderWidth: 2, paddingHorizontal: 10 + StyleSheet.hairlineWidth, paddingVertical: 8 + StyleSheet.hairlineWidth },
  roomForClear: { paddingRight: 40 },
  clear: { position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center' },
  error: { color: '#e5534b', fontSize: 14 },
});
