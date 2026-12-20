import { Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Turns off the browser's own rectangular focus outline; the box around the field shows focus instead. */
export const noWebOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : undefined;

/** The X at the end of a text box that empties it. */
export function ClearButton({ visible, onPress }: { visible: boolean; onPress: () => void }) {
  const colors = usePalette();
  if (!visible) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Clear text" onPress={onPress} hitSlop={8} style={[styles.clear, { backgroundColor: colors.textMuted }]}>
      <X size={12} strokeWidth={3} color={colors.surfaceRaised} />
    </Pressable>
  );
}

/**
 * A search box: a magnifier, the text, a spinner while searching, and an X
 * that clears the text. The rounded box itself lights up on focus (on the web
 * too, in place of the browser's rectangle around the bare text).
 */
export function SearchField({
  value,
  onChangeText,
  busy,
  style,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & { value: string; onChangeText: (text: string) => void; busy?: boolean }) {
  const colors = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceRaised, borderColor: focused ? colors.tint : colors.border }, focused && styles.focused, style]}>
      <Search size={20} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={colors.textMuted}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[styles.input, { color: colors.text }, noWebOutline]}
        {...props}
      />
      {busy && <ActivityIndicator />}
      <ClearButton visible={value.length > 0} onPress={() => onChangeText('')} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  focused: { borderWidth: 2, paddingHorizontal: 12 - 2 + StyleSheet.hairlineWidth },
  input: { flex: 1, minWidth: 0, fontSize: 17, paddingVertical: 12 },
  clear: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
