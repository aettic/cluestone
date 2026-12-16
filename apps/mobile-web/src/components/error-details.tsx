import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * The technical text behind a problem, folded away under "Show details". Screens say
 * what went wrong in a plain sentence; this keeps the raw message (selectable, so it can
 * be copied into a bug report) without showing it to everyone.
 */
export function ErrorDetails({ detail }: { detail?: string }) {
  const colors = usePalette();
  const [open, setOpen] = useState(false);
  if (!detail) return null;
  return (
    <View style={styles.wrap}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((value) => !value)} hitSlop={8}>
        <Text style={[styles.toggle, { color: colors.tint }]}>{open ? 'Hide details' : 'Show details'}</Text>
      </Pressable>
      {open ? (
        <Text selectable style={[styles.detail, { color: colors.textMuted, borderColor: colors.border }]}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

/** The raw message of anything thrown, for ErrorDetails and the console. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Messages that come from the database engine, the network layer or a programming slip, not
// from Cluestone's own plain-language checks ("A deck needs a name.").
const technical =
  /sqlite|sql|constraint|trigger|execution|statement|NativeStatement|finalize|no such|syntax error|database is locked|disk i\/o|powersync|jwt|undefined is not|null is not|cannot read prop|is not a function|is not an object|unexpected token|json|typeerror|referenceerror|network request failed|failed to fetch|load failed|\bat \w+ \(|\n/i;

/**
 * A sentence fit to show for anything thrown. Cluestone's own messages pass through as they
 * are; technical ones (or very long ones) become `fallback`, and the raw text goes to the
 * console for debugging instead of the screen.
 */
export function describeError(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  const text = errorText(error).trim();
  if (text && text.length <= 160 && !technical.test(text)) return text;
  console.warn(fallback, error);
  return fallback;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, alignItems: 'flex-start' },
  toggle: { fontSize: 14, fontWeight: '600' },
  detail: {
    alignSelf: 'stretch',
    fontSize: 12,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' }),
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 6,
    padding: spacing.sm,
  },
});
