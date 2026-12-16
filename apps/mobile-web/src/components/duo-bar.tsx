import { type Href, useRouter, useSegments } from 'expo-router';
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router/native-stack';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tabButtons } from '@/components/toolbar';
import { useToolbarActionList } from '@/components/toolbar-actions';
import { useSetToolbarInset } from '@/components/toolbar-inset';
import { useTrackerFullScreen } from '@/components/tracker-status';
import { isIPhoneDuo } from '@/components/use-small-screen';
import { spacing } from '@/theme/colors';

/**
 * iPhone Duo, in every position: the app's toolbar becomes real iOS bar buttons on the
 * native navigation bar, which the system moves into its vertical strip under the clock,
 * Wi-Fi and battery (or keeps along the top, where it uses horizontal bars). Apple's strip only takes items from UIKit's own bars (custom-drawn views
 * aren't considered), so this is the way in.
 *
 * Following Apple's order, navigation comes first: one menu button for the five tabs,
 * showing the open tab's symbol. Under it come the open page's own actions, the same
 * ones the top bar shows on other devices.
 *
 * These are the options for the root stack's tabs screen. Everywhere else, and while
 * the tracker is full screen, its header stays hidden and the top bar is used.
 */
export function useDuoBarOptions(): NativeStackNavigationOptions {
  const router = useRouter();
  const segments = useSegments() as string[];
  const actions = useToolbarActionList();
  const [trackerFullScreen] = useTrackerFullScreen();

  // Inside the tabs group, the first segment after it names the tab; none is Home.
  const tabIndex = segments.indexOf('(tabs)');
  const route = (tabIndex >= 0 ? segments[tabIndex + 1] : undefined) ?? 'index';
  const deeper = tabIndex >= 0 && segments.length > tabIndex + 2;
  const current = tabButtons.find((button) => button.route === route) ?? tabButtons[0]!;

  if (!isIPhoneDuo || (route === 'tracker' && trackerFullScreen)) return { headerShown: false };

  const go = (target: (typeof tabButtons)[number]) => {
    // Already on this tab but deeper in it (a deck's page, say): back to the tab's main page.
    if (target.route === route) {
      if (deeper) router.dismissTo(target.path);
    } else router.navigate(target.path as Href);
  };

  const navigation: NativeStackHeaderItem = {
    type: 'menu',
    label: current.label,
    accessibilityLabel: `${current.label}. Switch page`,
    icon: { type: 'sfSymbol', name: current.sfSymbol },
    identifier: 'tabs',
    menu: {
      items: tabButtons.map((button) => ({
        type: 'action',
        label: button.label,
        icon: { type: 'sfSymbol', name: button.sfSymbol },
        state: button.route === route ? 'on' : 'off',
        onPress: () => go(button),
      })),
    },
  };

  const pageItems = actions.map(
    (action): NativeStackHeaderItem => ({
      type: 'button',
      label: action.label,
      icon: { type: 'sfSymbol', name: action.sfSymbol },
      identifier: action.key,
      variant: action.primary ? 'prominent' : 'plain',
      selected: action.selected,
      onPress: action.onPress,
    }),
  );

  return {
    headerShown: true,
    title: '',
    headerShadowVisible: false,
    unstable_headerLeftItems: () => [navigation],
    unstable_headerRightItems: () => pageItems,
  };
}

/**
 * Stands in for the top bar on iPhone Duo, where the native bar has the buttons: it draws
 * nothing, and pages start a comfortable gap below the top of the screen (and any camera
 * cutout there) instead of below a floating bar.
 */
export function NoToolbar() {
  const setInset = useSetToolbarInset();
  const { top } = useSafeAreaInsets();
  useEffect(() => setInset(top + spacing.md), [setInset, top]);
  return null;
}
