import { Stack } from 'expo-router';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useDuoBarOptions } from '@/components/duo-bar';
import { PageToolbarInset } from '@/components/toolbar-inset';
import { isIPad } from '@/components/use-small-screen';

/**
 * A tab's own stack of pages. On iPad it carries the native navigation bar, which puts the page's
 * buttons in the same row as the system's tab bar, as in Photos (from the root stack, the bar
 * would push the tabs down a row). iPhone keeps that bar on the root stack, where iPhone Duo's side
 * bar was built around it, and elsewhere there is no native bar.
 */
export function TabStack() {
  const bar = useDuoBarOptions();
  return <Stack screenOptions={isIPad ? bar : { headerShown: false }} screenLayout={isIPad ? pageBelowBar : undefined} />;
}

/** Each page measures its own top, which starts below the navigation bar. */
function pageBelowBar({ children }: { children: ReactElement }) {
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <PageToolbarInset>{children}</PageToolbarInset>
    </SafeAreaProvider>
  );
}
