import { Lightbulb } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppSettings } from '@/components/app-settings';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A one-time tip. It shows until "Got it" is pressed, then stays closed on every device (the list of
 * closed tips is a synced setting) until "Show tips again" in Settings clears it. `overlay` floats the tip
 * over the screen's middle, for full-screen pages like the tracker; otherwise it sits in the page like a card.
 */
export function Tip({
  id,
  title,
  children,
  overlay,
  buttonLabel = 'Got it',
  icon,
}: {
  id: string;
  title: string;
  children: ReactNode;
  overlay?: boolean;
  buttonLabel?: string;
  icon?: ReactNode;
}) {
  const { seenTips, tipsLoaded, markTipSeen } = useAppSettings();
  const colors = usePalette();
  if (!tipsLoaded || seenTips.includes(id)) return null;
  const card = (
    <View accessibilityRole="alert" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.tint }]}>
      <View style={styles.titleRow}>
        {icon ?? <Lightbulb size={20} color={colors.tint} />}
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          {title}
        </Text>
      </View>
      <View style={styles.body}>{children}</View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={buttonLabel}
        onPress={() => markTipSeen(id)}
        style={({ pressed }) => [styles.button, { backgroundColor: colors.tint }, pressed && styles.pressed]}>
        <Text style={styles.buttonText}>{buttonLabel}</Text>
      </Pressable>
    </View>
  );
  return overlay ? (
    <View pointerEvents="box-none" style={styles.overlay}>
      {card}
    </View>
  ) : (
    card
  );
}

/** A line of a tip's text. */
export function TipText({ children }: { children: ReactNode }) {
  const colors = usePalette();
  return <Text style={[styles.text, { color: colors.textMuted }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm, maxWidth: 420, width: '100%' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, zIndex: 50 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  body: { gap: 6 },
  text: { fontSize: 15, lineHeight: 21 },
  button: { alignSelf: 'flex-end', borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: 10, marginTop: spacing.xs },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  pressed: { opacity: 0.7 },
});
