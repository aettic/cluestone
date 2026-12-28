import { type ReactNode, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppSettings } from '@/components/app-settings';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** iOS modals default to portrait only, which would turn the tips sideways in landscape. */
const allOrientations = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'] as const;
const highlight = '#f5c542';

export interface TipStep {
  title: string;
  /** One or two short lines. Put the words to stand out in `<Hl>`. */
  text: ReactNode;
  /** A small drawing of the control or gesture the step is about. */
  demo?: ReactNode;
}

/** A word or phrase picked out in yellow. */
export function Hl({ children }: { children: ReactNode }) {
  return <Text style={styles.highlight}>{children}</Text>;
}

/**
 * A one-time tip: one or more full-screen steps over a dimmed page, each with a small drawing, a
 * heading, a line of text and a button. It shows until the last step's button is pressed, then stays
 * closed on every device (the list of closed tips is a synced setting) until "Show tips again" in
 * Settings clears it.
 */
export function TipSequence({ id, steps, doneLabel = 'Got it' }: { id: string; steps: TipStep[]; doneLabel?: string }) {
  const { seenTips, tipsLoaded, markTipSeen } = useAppSettings();
  const [index, setIndex] = useState(0);
  if (!tipsLoaded || seenTips.includes(id) || steps.length === 0) return null;
  const done = () => markTipSeen(id);
  return (
    <Modal transparent animationType="fade" visible supportedOrientations={allOrientations} statusBarTranslucent onRequestClose={done}>
      {/* A modal sits outside the app's root view, so the swipe demos need their own for their gestures. */}
      <GestureHandlerRootView style={styles.root}>
        <TipCard steps={steps} index={index} onIndex={setIndex} onDone={done} doneLabel={doneLabel} />
      </GestureHandlerRootView>
    </Modal>
  );
}

/** The dimmed page and one step's content: what a tip looks like, without the part that remembers it was closed. */
export function TipCard({
  steps,
  index,
  onIndex,
  onDone,
  doneLabel = 'Got it',
}: {
  steps: TipStep[];
  index: number;
  onIndex: (index: number) => void;
  onDone: () => void;
  doneLabel?: string;
}) {
  const colors = usePalette();
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  return (
    <View style={styles.dim}>
      <View style={styles.content}>
        {step.demo}
        <Text accessibilityRole="header" style={styles.title}>
          {step.title}
        </Text>
        <Text style={styles.text}>{step.text}</Text>
        {steps.length > 1 && (
          <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {steps.map((_, dot) => (
              <View key={dot} style={[styles.pip, dot === index && { backgroundColor: colors.tint, width: 18 }]} />
            ))}
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={last ? doneLabel : 'Next'}
          onPress={() => (last ? onDone() : onIndex(index + 1))}
          style={({ pressed }) => [styles.button, { backgroundColor: colors.tint }, pressed && styles.pressed]}>
          <Text style={styles.buttonText}>{last ? doneLabel : 'Next'}</Text>
        </Pressable>
        {!last && (
          <Pressable accessibilityRole="button" accessibilityLabel="Skip tips" onPress={onDone} hitSlop={12}>
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.82)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  content: { width: '100%', maxWidth: 460, alignItems: 'center', gap: spacing.md },
  title: { color: '#fff', fontSize: 30, fontWeight: '800', textAlign: 'center', marginTop: spacing.sm },
  text: { color: '#fff', fontSize: 18, lineHeight: 26, textAlign: 'center', maxWidth: 400 },
  highlight: { color: highlight, fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: spacing.xs },
  pip: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  button: { borderRadius: 999, paddingHorizontal: 44, paddingVertical: 14, marginTop: spacing.sm, minWidth: 160, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  pressed: { opacity: 0.7 },
  skip: { color: 'rgba(255,255,255,0.6)', fontSize: 15, padding: 4 },
});
