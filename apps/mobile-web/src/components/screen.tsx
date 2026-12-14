import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useToolbarInset } from '@/components/toolbar-inset';
import { maxContentWidth, radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A scrolling page with a title, centered and width-limited for iPad and web.
 * It scrolls under the floating toolbar, starting just below it.
 */
export function Screen({
  title,
  showTitle = true,
  maxWidth = maxContentWidth,
  titleAction,
  children,
}: {
  title: string;
  /** Off for pages whose content explains itself, like the deck gallery. */
  showTitle?: boolean;
  maxWidth?: number;
  /** A button on the title's line, at the right. */
  titleAction?: ReactNode;
  children: ReactNode;
}) {
  const colors = usePalette();
  const inset = useToolbarInset();
  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: inset + spacing.md }]}>
        <View style={[styles.content, { maxWidth }]} aria-label={showTitle ? undefined : title}>
          {showTitle && (
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                {title}
              </Text>
              {titleAction && <View style={styles.titleAction}>{titleAction}</View>}
            </View>
          )}
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** A rounded panel for grouping content. */
export function Card({ children }: { children: ReactNode }) {
  const colors = usePalette();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>{children}</View>;
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const colors = usePalette();
  return <Text style={[styles.body, { color: muted ? colors.textMuted : colors.text }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', padding: spacing.md },
  content: { width: '100%', gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  titleAction: { flexShrink: 0 },
  title: { flexShrink: 1, fontSize: 32, fontWeight: '700' },
  card: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.sm },
  body: { fontSize: 16, lineHeight: 22 },
});
