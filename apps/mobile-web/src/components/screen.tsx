import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { keyboardScroll } from '@/components/dialog';
import { useToolbarInset } from '@/components/toolbar-inset';
import { PageSafeArea } from '@/components/page-safe-area';
import { useToolbarBack } from '@/components/toolbar-actions';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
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
  back,
  children,
}: {
  title: string;
  /** Off for pages whose content explains itself, like the deck gallery. */
  showTitle?: boolean;
  maxWidth?: number;
  /** A button on the title's line, at the right. */
  titleAction?: ReactNode;
  /** A back arrow left of the title, as on the deck page; the title is then the deck name's size. */
  back?: { label: string; onPress: () => void };
  children: ReactNode;
}) {
  const colors = usePalette();
  const inset = useToolbarInset();
  // On iPhone Duo Back is the first button in the side bar, so the page doesn't draw its own.
  useToolbarBack(isNativeChrome ? back : undefined);
  return (
    <PageSafeArea edges={pageEdges()} style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScrollView
        {...keyboardScroll}
        // On iPhone Duo iOS itself keeps the content clear of the top bar and the floating tab bar, the
        // same on every page however it is nested, so no measured insets are involved.
        contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined}
        contentContainerStyle={[styles.scroll, { paddingTop: (isNativeChrome ? 0 : inset) + spacing.md }]}
      >
        <View style={[styles.content, { maxWidth }]} aria-label={showTitle ? undefined : title}>
          {showTitle && (
            <View style={styles.titleRow}>
              {back && !isNativeChrome && (
                <Pressable accessibilityRole="button" accessibilityLabel={back.label} onPress={back.onPress} style={styles.back} hitSlop={8}>
                  <ChevronLeft size={26} color={colors.text} />
                </Pressable>
              )}
              <Text accessibilityRole="header" style={[styles.title, back && styles.titleWithBack, { color: colors.text }]}>
                {title}
              </Text>
              {titleAction && <View style={styles.titleAction}>{titleAction}</View>}
            </View>
          )}
          {children}
        </View>
      </ScrollView>
    </PageSafeArea>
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
  // Raised so a drop-down opening from the title line sits over the content below.
  titleAction: { flexShrink: 0, zIndex: 10 },
  title: { flexShrink: 1, flexGrow: 1, fontSize: 32, fontWeight: '700' },
  titleWithBack: { fontSize: 26 },
  back: { padding: 2 },
  card: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.sm },
  body: { fontSize: 16, lineHeight: 22 },
});
