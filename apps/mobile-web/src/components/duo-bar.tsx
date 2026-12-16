import { useSegments } from 'expo-router';
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router/native-stack';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useToolbarActionList } from '@/components/toolbar-actions';
import { useSetToolbarInset } from '@/components/toolbar-inset';
import { useTrackerFullScreen } from '@/components/tracker-status';
import { isIPhoneDuo } from '@/components/use-small-screen';
import { spacing } from '@/theme/colors';

/**
 * iPhone Duo, in every position: the app uses Apple's side bar, like Safari and Books.
 * The system's clock, Wi-Fi and battery sit at the top of the strip, and the controls are
 * native bar buttons from UIKit's own bars (custom-drawn views aren't considered by the
 * strip). They split the way Apple's apps do:
 *
 * - The open page's actions (Add card, Filter, and so on) are navigation bar buttons. They
 *   gather at the top of the strip, just under the clock.
 * - The five tabs are the native tab bar (see the tabs layout), at the bottom.
 *
 * Where iOS uses horizontal bars instead, the same buttons sit in a native bar along the top
 * and the tab bar along the bottom.
 *
 * These are the options for the root stack's tabs screen. The header is only shown while the
 * page has actions, and not while the tracker is full screen.
 */
export function useDuoBarOptions(): NativeStackNavigationOptions {
  const segments = useSegments() as string[];
  const actions = useToolbarActionList();
  const [trackerFullScreen] = useTrackerFullScreen();

  // Inside the tabs group, the first segment after it names the tab; none is Home.
  const tabIndex = segments.indexOf('(tabs)');
  const route = (tabIndex >= 0 ? segments[tabIndex + 1] : undefined) ?? 'index';

  if (!isIPhoneDuo || actions.length === 0 || (route === 'tracker' && trackerFullScreen)) return { headerShown: false };

  const items = actions.map(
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
    if (isIPhoneDuo) setInset(top + spacing.md);
  }, [setInset, top]);
}
