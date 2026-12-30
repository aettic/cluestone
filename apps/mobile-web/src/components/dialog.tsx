import { Check, type LucideIcon } from 'lucide-react-native';
import { Children, type ReactElement, type ReactNode, isValidElement, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Alert, Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { NativeDialogContext, type StripItem, adoptDialogScreen, removeDialogEntry, setDialogEntry } from '@/components/dialog-host';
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
  // On iOS and iPadOS a dialog is a native screen (see dialog-host.tsx).
  if (Platform.OS === 'ios') return <NativeDialog title={title} onClose={onClose} maxWidth={maxWidth} showTitle={showTitle} banner={banner}>{children}</NativeDialog>;
  return (
    <Modal transparent animationType="fade" supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']} onRequestClose={onClose}>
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

/**
 * A short confirmation that asks one question. On iOS and iPadOS it is the system alert pop-up;
 * elsewhere it is the usual centered dialog. Use it for small yes/no prompts ("Reset game?",
 * "Delete X?"); keep `Dialog` for anything with a form or a list.
 */
export function ConfirmDialog({
  title,
  message,
  detail,
  confirmLabel,
  destructive = true,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  /** A second, quieter line (a hint such as "archive it instead"). On iOS it joins the alert's message. */
  detail?: string;
  confirmLabel: string;
  /** Red (the default), for something that can't be taken back; off for a plain confirmation. */
  destructive?: boolean;
  /** Runs when confirmed. The prompt does not close itself: close it here, as `Dialog` buttons do. */
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const latest = useRef({ onConfirm, onClose });
  useLayoutEffect(() => {
    latest.current = { onConfirm, onClose };
  });
  const shown = useRef(false);
  const native = Platform.OS === 'ios';
  useEffect(() => {
    if (!native || shown.current) return;
    shown.current = true;
    Alert.alert(title, detail ? `${message}\n\n${detail}` : message, [
      { text: 'Cancel', style: 'cancel', onPress: () => latest.current.onClose() },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => void latest.current.onConfirm() },
    ]);
  }, [native, title, message, detail, confirmLabel, destructive]);
  if (native) return null;
  return (
    <Dialog title={title} onClose={onClose}>
      <DialogText>{message}</DialogText>
      {detail ? <DialogText muted>{detail}</DialogText> : null}
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label={confirmLabel} kind={destructive ? 'warning' : 'primary'} onPress={() => void onConfirm()} />
      </DialogActions>
    </Dialog>
  );
}

/** A one-button message. System alert on iOS and iPadOS, centered dialog elsewhere. */
export function NoticeDialog({ title, message, onClose }: { title: string; message: string; onClose: () => void }) {
  const latest = useRef(onClose);
  useLayoutEffect(() => {
    latest.current = onClose;
  });
  const shown = useRef(false);
  const native = Platform.OS === 'ios';
  useEffect(() => {
    if (!native || shown.current) return;
    shown.current = true;
    Alert.alert(title, message, [{ text: 'OK', onPress: () => latest.current() }]);
  }, [native, title, message]);
  if (native) return null;
  return (
    <Dialog title={title} onClose={onClose}>
      <DialogText>{message}</DialogText>
      <DialogActions>
        <DialogButton label="OK" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

/** Scrolling that keeps a focused text box clear of the iOS keyboard, and lets taps reach buttons while it is up. */
export const keyboardScroll = {
  automaticallyAdjustKeyboardInsets: true,
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: Platform.OS === 'ios' ? 'interactive' : 'on-drag',
} as const;

// Banner art keeps the gallery tiles' shape (32:19), so it shows the same crop.
const bannerAspect = 32 / 19;

/**
 * A dialog body with art across the top that scrolls away with everything else, at half
 * speed (parallax): the art drifts down behind the content, which slides up over it. `inset` is
 * the side margins the content keeps clear of (iPhone Duo's side bar); the art itself runs full width.
 */
export function BannerScroll({ banner, children, inset }: { banner: ReactNode; children: ReactNode; inset?: { left: number; right: number } }) {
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
      <View style={[styles.bannerContent, { backgroundColor: colors.surface }, inset && { paddingLeft: spacing.lg + inset.left, paddingRight: spacing.lg + inset.right }]}>
        {children}
      </View>
    </Animated.ScrollView>
  );
}

/** iOS: registers the dialog's content for its screen, and opens that screen while the dialog is shown. */
function NativeDialog(props: { title: string; onClose: () => void; maxWidth: number; showTitle: boolean; banner?: ReactNode; children: ReactNode }) {
  const id = useId();
  const router = useRouter();
  // The latest content, every render, before the screen asks for it.
  useLayoutEffect(() => setDialogEntry(id, props));
  useEffect(() => {
    // A dialog replacing another reuses its screen; otherwise open a new one.
    if (!adoptDialogScreen(id)) router.push({ pathname: '/dialog' as never, params: { id } } as never);
    return () => removeDialogEntry(id);
  }, [id, router]);
  return null;
}

/**
 * A row of buttons, laid out evenly. In an iOS dialog's screen its buttons (other than `fit`
 * ones, which belong in the content) move to the navigation bar instead.
 */
export function DialogActions({ children, equalHeight }: { children: ReactNode; /** Buttons in a row share the tallest one's height, even when a long label wraps. */ equalHeight?: boolean }) {
  const native = useContext(NativeDialogContext);
  const id = useId();
  const all = Children.toArray(children);
  const inBar = (child: ReactNode): child is ReactElement<ButtonProps> =>
    isValidElement(child) && child.type === DialogButton && !(child.props as ButtonProps).fit && (child.props as ButtonProps).selected === undefined;
  const barButtons = native ? all.filter(inBar) : [];
  const latest = useRef(barButtons);
  useLayoutEffect(() => {
    latest.current = barButtons;
  });
  const signature = barButtons.map((button) => [button.props.label, button.props.kind, button.props.save, button.props.disabled].join('|')).join(',');
  useEffect(() => {
    if (!native) return;
    const items: StripItem[] = latest.current.map((button, index) => ({
      key: `${id}-${index}`,
      label: button.props.label,
      kind: button.props.kind,
      save: button.props.save,
      disabled: button.props.disabled,
      press: () => latest.current[index]?.props.onPress(),
    }));
    native.setStrip(id, items);
    return () => native.setStrip(id, []);
  }, [native, id, signature]);
  const rest = native ? all.filter((child) => !inBar(child)) : all;
  if (native && rest.length === 0) return null;
  return <View style={[styles.actions, equalHeight && styles.actionsEqual]}>{rest}</View>;
}

type ButtonProps = Parameters<typeof DialogButton>[0];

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
  actionsEqual: { alignItems: 'stretch' },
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
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fit: { flexGrow: 0, flexBasis: 'auto' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
