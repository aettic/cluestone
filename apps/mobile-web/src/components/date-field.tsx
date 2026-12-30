import DateTimePicker from '@react-native-community/datetimepicker';
import { CalendarDays } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDay, parseDay } from '@/components/date-field-days';
import { Dialog, DialogActions, DialogButton } from '@/components/dialog';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { useScheme } from '@/theme/color-scheme';

/**
 * A labelled date, picked with the system's calendar. On iOS the calendar
 * sits inline in the app's own dialog (iOS's compact pop-up closed at once
 * there, with the status bar hidden app-wide); Android uses its date dialog.
 * The value is a day as YYYY-MM-DD. (The web version is date-field.web.tsx.)
 */
export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const colors = usePalette();
  const scheme = useScheme();
  const [open, setOpen] = useState(false);
  // The day being picked in the iOS dialog, kept until Done.
  const [draft, setDraft] = useState<Date>();
  const date = useMemo(() => parseDay(value) ?? new Date(), [value]);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        onPress={() => {
          setDraft(date);
          setOpen(true);
        }}
        style={[styles.button, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <CalendarDays size={20} color={colors.text} />
        <Text style={[styles.value, { color: colors.text }]}>{value}</Text>
      </Pressable>
      {open && Platform.OS === 'ios' && (
        <Dialog title={label} onClose={() => setOpen(false)} maxWidth={400}>
          <DateTimePicker
            value={draft ?? date}
            mode="date"
            display="inline"
            accentColor={colors.tint}
            themeVariant={scheme === 'light' ? 'light' : 'dark'}
            onValueChange={(_event, picked) => setDraft(picked)}
            style={styles.calendar}
          />
          <DialogActions>
            <DialogButton label="Cancel" onPress={() => setOpen(false)} />
            <DialogButton
              label="Done"
              kind="primary"
              onPress={() => {
                setOpen(false);
                if (draft) onChange(formatDay(draft));
              }}
            />
          </DialogActions>
        </Dialog>
      )}
      {open && Platform.OS !== 'ios' && (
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
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: '600' },
  calendar: { alignSelf: 'stretch', height: 340 },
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
