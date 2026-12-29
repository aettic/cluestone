import { useFocusEffect } from 'expo-router';
import { Check, type LucideIcon } from 'lucide-react-native';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { SFSymbol } from 'sf-symbols-typescript';

/** One entry of an overflow menu (see `ToolbarAction.menu`): a choice, or a submenu of them. */
export type ToolbarMenuItem =
  | {
      label: string;
      sfSymbol?: SFSymbol;
      onPress: () => void;
      /** Red, like Delete; kept last. */
      destructive?: boolean;
      /** A check mark: this choice is on. */
      on?: boolean;
      /** Stays open after a choice, for picking several (colors to filter by). */
      keepsOpen?: boolean;
      submenu?: undefined;
    }
  | {
      label: string;
      sfSymbol?: SFSymbol;
      /** The choices inside, shown in the submenu; `inline` lists them in the menu itself under the label. */
      submenu: ToolbarMenuItem[];
      inline?: boolean;
    };

/** A button a page puts on the right of the toolbar, like the plugin's deck actions. */
export interface ToolbarAction {
  key: string;
  label: string;
  Icon: LucideIcon;
  /** The SF Symbol for the native iOS bar button (iPhone Duo's side strip), standing in for `Icon`. */
  sfSymbol: SFSymbol;
  onPress: () => void;
  /**
   * On iPhone Duo, an overflow button that opens the system's native menu with these entries, as
   * Notes' does (`onPress` is then unused). Elsewhere `onPress` is called as usual.
   */
  menu?: ToolbarMenuItem[];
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
  /** The SF Symbol; a back arrow unless it's a Close button. */
  sfSymbol?: SFSymbol;
  onPress: () => void;
}

/** A Save button: a checkmark in the app's accent, like Notes' yellow one. */
export function saveAction(onPress: () => void, disabled?: boolean, label = 'Save'): ToolbarAction {
  return { key: 'save', label, Icon: Check, sfSymbol: 'checkmark', primary: true, disabled, onPress };
}

/**
 * What pages register, kept as a stack by page. The page on top is shown; when it goes away
 * (a card view closing over a deck page, say) the one under it comes back. A page's cleanup only
 * removes its own entry, so moving between tabs, where the new tab may register before the old
 * one's cleanup runs, can't wipe the new tab's buttons. Registering again updates in place.
 */
interface Owned<T> {
  owner: object;
  value: T;
}
type ActionsState = [readonly ToolbarAction[], (owner: object, actions: readonly ToolbarAction[] | undefined) => void];
type BackState = [ToolbarBack | undefined, (owner: object, back: ToolbarBack | undefined) => void];

const ToolbarActionsContext = createContext<ActionsState>([[], () => {}]);
const ToolbarBackContext = createContext<BackState>([undefined, () => {}]);

function useOwned<T>(): [T | undefined, (owner: object, value: T | undefined) => void] {
  const [stack, setStack] = useState<Owned<T>[]>([]);
  const set = useCallback(
    (owner: object, value: T | undefined) =>
      setStack((current) => {
        const at = current.findIndex((entry) => entry.owner === owner);
        if (value === undefined) return at < 0 ? current : current.filter((entry) => entry.owner !== owner);
        if (at < 0) return [...current, { owner, value }];
        return current.map((entry, index) => (index === at ? { owner, value } : entry));
      }),
    [],
  );
  return [stack[stack.length - 1]?.value, set];
}

export function ToolbarActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useOwned<readonly ToolbarAction[]>();
  const [back, setBack] = useOwned<ToolbarBack>();
  const actionsValue = useMemo<ActionsState>(() => [actions ?? [], setActions], [actions, setActions]);
  const backValue = useMemo<BackState>(() => [back, setBack], [back, setBack]);
  return (
    <ToolbarActionsContext.Provider value={actionsValue}>
      <ToolbarBackContext.Provider value={backValue}>{children}</ToolbarBackContext.Provider>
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
  const owner = useRef({}).current;
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useFocusEffect(
    useCallback(() => {
      set(
        owner,
        actions.map((action, index) => ({
          ...action,
          onPress: () => latest.current[index]?.onPress(),
          menu: action.menu && bindMenu(action.menu, () => latest.current[index]?.menu),
        })),
      );
      return () => set(owner, undefined);
      // Replaced when `key` changes; see above.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [set, owner, key]),
  );
}

/** A menu whose choices run the page's latest handlers, found again by position when pressed. */
function bindMenu(items: ToolbarMenuItem[], current: () => ToolbarMenuItem[] | undefined): ToolbarMenuItem[] {
  return items.map((item, at) => {
    if (item.submenu) return { ...item, submenu: bindMenu(item.submenu, () => (current()?.[at] as { submenu?: ToolbarMenuItem[] } | undefined)?.submenu) };
    return { ...item, onPress: () => (current()?.[at] as { onPress?: () => void } | undefined)?.onPress?.() };
  });
}

/** Shows a Back button in the toolbar while the page is in view (iPhone Duo's strip; see duo-bar.tsx). */
export function useToolbarBack(back: ToolbarBack | undefined) {
  const set = useContext(ToolbarBackContext)[1];
  const owner = useRef({}).current;
  const latest = useRef(back);
  useEffect(() => {
    latest.current = back;
  });
  const label = back?.label;
  const sfSymbol = back?.sfSymbol;
  useFocusEffect(
    useCallback(() => {
      if (label === undefined) return;
      set(owner, { label, sfSymbol, onPress: () => latest.current?.onPress() });
      return () => set(owner, undefined);
    }, [set, owner, label, sfSymbol]),
  );
}
