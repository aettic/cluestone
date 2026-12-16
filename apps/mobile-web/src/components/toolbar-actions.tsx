import { useFocusEffect } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { type ReactNode, createContext, useCallback, useContext, useState } from 'react';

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
  /**
   * Actions next to each other with the same `toggle` name share one pill-shaped switch,
   * each with its icon and label, the chosen one tinted: for switching between views.
   */
  toggle?: string;
}

type ActionsState = [readonly ToolbarAction[], (actions: readonly ToolbarAction[]) => void];

const ToolbarActionsContext = createContext<ActionsState>([[], () => {}]);

export function ToolbarActionsProvider({ children }: { children: ReactNode }) {
  const state = useState<readonly ToolbarAction[]>([]);
  return <ToolbarActionsContext.Provider value={state}>{children}</ToolbarActionsContext.Provider>;
}

export function useToolbarActionList(): readonly ToolbarAction[] {
  return useContext(ToolbarActionsContext)[0];
}

/**
 * Shows a page's actions in the toolbar while the page is in view. `key`
 * names what the actions depend on (such as the chosen view), so they are
 * replaced when it changes; their handlers should only use state setters.
 */
export function useToolbarActions(actions: readonly ToolbarAction[], key: string) {
  const set = useContext(ToolbarActionsContext)[1];
  useFocusEffect(
    useCallback(() => {
      set(actions);
      return () => set([]);
      // Replaced when `key` changes; see above.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [set, key]),
  );
}
