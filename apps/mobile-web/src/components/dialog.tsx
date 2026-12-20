import { Check, type LucideIcon } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { noHover } from '@/components/hover';
import { isNativeChrome } from '@/components/use-small-screen';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A centered dialog over a dimmed backdrop. Tapping the backdrop or pressing
 * Escape (web) or Back (Android) closes it.
 */
export function Dialog({
  title,
  onClose,
  children,
  maxWidth = 440,
  showTitle = true,
  banner,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Wider for the card dialog, which puts the card beside its details. */
  maxWidth?: number;
  /** Off when the content shows its own heading; the title still names the dialog for screen readers. */
  showTitle?: boolean;
  /** Content across the top of the dialog, edge to edge (an image, say), clipped to the dialog's rounded corners. */
  banner?: ReactNode;
}) {
  const colors = usePalette();
  // On iOS every dialog is a full screen of its own (the system's modal), kept inside the safe areas.
  if (Platform.OS === 'ios') {
    return (
      <Modal presentationStyle="fullScreen" animationType="slide" onRequestClose={onClose}>
        <SafeAreaProvider>
          <FullScreenDialog title={title} maxWidth={maxWidth} showTitle={showTitle} banner={banner}>
            {children}
          </FullScreenDialog>
        </SafeAreaProvider>
      </Modal>
    );
  }
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* The backdrop is a sibling of the panel, not its parent, so the panel's buttons aren't nested in a button. */}
        <Pressable accessibilityLabel="Close" accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={onClose} {...noHover} />
        <View
          aria-modal
          role="dialog"
          aria-label={title}
          style={[
            styles.panel,
            {
              maxWidth,
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
            banner ? styles.withBanner : undefined,
          ]}>
          {banner ? (
            <BannerScroll banner={banner}>
              {showTitle && (
                <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                  {title}
                </Text>
              )}
              {children}
            </BannerScroll>
          ) : (
            <>
              {showTitle && (
                <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                  {title}
                </Text>
              )}
              {/* Tall dialogs (Players with partners) scroll instead of running off short screens. */}
              <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} {...keyboardScroll}>
                {children}
              </ScrollView>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/** Scrolling that keeps a focused text box clear of the iOS keyboard, and lets taps reach buttons while it is up. */
export const keyboardScroll = {
  automaticallyAdjustKeyboardInsets: true,
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: Platform.OS === 'ios' ? 'interactive' : 'on-drag',
} as const;

/** The iOS dialog: the whole screen, inside the safe areas (the Dynamic Island, home bar, Duo's side bar). */
function FullScreenDialog({
  title,
  maxWidth,
  showTitle,
  banner,
  children,
}: {
  title: string;
  maxWidth: number;
  showTitle: boolean;
  banner?: ReactNode;
  children: ReactNode;
}) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View
      aria-modal
      role="dialog"
      aria-label={title}
      style={[
        styles.fullScreen,
        // Art across the top runs under the status bar; everything else stays inside the safe area.
        { backgroundColor: colors.surface, paddingTop: banner ? 0 : insets.top, paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom },
      ]}>
      <View style={[styles.fullScreenPanel, { maxWidth }, !banner && styles.fullScreenPadding]}>
        {banner ? (
          <BannerScroll banner={banner}>
            {showTitle && (
              <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                {title}
              </Text>
            )}
            {children}
          </BannerScroll>
        ) : (
          <>
            {showTitle && (
              <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                {title}
              </Text>
            )}
            <ScrollView style={styles.fullScreenBody} contentContainerStyle={styles.bodyContent} {...keyboardScroll}>
              {children}
            </ScrollView>
          </>
        )}
      </View>
    </View>
  );
}

// Banner art keeps the gallery tiles' shape (32:19), so it shows the same crop.
const bannerAspect = 32 / 19;

/**
 * A dialog body with art across the top that scrolls away with everything else, at half
 * speed (parallax): the art drifts down behind the content, which slides up over it.
 */
function BannerScroll({ banner, children }: { banner: ReactNode; children: ReactNode }) {
  const colors = usePalette();
  const [width, setWidth] = useState(0);
  const [scrollY] = useState(() => new Animated.Value(0));
  const height = width / bannerAspect;
  // Pulling down past the top (iOS bounce) keeps the art pinned; scrolling down moves it at half speed.
  const translateY = height
    ? scrollY.interpolate({ inputRange: [-height, 0, height], outputRange: [-height, 0, height / 2], extrapolate: 'clamp' })
    : 0;
  return (
    <Animated.ScrollView
      style={styles.body}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: Platform.OS !== 'web' })}
      scrollEventThrottle={16}
      {...keyboardScroll}>
      <Animated.View style={[styles.banner, { height, transform: [{ translateY }] }]}>{banner}</Animated.View>
      <View style={[styles.bannerContent, { backgroundColor: colors.surface }]}>{children}</View>
    </Animated.ScrollView>
  );
}

/** A row of buttons, laid out evenly. */
export function DialogActions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

export function DialogButton({
  label,
  onPress,
  kind = 'normal',
  selected,
  disabled,
  accessibilityLabel,
  icon: Icon,
  fit,
  save,
}: {
  label: string;
  onPress: () => void;
  kind?: 'normal' | 'primary' | 'warning';
  /** Shown before the label. */
  icon?: LucideIcon;
  /** Sized to its label instead of sharing a row evenly, for a lone button beside a heading. */
  fit?: boolean;
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  /**
   * A Save button. On iPhone Duo it is a round checkmark in the app's accent, like Notes' check,
   * instead of a wide labelled button; the label still names it for screen readers.
   */
  save?: boolean;
}) {
  const colors = usePalette();
  if (save && isNativeChrome) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [styles.saveCheck, { backgroundColor: colors.tint }, pressed && styles.pressed, disabled && styles.disabled]}>
        <Check size={24} strokeWidth={2.5} color="#fff" />
      </Pressable>
    );
  }
  const fill = kind === 'warning' ? '#b3362f' : kind === 'primary' || selected ? colors.accent : colors.surfaceRaised;
  const text = kind === 'warning' ? '#fff' : kind === 'primary' || selected ? colors.background : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        fit && styles.fit,
        { backgroundColor: fill, borderColor: colors.border },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      {Icon && <Icon size={18} color={text} />}
      <Text style={[styles.buttonText, { color: text }]}>{label}</Text>
    </Pressable>
  );
}

export function DialogText({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const colors = usePalette();
  return <Text style={[styles.text, { color: muted ? colors.textMuted : colors.text }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    backgroundColor: 'rgba(0,0,0,0.6)',
    cursor: 'auto',
  },
  // A banner at the top sits flush with the panel's edges, so the panel clips it to its rounded corners.
  withBanner: { overflow: 'hidden', padding: 0 },
  banner: { width: '100%', zIndex: 0 },
  // Drawn over the banner as it drifts down, so the art passes behind the settings.
  bannerContent: { padding: spacing.lg, gap: spacing.md, zIndex: 1 },
  panel: {
    width: '100%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '100%',
    cursor: 'auto',
  },
  fullScreen: { flex: 1 },
  fullScreenPanel: { flex: 1, width: '100%', alignSelf: 'center', gap: spacing.md },
  fullScreenPadding: { padding: spacing.md },
  fullScreenBody: { flex: 1 },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { gap: spacing.md },
  title: { fontSize: 20, fontWeight: '700' },
  text: { fontSize: 16, lineHeight: 22 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  saveCheck: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  button: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fit: { flexGrow: 0, flexBasis: 'auto' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
