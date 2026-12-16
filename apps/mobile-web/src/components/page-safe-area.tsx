import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { type Edge, SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { isIPhoneDuo } from '@/components/use-small-screen';

/**
 * A page's safe-area padding. On iPhone Duo the side bar and tab bar add insets only inside
 * the tabs, below where the app's own safe-area provider measures, so the page gets a
 * provider of its own to see them. Content stays clear of the bar; art and backgrounds that
 * should run under it can be drawn outside this padding.
 */
export function PageSafeArea({ edges, style, children }: { edges: Edge[]; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const area = (
    <SafeAreaView edges={edges} style={style}>
      {children}
    </SafeAreaView>
  );
  return isIPhoneDuo ? <SafeAreaProvider style={{ flex: 1 }}>{area}</SafeAreaProvider> : area;
}

/**
 * The end of a scrolling page on iPhone Duo: space as tall as the tab bar and home indicator, so
 * the last item can scroll clear of them while the page itself runs to the screen's bottom edge.
 * Put it last inside the scrolling content, within a PageSafeArea.
 */
export function BottomInset() {
  const { bottom } = useSafeAreaInsets();
  return isIPhoneDuo ? <View style={{ height: bottom }} /> : null;
}
