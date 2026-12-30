import { useSegments } from 'expo-router';
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router/native-stack';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type ToolbarMenuItem, useToolbarActionList, useToolbarBackItem } from '@/components/toolbar-actions';
import { useSetToolbarInset } from '@/components/toolbar-inset';
import { useTrackerFullScreen } from '@/components/tracker-status';
import { isNativeChrome } from '@/components/use-small-screen';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A page's menu as the system's: choices with a check after the name where they're on, and submenus. */
function menuItems(items: ToolbarMenuItem[]): NonNullable<Extract<NativeStackHeaderItem, { type: 'menu' }>['menu']['items']> {
  return items.map((item) => {
    const icon = item.sfSymbol ? { type: 'sfSymbol' as const, name: item.sfSymbol } : undefined;
    if (item.submenu) return { type: 'submenu' as const, label: item.label, icon, inline: item.inline, items: menuItems(item.submenu) };
    return {
      type: 'action' as const,
      // The system's own check would take the place of the item's icon, so the current choice is marked after its name.
      label: item.on ? `${item.label} ✓` : item.label,
      icon,
      destructive: item.destructive,
      keepsMenuPresented: item.keepsOpen,
      onPress: item.onPress,
    };
  });
}

/**
 * iPhone Duo, in every position: the app uses Apple's side bar, like Safari, Books and Notes.
 * The system's clock, Wi-Fi and battery sit at the top of the strip, and the controls are
 * native bar buttons from UIKit's own bars (custom-drawn views aren't considered by the
 * strip). They follow Apple's order:
 *
 * - First the page's Back button, then its prominent action (Add card, Save), then the rest.
 *   These are navigation bar buttons, gathered at the top of the strip under the clock.
 * - The five tabs are the native tab bar (see the tabs layout), at the bottom.
 *
 * Where iOS uses horizontal bars instead, the same buttons sit in a native bar along the top
 * and the tab bar along the bottom.
 *
 * These are the options for the root stack's tabs screen, or on iPad for each tab's own stack
 * (see tab-stack.tsx). The header is always there on Duo
 * (empty on pages with no buttons), so pages start at the same height, buttons appear without
 * the header having to change, and nothing flashes when pages move; only the tracker's
 * full screen hides it.
 */
export function useDuoBarOptions(): NativeStackNavigationOptions {
  const segments = useSegments() as string[];
  const actions = useToolbarActionList();
  const back = useToolbarBackItem();
  const colors = usePalette();
  const [trackerFullScreen] = useTrackerFullScreen();

  // Inside the tabs group, the first segment after it names the tab; none is Home.
  const tabIndex = segments.indexOf('(tabs)');
  const route = (tabIndex >= 0 ? segments[tabIndex + 1] : undefined) ?? '(home)';

  // The title is always empty, so the route's name "(tabs)" never shows while the header moves.
  if (!isNativeChrome || (route === 'tracker' && trackerFullScreen)) return { headerShown: false, title: '' };

  const backItems: NativeStackHeaderItem[] = back
    ? [
        {
          type: 'button',
          label: back.label,
          icon: { type: 'sfSymbol', name: back.sfSymbol ?? 'chevron.left' },
          identifier: 'back',
          onPress: back.onPress,
        },
      ]
    : [];

  const items = actions.map((action): NativeStackHeaderItem =>
    action.menu
      ? {
          // The system's own overflow menu, like Notes'.
          type: 'menu',
          label: action.label,
          icon: { type: 'sfSymbol', name: action.sfSymbol },
          identifier: action.key,
          variant: action.primary ? 'prominent' : 'plain',
          tintColor: action.primary ? colors.tint : undefined,
          menu: { items: menuItems(action.menu) },
        }
      : {
      type: 'button',
      label: action.label,
      icon: { type: 'sfSymbol', name: action.sfSymbol },
      identifier: action.key,
      // The one prominent action (Add card, Save) is filled with the app's accent, like Notes' yellow check.
      variant: action.primary ? 'prominent' : 'plain',
      tintColor: action.primary || action.selected ? colors.tint : action.destructive ? '#d9453e' : undefined,
      selected: action.selected,
      disabled: action.disabled,
      onPress: action.onPress,
    },
  );

  return {
    headerShown: true,
    title: '',
    headerShadowVisible: false,
    // The page's own Back item (above) is the only one; a pushed page in a tab's stack gets no second.
    headerBackVisible: false,
    // Leading items go first in the strip (Back), then the trailing ones.
    unstable_headerLeftItems: () => backItems,
    unstable_headerRightItems: () => items,
  };
}

/**
 * On iPhone Duo the top bar is gone, so pages start a comfortable gap below the top of the
 * screen (and any camera cutout there) instead of below a floating bar. Call this once, in
 * the tabs layout.
 */
export function useDuoPageInset() {
  const setInset = useSetToolbarInset();
  const { top } = useSafeAreaInsets();
  useEffect(() => {
    if (isNativeChrome) setInset(top + spacing.md);
  }, [setInset, top]);
}
