import { useFocusEffect } from 'expo-router';
import { Check, type LucideIcon } from 'lucide-react-native';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { SFSymbol } from 'sf-symbols-typescript';

/** A button a page puts on the right of the toolbar, like the plugin's deck actions. */
export interface ToolbarAction {
  key: string;
  label: string;
  Icon: LucideIcon;
  /** The SF Symbol for the native iOS bar button (iPhone Duo's side strip), standing in for `Icon`. */
  sfSymbol: SFSymbol;
  onPress: () => void;
  /** Shown as a teal pill with its label, like Add card. */
  primary?: boolean;
  /** Tinted, like the chosen view. */
  selected?: boolean;
  /** Dimmed and unresponsive, like Save before there is anything to save. */
  disabled?: boolean;
  /** Red, like Delete. */
  destructive?: boolean;
  /**
   * Actions next to each other with the same `toggle` name share one pill-shaped switch,
   * each with its icon and label, the chosen one tinted: for switching between views.
   */
  toggle?: string;
}

/** A page's Back button: on iPhone Duo it goes first in the strip, as Apple's apps do. */
export interface ToolbarBack {
  label: string;
  onPress: () => void;
}

/** A Save button: a checkmark in the app's accent, like Notes' yellow one. */
export function saveAction(onPress: () => void, disabled?: boolean, label = 'Save'): ToolbarAction {
  return { key: 'save', label, Icon: Check, sfSymbol: 'checkmark', primary: true, disabled, onPress };
}

type ActionsState = [readonly ToolbarAction[], (actions: readonly ToolbarAction[]) => void];
type BackState = [ToolbarBack | undefined, (back: ToolbarBack | undefined) => void];

const ToolbarActionsContext = createContext<ActionsState>([[], () => {}]);
const ToolbarBackContext = createContext<BackState>([undefined, () => {}]);

export function ToolbarActionsProvider({ children }: { children: ReactNode }) {
  const actions = useState<readonly ToolbarAction[]>([]);
  const back = useState<ToolbarBack | undefined>();
  return (
    <ToolbarActionsContext.Provider value={actions}>
      <ToolbarBackContext.Provider value={back}>{children}</ToolbarBackContext.Provider>
    </ToolbarActionsContext.Provider>
  );
}

export function useToolbarActionList(): readonly ToolbarAction[] {
  return useContext(ToolbarActionsContext)[0];
}

export function useToolbarBackItem(): ToolbarBack | undefined {
  return useContext(ToolbarBackContext)[0];
}

/**
 * Shows a page's actions in the toolbar while the page is in view. `key` names what the
 * actions depend on (their labels, whether they're selected or disabled), so they are
 * replaced when it changes. Handlers always run the page's latest, so they may use any state.
 */
export function useToolbarActions(actions: readonly ToolbarAction[], key: string) {
  const set = useContext(ToolbarActionsContext)[1];
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useFocusEffect(
    useCallback(() => {
      set(
        actions.map((action, index) => ({
          ...action,
          onPress: () => latest.current[index]?.onPress(),
        })),
      );
      return () => set([]);
      // Replaced when `key` changes; see above.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [set, key]),
  );
}

/** Shows a Back button in the toolbar while the page is in view (iPhone Duo's strip; see duo-bar.tsx). */
export function useToolbarBack(back: ToolbarBack | undefined) {
  const set = useContext(ToolbarBackContext)[1];
  const latest = useRef(back);
  useEffect(() => {
    latest.current = back;
  });
  const label = back?.label;
  useFocusEffect(
    useCallback(() => {
      if (label === undefined) return;
      set({ label, onPress: () => latest.current?.onPress() });
      return () => set(undefined);
    }, [set, label]),
  );
}
