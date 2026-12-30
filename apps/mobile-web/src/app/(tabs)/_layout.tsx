import { Stack, router, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/native-tabs';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useDuoPageInset } from '@/components/duo-bar';
import { SidebarSections } from '@/components/sidebar-sections';
import { Toolbar, tabButtons } from '@/components/toolbar';
import { useTrackerFullScreen } from '@/components/tracker-status';
import { isIPad, isNativeChrome, useShortScreen } from '@/components/use-small-screen';
import { usePalette } from '@/theme/use-palette';

export default function TabsLayout() {
  return isNativeChrome ? <DuoTabs /> : <TopBarTabs />;
}

/** Desktop web and Android: the app's own toolbar along the top. */
function TopBarTabs() {
  return (
    <Tabs tabBar={(props) => <Toolbar {...props} />} screenOptions={{ headerShown: false, tabBarPosition: 'top' }}>
      <Tabs.Screen name="(home)" options={{ title: 'Cluestone' }} />
      <Tabs.Screen name="tracker" options={{ title: 'Play' }} />
      <Tabs.Screen name="decks" options={{ title: 'Decks' }} />
      <Tabs.Screen name="games" options={{ title: 'Insights' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

/**
 * iPhone, iPad and iPhone Duo: the five tabs are the native tab bar (iPadOS puts it along the top or in a sidebar), which iOS puts at the bottom of its side
 * bar (or along the bottom, where it uses horizontal bars). The page's actions are native
 * bar buttons at the top (see duo-bar.tsx). The tab bar hides while the tracker is full screen.
 */
function DuoTabs() {
  // The app's own provider sits above the native header, so it can't tell where the page starts
  // when the header is a bar across the top. This one starts where the page does.
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <DuoTabsBody />
    </SafeAreaProvider>
  );
}

function DuoTabsBody() {
  const colors = usePalette();
  const [trackerFullScreen] = useTrackerFullScreen();
  const short = useShortScreen();
  useDuoPageInset();
  // On a short screen the tabs are one round button at the bottom of the side bar instead.
  return (
    <View style={{ flex: 1 }}>
      {/* On iPad the tab bar can turn into the system sidebar (landscape / wide windows), like Notes and Files. */}
      <NativeTabs tintColor={colors.tint} hidden={trackerFullScreen || short} sidebarAdaptable={isIPad} preferredPlacement={isIPad ? 'sidebar' : undefined}>
        {tabButtons.map(({ route, label, sfSymbol }) => (
          <NativeTabs.Trigger key={route} name={route}>
            <NativeTabs.Trigger.Icon sf={sfSymbol} />
            <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
      {isIPad && <SidebarSections />}
      {short && !trackerFullScreen && <TabsMenuButton />}
    </View>
  );
}

/**
 * Too short for the tab bar beside the page's buttons: the tabs become one native toolbar button,
 * which on iPhone Duo goes to the bottom of the side bar (the navigation bar's buttons are at the
 * top), as in Notes. It shows the current tab's icon and opens a menu of the five.
 */
function TabsMenuButton() {
  const colors = usePalette();
  const segments = useSegments() as string[];
  const tabIndex = segments.indexOf('(tabs)');
  const route = (tabIndex >= 0 ? segments[tabIndex + 1] : undefined) ?? '(home)';
  const current = tabButtons.find((tab) => tab.route === route) ?? tabButtons[0]!;
  return (
    <Stack.Toolbar placement="bottom">
      <Stack.Toolbar.Menu icon={current.sfSymbol} title="Go to" accessibilityLabel={`Go to (now on ${current.label})`} tintColor={colors.tint}>
        {tabButtons.map(({ route: tab, path, label, sfSymbol }) => (
          <Stack.Toolbar.MenuAction key={tab} icon={sfSymbol} onPress={() => router.navigate(path)}>
            {/* The current tab is marked after its name, so it keeps its icon (the system's check would replace it). */}
            {tab === route ? `${label} ✓` : label}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
}
