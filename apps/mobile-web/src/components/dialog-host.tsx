import { useLocalSearchParams, useNavigation } from 'expo-router';
import type { NativeStackHeaderItem } from 'expo-router/native-stack';
import { type ReactNode, createContext, useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { BannerScroll, keyboardScroll } from '@/components/dialog';
import { PageSafeArea } from '@/components/page-safe-area';
import { pageEdges } from '@/components/use-small-screen';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * On iOS and iPadOS a dialog is a real native screen (a full-screen modal with its own navigation
 * bar), so it stays inside the safe areas and the iPhone Duo's side bar keeps showing: the
 * dialog's Cancel, Save and other buttons become the bar's buttons. A `Dialog` registers what
 * it shows here and opens the `/dialog` route; that screen draws it from this store.
 */
export interface DialogEntry {
  title: string;
  showTitle: boolean;
  maxWidth: number;
  banner?: ReactNode;
  children: ReactNode;
  onClose: () => void;
}

const entries = new Map<string, DialogEntry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function setDialogEntry(id: string, entry: DialogEntry) {
  entries.set(id, entry);
  emit();
}

export function removeDialogEntry(id: string) {
  if (entries.delete(id)) emit();
}

function useDialogEntry(id: string | undefined): DialogEntry | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (id ? entries.get(id) : undefined),
  );
}

/** One of a dialog's buttons, as the navigation bar shows it. */
export interface StripItem {
  key: string;
  label: string;
  kind?: 'normal' | 'primary' | 'warning';
  save?: boolean;
  disabled?: boolean;
  press: () => void;
}

export const NativeDialogContext = createContext<{ setStrip: (id: string, items: StripItem[]) => void } | null>(null);

const isDismiss = (item: StripItem) => /^(cancel|close)$/i.test(item.label.trim());

/** The route's screen: the dialog's content, with its buttons in the navigation bar. */
export function DialogScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const entry = useDialogEntry(id);
  const navigation = useNavigation();
  const colors = usePalette();
  const [strips, setStrips] = useState<Record<string, StripItem[]>>({});
  const setStrip = useCallback((key: string, items: StripItem[]) => {
    setStrips((current) => {
      if (items.length === 0) {
        if (!(key in current)) return current;
        const { [key]: _removed, ...rest } = current;
        return rest;
      }
      return { ...current, [key]: items };
    });
  }, []);
  const context = useMemo(() => ({ setStrip }), [setStrip]);

  // The dialog closed itself (or the app restarted with this screen open): leave.
  useEffect(() => {
    if (!entry && navigation.canGoBack()) navigation.goBack();
  }, [entry, navigation]);
  // Closed by the system instead: tell the dialog's owner.
  useEffect(
    () => () => {
      if (id) entries.get(id)?.onClose();
    },
    [id],
  );

  const items = useMemo(() => Object.values(strips).flat(), [strips]);
  const itemSignature = items.map((item) => `${item.label}|${item.kind}|${item.save}|${item.disabled}`).join(',');
  const title = entry?.title ?? '';
  useLayoutEffect(() => {
    const dismiss = items.find(isDismiss);
    const others = items.filter((item) => item !== dismiss);
    const left: NativeStackHeaderItem[] = [
      dismiss
        ? { type: 'button', label: dismiss.label, icon: { type: 'sfSymbol', name: 'xmark' }, identifier: dismiss.key, onPress: dismiss.press }
        : { type: 'button', label: 'Close', icon: { type: 'sfSymbol', name: 'xmark' }, identifier: 'close', onPress: () => id && entries.get(id)?.onClose() },
    ];
    const right = others.map((item): NativeStackHeaderItem => {
      const symbol = item.save ? 'checkmark' : item.label === 'Delete' ? 'trash' : undefined;
      return {
        type: 'button',
        label: item.label,
        ...(symbol ? { icon: { type: 'sfSymbol' as const, name: symbol } } : {}),
        identifier: item.key,
        variant: item.save || item.kind === 'primary' ? 'prominent' : 'plain',
        tintColor: item.save || item.kind === 'primary' ? colors.tint : item.kind === 'warning' ? '#d9453e' : undefined,
        disabled: item.disabled,
        onPress: item.press,
      };
    });
    navigation.setOptions({
      headerShown: true,
      title,
      headerShadowVisible: false,
      gestureEnabled: false,
      unstable_headerLeftItems: () => left,
      unstable_headerRightItems: () => right,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- itemSignature stands for the items' labels and states
  }, [navigation, title, itemSignature, colors.tint, id]);

  if (!entry) return null;
  return (
    <NativeDialogContext.Provider value={context}>
      <PageSafeArea edges={pageEdges(true)} style={[styles.fill, { backgroundColor: colors.surface }]}>
        {entry.banner ? (
          <BannerScroll banner={entry.banner}>
            {entry.showTitle && (
              <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                {entry.title}
              </Text>
            )}
            {entry.children}
          </BannerScroll>
        ) : (
          <ScrollView
            style={styles.fill}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[styles.content, { maxWidth: entry.maxWidth }]}
            {...keyboardScroll}>
            {entry.children}
          </ScrollView>
        )}
      </PageSafeArea>
    </NativeDialogContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: spacing.md, padding: spacing.md, width: '100%', alignSelf: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
});
