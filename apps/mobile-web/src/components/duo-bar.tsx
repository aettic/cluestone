import { router, useSegments } from 'expo-router';
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router/native-stack';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useToolbarActionList, useToolbarBackItem } from '@/components/toolbar-actions';
import { useSetToolbarInset } from '@/components/toolbar-inset';
import { useTrackerFullScreen } from '@/components/tracker-status';
import { tabButtons } from '@/components/toolbar';
import { isIPhoneDuo, useShortScreen } from '@/components/use-small-screen';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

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
 * These are the options for the root stack's tabs screen. The header is always there on Duo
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
  const short = useShortScreen();

  // Inside the tabs group, the first segment after it names the tab; none is Home.
  const tabIndex = segments.indexOf('(tabs)');
  const route = (tabIndex >= 0 ? segments[tabIndex + 1] : undefined) ?? 'index';

  // The title is always empty, so the route's name "(tabs)" never shows while the header moves.
  if (!isIPhoneDuo || (route === 'tracker' && trackerFullScreen)) return { headerShown: false, title: '' };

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
          menu: {
            items: action.menu.map((item) => ({
              type: 'action' as const,
              label: item.label,
              icon: { type: 'sfSymbol' as const, name: item.sfSymbol },
              destructive: item.destructive,
              onPress: item.onPress,
            })),
          },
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

  // Too short for the tab bar beside the buttons: the five tabs become one menu, last in the list.
  const tabsMenu: NativeStackHeaderItem[] = short
    ? [
        {
          type: 'menu',
          label: 'Go to',
          icon: { type: 'sfSymbol', name: 'square.grid.2x2' },
          identifier: 'tabs',
          menu: {
            title: 'Go to',
            items: tabButtons.map(({ route: tab, path, label, sfSymbol }) => ({
              type: 'action' as const,
              label,
              icon: { type: 'sfSymbol' as const, name: sfSymbol },
              state: tab === route ? ('on' as const) : ('off' as const),
              onPress: () => router.navigate(path),
            })),
          },
        },
      ]
    : [];

  return {
    headerShown: true,
    title: '',
    headerShadowVisible: false,
    // Leading items go first in the strip (Back), then the trailing ones.
    unstable_headerLeftItems: () => backItems,
    unstable_headerRightItems: () => [...items, ...tabsMenu],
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
    if (isIPhoneDuo) setInset(top + spacing.md);
  }, [setInset, top]);
}
