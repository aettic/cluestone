import { keyboardScroll } from '@/components/dialog';
import { type ReactNode, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, SlideInUp, SlideOutDown, SlideOutUp, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useSeatDrag } from '@/components/seat-swipe';

import { palette, radius, spacing } from '@/theme/colors';
import { PaletteOverride, usePalette } from '@/theme/use-palette';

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
  open = true,
  onClosed,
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
  /** Inline only: whether it is open. It starts out of sight under the finger that is dragging it in, and slides to where this says. */
  open?: boolean;
  /** Inline only: it has slid out of sight (after `open` went off). */
  onClosed?: () => void;
}) {
  const colors = usePalette();
  const top = from === 'top';
  const seatDrag = useSeatDrag();
  const ownDrag = useSharedValue(0);
  const ownHeight = useSharedValue(0);
  const ownFace = useSharedValue(0);
  const drag = seatDrag?.dragY ?? ownDrag;
  const height = seatDrag?.height ?? ownHeight;
  const faceY = seatDrag?.faceY ?? ownFace;
  // How much of the drawer has been uncovered, in points: 0 while the seat's face still covers it, the seat's whole height
  // once the face has slid away. The finger adds to it while a swipe is in progress.
  const edge = top ? -1 : 1;
  const revealed = useSharedValue(0);
  const settled = useRef(false);
  const closed = useRef(onClosed);
  useEffect(() => {
    closed.current = onClosed;
  }, [onClosed]);
  const done = () => closed.current?.();
  useEffect(() => {
    if (!inline) return;
    // Opening starts with the drag itself, so its first run does nothing.
    if (!settled.current) {
      settled.current = true;
      if (!open) return;
    }
    const h = height.get() || 1;
    // Keep what the finger has uncovered so far, then settle open or shut from there.
    const here = Math.max(0, Math.min(h, revealed.get() - edge * drag.get()));
    drag.set(0);
    revealed.set(here);
    if (open) revealed.set(withTiming(h, { duration: 300, easing: Easing.out(Easing.cubic) }));
    else
      revealed.set(
        withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }, (finished) => {
          if (finished) scheduleOnRN(done);
        }),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // The seat's face slides away by that much, up for a drawer from the bottom and down for one from the top.
  useAnimatedReaction(
    () => Math.max(0, Math.min(height.get() || 1, revealed.get() - edge * drag.get())),
    (amount) => {
      if (inline) faceY.set(-edge * amount);
    },
  );
  useEffect(
    () => () => {
      if (inline) faceY.set(0);
    },
    [inline, faceY],
  );
  return (
    <View style={[styles.root, top && inline && styles.rootTop, inline && styles.rootInline]} pointerEvents="box-none">
      {!inline && (
        <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(200)} style={styles.backdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
      )}
      {inline ? (
        // Under the seat's face, which slides away from it, so it never covers the face.
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View
            aria-modal
            role="dialog"
            aria-label={title}
            style={[styles.sheet, styles.inlineSheet, { backgroundColor: color ?? colors.surface, borderColor: colors.border }]}>
            {/* A seat's drawer never scrolls up or down: swiping that way opens and closes it. The top inset keeps
                everything clear of the Next turn button, which reaches into the seat. */}
            <PaletteOverride.Provider value={palette.dark}>
              <View style={[styles.content, styles.inlineContent, styles.inlineFixed, { paddingTop: spacing.md + topInset }]}>
                <Text accessibilityRole="header" style={[styles.title, { color: palette.dark.text }]}>
                  {title}
                </Text>
                {children}
              </View>
            </PaletteOverride.Provider>
          </View>
        </View>
      ) : (
        <Animated.View
          entering={(top ? SlideInUp : SlideInDown).duration(300)}
          exiting={(top ? SlideOutUp : SlideOutDown).duration(240)}
          aria-modal
          role="dialog"
          aria-label={title}
          style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <ScrollView contentContainerStyle={styles.content} {...keyboardScroll}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {title}
            </Text>
            {children}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 20 },
  rootTop: { justifyContent: 'flex-start' },
  // Inline, the drawer is a layer of its seat beneath the face, not on top of it.
  rootInline: { zIndex: 0 },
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
