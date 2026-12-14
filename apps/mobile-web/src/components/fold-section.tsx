import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A sidebar section whose heading folds it away: tap the heading (with its
 * chevron) to hide or show what's under it. Open unless `startOpen` is false.
 * A count, when given, sits at the right of the heading over a rule.
 */
export function FoldSection({
  title,
  count,
  startOpen = true,
  children,
}: {
  title: string;
  count?: number | string;
  startOpen?: boolean;
  children: ReactNode;
}) {
  const colors = usePalette();
  const [open, setOpen] = useState(startOpen);
  const Chevron = open ? ChevronDown : ChevronRight;
  const ruled = count !== undefined;
  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        onPress={() => setOpen(!open)}
        style={[styles.heading, ruled && [styles.ruled, { borderColor: colors.border }]]}>
        <Chevron size={20} color={colors.textMuted} />
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          {title}
        </Text>
        {ruled && <Text style={[styles.count, { color: colors.textMuted }]}>{count}</Text>}
      </Pressable>
      {open && children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.sm,
  },
  ruled: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: spacing.xs,
  },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
  count: { fontSize: 17, fontWeight: '600' },
});
