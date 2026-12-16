import DateTimePicker from '@react-native-community/datetimepicker';
import { CalendarDays } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { formatDay, parseDay } from '@/components/date-field-days';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A labelled date, picked with the system's calendar: iOS's compact date
 * button that opens its calendar, or Android's date dialog. The value is a
 * day as YYYY-MM-DD. (The web version is date-field.web.tsx.)
 */
export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const colors = usePalette();
  const scheme = useColorScheme();
  const [open, setOpen] = useState(false);
  const date = parseDay(value) ?? new Date();

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      {Platform.OS === 'ios' ? (
        <View style={styles.row}>
          <DateTimePicker
            accessibilityLabel={label}
            value={date}
            mode="date"
            display="compact"
            accentColor={colors.tint}
            themeVariant={scheme === 'light' ? 'light' : 'dark'}
            onValueChange={(_event, picked) => onChange(formatDay(picked))}
          />
        </View>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${value}`}
            onPress={() => setOpen(true)}
            style={[styles.button, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
            <CalendarDays size={20} color={colors.text} />
            <Text style={[styles.value, { color: colors.text }]}>{value}</Text>
          </Pressable>
          {open && (
            <DateTimePicker
              value={date}
              mode="date"
              onValueChange={(_event, picked) => {
                setOpen(false);
                onChange(formatDay(picked));
              }}
              onDismiss={() => setOpen(false)}
            />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  value: { fontSize: 17 },
});
