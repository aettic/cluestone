import { createElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { useScheme } from '@/theme/color-scheme';

/**
 * A labelled date, picked with the browser's own calendar (an HTML date
 * input; Safari shows its calendar pop-up). The value is a day as YYYY-MM-DD.
 */
export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const colors = usePalette();
  const scheme = useScheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      {createElement('input', {
        type: 'date',
        'aria-label': label,
        value,
        // Cleared or half-typed dates are ignored; the last full date stays.
        onChange: (event: { target: { value: string } }) => {
          if (event.target.value) onChange(event.target.value);
        },
        style: {
          alignSelf: 'flex-start',
          // The same system font as the app's text (an input doesn't inherit it by default).
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          fontSize: 17,
          padding: '9px 12px',
          borderRadius: radius.sm,
          border: `1px solid ${colors.border}`,
          color: colors.text,
          backgroundColor: colors.surfaceRaised,
          colorScheme: scheme === 'light' ? 'light' : 'dark',
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs, alignItems: 'flex-start' },
  label: { fontSize: 14, fontWeight: '600' },
});
