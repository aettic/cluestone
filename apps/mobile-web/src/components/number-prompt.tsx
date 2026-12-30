import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Platform, TextInput, StyleSheet } from 'react-native';

import { Dialog, DialogActions, DialogButton } from '@/components/dialog';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * Asks for a whole number, to set a value by hand. iOS and iPadOS show the system text prompt;
 * elsewhere it is the usual centered dialog. Whatever is typed that isn't a whole number
 * (or is below `min`) just closes without changing anything.
 */
export function NumberPrompt({
  title,
  message,
  initial,
  min,
  onSubmit,
  onClose,
}: {
  title: string;
  message?: string;
  initial: number;
  min?: number;
  onSubmit: (value: number) => void;
  onClose: () => void;
}) {
  const latest = useRef({ onSubmit, onClose });
  useLayoutEffect(() => {
    latest.current = { onSubmit, onClose };
  });
  const native = Platform.OS === 'ios';
  const shown = useRef(false);
  useEffect(() => {
    if (!native || shown.current) return;
    shown.current = true;
    Alert.prompt(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => latest.current.onClose() },
        {
          text: 'Set',
          isPreferred: true,
          onPress: (text?: string) => {
            const value = parseWhole(text, min);
            if (value !== undefined) latest.current.onSubmit(value);
            latest.current.onClose();
          },
        },
      ],
      'plain-text',
      String(initial),
      'numbers-and-punctuation',
    );
  }, [native, title, message, initial, min]);
  if (native) return null;
  return <WebPrompt title={title} message={message} initial={initial} min={min} onSubmit={onSubmit} onClose={onClose} />;
}

/** The typed text as a whole number, or undefined. Accepts a typographic minus too. */
export function parseWhole(text: string | undefined, min?: number): number | undefined {
  const cleaned = (text ?? '').trim().replace(/[−–]/g, '-');
  if (!/^-?\d{1,9}$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  return min !== undefined && value < min ? undefined : value;
}

function WebPrompt({ title, initial, min, onSubmit, onClose }: { title: string; message?: string; initial: number; min?: number; onSubmit: (value: number) => void; onClose: () => void }) {
  const colors = usePalette();
  const [text, setText] = useState(String(initial));
  const value = parseWhole(text, min);
  const submit = () => {
    if (value === undefined) return;
    onSubmit(value);
    onClose();
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <TextInput
        autoFocus
        selectTextOnFocus
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        keyboardType="numbers-and-punctuation"
        accessibilityLabel={title}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceRaised }]}
      />
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label="Set" kind="primary" disabled={value === undefined} onPress={submit} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  input: { fontSize: 24, fontWeight: '600', textAlign: 'center', paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
});
