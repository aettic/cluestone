import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { noHover } from '@/components/hover';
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
            banner ? styles.clipped : undefined,
          ]}>
          {banner && <View style={styles.banner}>{banner}</View>}
          {showTitle && (
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {title}
            </Text>
          )}
          {/* Tall dialogs (Players with partners) scroll instead of running off short screens. */}
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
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
}) {
  const colors = usePalette();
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
  clipped: { overflow: 'hidden' },
  banner: { aspectRatio: 32 / 19, marginHorizontal: -spacing.lg, marginTop: -spacing.lg },
  panel: {
    width: '100%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '100%',
    cursor: 'auto',
  },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { gap: spacing.md },
  title: { fontSize: 20, fontWeight: '700' },
  text: { fontSize: 16, lineHeight: 22 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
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
