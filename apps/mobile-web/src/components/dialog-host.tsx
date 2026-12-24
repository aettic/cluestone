import { useLocalSearchParams, useNavigation } from 'expo-router';
import type { NativeStackHeaderItem } from 'expo-router/native-stack';
import type { SFSymbol } from 'sf-symbols-typescript';
import { type ReactNode, createContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

/**
 * Screens that are open, by the dialog id they were pushed with, and the dialog each now shows.
 * A dialog that swaps itself for another (Edit card becoming its printing picker) removes one
 * entry and adds another in the same commit. Pushing a second screen while the first one is
 * going back leaves the stack broken (a grey screen), so the new dialog adopts the old one's
 * screen instead.
 */
const openScreens = new Map<string, string>();
const retired = new Set<string>();

export function removeDialogEntry(id: string) {
  if (entries.delete(id)) {
    for (const [screen, shown] of openScreens) if (shown === id) retired.add(screen);
    emit();
  }
}

/** Shows `id` on a screen whose dialog was just removed. False when there is none (push a new screen). */
export function adoptDialogScreen(id: string): boolean {
  const screen = retired.values().next().value;
  if (screen === undefined) return false;
  retired.delete(screen);
  openScreens.set(screen, id);
  emit();
  return true;
}

function useScreenDialogId(screen: string | undefined): string | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (screen ? openScreens.get(screen) : undefined),
  );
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

/**
 * The SF Symbol for a dialog button in the side strip. Every button there is an icon, never a
 * text label (the label still names it for VoiceOver): Done/Save/Create is a checkmark,
 * Delete a trash can, Cancel/Close an X, and the others get the symbol that fits their label.
 */
export function stripSymbol(item: Pick<StripItem, 'label' | 'kind' | 'save'>): SFSymbol {
  const label = item.label.trim();
  if (item.save) return 'checkmark';
  if (/^(cancel|close|nobody|hide|clear)$/i.test(label)) return 'xmark';
  if (/^back/i.test(label)) return 'chevron.left';
  if (/delete|remove/i.test(label)) return 'trash';
  if (/^(done|save|saving|ok|create|add|apply|confirm|merge)/i.test(label)) return 'checkmark';
  if (/restore|revert|reset|previous|try again|retry/i.test(label)) return 'arrow.counterclockwise';
  if (/download|export/i.test(label)) return 'square.and.arrow.up';
  if (/import/i.test(label)) return 'square.and.arrow.down';
  if (/new game|new /i.test(label)) return 'plus';
  if (/end game|abandon|resume/i.test(label)) return /resume/i.test(label) ? 'play' : 'flag.checkered';
  if (/sign out/i.test(label)) return 'rectangle.portrait.and.arrow.right';
  if (/sign in|send code/i.test(label)) return 'person.crop.circle';
  if (/folder|vault/i.test(label)) return 'folder';
  if (/change|edit|choose|open/i.test(label)) return /open/i.test(label) ? 'arrow.up.forward.square' : 'pencil';
  if (item.kind === 'warning') return 'exclamationmark.triangle';
  if (item.kind === 'primary') return 'checkmark';
  return 'ellipsis.circle';
}

/** The route's screen: the dialog's content, with its buttons in the navigation bar. */
/** A banner dialog's body: the art runs full width, under iPhone Duo's side bar, and the content keeps clear of it. */
function InsetBannerScroll({ banner, children }: { banner: ReactNode; children: ReactNode }) {
  const { left, right } = useSafeAreaInsets();
  return (
    <BannerScroll banner={banner} inset={{ left, right }}>
      {children}
    </BannerScroll>
  );
}

export function DialogScreen() {
  const { id: screenId } = useLocalSearchParams<{ id: string }>();
  // A screen may have been handed on to another dialog (see adoptDialogScreen).
  const shownId = useScreenDialogId(screenId);
  const id = shownId ?? screenId;
  const entry = useDialogEntry(id);
  useLayoutEffect(() => {
    if (!screenId) return;
    openScreens.set(screenId, screenId);
    return () => {
      openScreens.delete(screenId);
      retired.delete(screenId);
    };
  }, [screenId]);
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
  // Wait a beat first: a dialog swapping itself for another hands this screen on.
  useEffect(() => {
    if (entry) return;
    const timer = setTimeout(() => {
      if (screenId && retired.has(screenId) && navigation.canGoBack()) {
        retired.delete(screenId);
        navigation.goBack();
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [entry, navigation, screenId]);
  // Closed by the system instead: tell the dialog's owner.
  const shownRef = useRef(id);
  useLayoutEffect(() => {
    shownRef.current = id;
  }, [id]);
  useEffect(
    () => () => {
      if (shownRef.current) entries.get(shownRef.current)?.onClose();
    },
    [],
  );

  const items = useMemo(() => Object.values(strips).flat(), [strips]);
  const itemSignature = items.map((item) => `${item.label}|${item.kind}|${item.save}|${item.disabled}`).join(',');
  // A banner dialog shows its heading inside the content, so the bar's title would only sit on the art.
  const title = entry && !entry.banner ? entry.title : '';
  useLayoutEffect(() => {
    const dismiss = items.find(isDismiss);
    const others = items.filter((item) => item !== dismiss);
    const left: NativeStackHeaderItem[] = [
      dismiss
        ? { type: 'button', label: dismiss.label, icon: { type: 'sfSymbol', name: 'xmark' }, identifier: dismiss.key, onPress: dismiss.press }
        : { type: 'button', label: 'Close', icon: { type: 'sfSymbol', name: 'xmark' }, identifier: 'close', onPress: () => id && entries.get(id)?.onClose() },
    ];
    const right = others.map((item): NativeStackHeaderItem => {
      return {
        type: 'button',
        label: item.label,
        icon: { type: 'sfSymbol' as const, name: stripSymbol(item) },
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
      <PageSafeArea edges={entry.banner ? pageEdges(true).filter((edge) => edge !== 'left' && edge !== 'right') : pageEdges(true)} style={[styles.fill, { backgroundColor: colors.surface }]}>
        {entry.banner ? (
          <InsetBannerScroll banner={entry.banner}>
            {entry.showTitle && (
              <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                {entry.title}
              </Text>
            )}
            {entry.children}
          </InsetBannerScroll>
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
