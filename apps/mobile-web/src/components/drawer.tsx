import { keyboardScroll } from '@/components/dialog';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideInUp, SlideOutDown, SlideOutUp } from 'react-native-reanimated';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A drawer that slides up from the bottom of the screen over a dimmed backdrop, as a smooth
 * alternative to a centered dialog. Put it last inside a full-size parent; tapping the
 * backdrop closes it.
 */
export function Drawer({
  title,
  onClose,
  children,
  from = 'bottom',
  inline,
  topInset = 0,
  color,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** The edge it slides in from (and back out to). */
  from?: 'top' | 'bottom';
  /** Fills only its parent (a seat) instead of anchoring to the screen's bottom with a handle. */
  inline?: boolean;
  /** Inline only: room kept clear at the top (the center button's reach into the seat). */
  topInset?: number;
  /** Inline only: the seat's color, used as the background instead of the neutral surface. */
  color?: string;
}) {
  const colors = usePalette();
  const top = from === 'top';
  return (
    <View style={[styles.root, top && inline && styles.rootTop]} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(200)} style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <Animated.View
        entering={(top ? SlideInUp : SlideInDown).duration(300)}
        exiting={(top ? SlideOutUp : SlideOutDown).duration(240)}
        aria-modal
        role="dialog"
        aria-label={title}
        style={[styles.sheet, inline && styles.inlineSheet, { backgroundColor: inline && color ? color : colors.surface, borderColor: colors.border }]}>
        {!inline && <View style={[styles.handle, { backgroundColor: colors.border }]} />}
        {inline ? (
          // A seat's drawer never scrolls up or down: swiping that way opens and closes it. The top inset keeps
          // everything clear of the Next turn button, which reaches into the seat.
          <View style={[styles.content, styles.inlineContent, styles.inlineFixed, { paddingTop: spacing.md + topInset }]}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {title}
            </Text>
            {children}
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content} {...keyboardScroll}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {title}
            </Text>
            {children}
          </ScrollView>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 20 },
  rootTop: { justifyContent: 'flex-start' },
  inlineSheet: { height: '100%', maxHeight: '100%', borderRadius: radius.lg - 3, paddingTop: 0 },
  inlineFixed: { flex: 1, overflow: 'hidden' },
  inlineContent: { padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.md },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: spacing.xs },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  title: { fontSize: 20, fontWeight: '700' },
});
