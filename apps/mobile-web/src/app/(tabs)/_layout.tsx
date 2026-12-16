import { Tabs } from 'expo-router/js-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { NoToolbar } from '@/components/duo-bar';
import { Toolbar } from '@/components/toolbar';
import { isIPhoneDuo } from '@/components/use-small-screen';

export default function TabsLayout() {
  // iPhone Duo: the buttons are native bar buttons in the system's side bar (see duo-bar.tsx),
  // so the top bar steps aside.
  const tabs = (
    <Tabs tabBar={(props) => (isIPhoneDuo ? <NoToolbar /> : <Toolbar {...props} />)} screenOptions={{ headerShown: false, tabBarPosition: 'top' }}>
      <Tabs.Screen name="index" options={{ title: 'Cluestone' }} />
      <Tabs.Screen name="tracker" options={{ title: 'Tracker' }} />
      <Tabs.Screen name="decks" options={{ title: 'Decks' }} />
      <Tabs.Screen name="games" options={{ title: 'Games' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
  // The side bar adds a safe area on its side, but only inside this screen: the app's root
  // safe-area provider sits above the native header and can't see it. A provider here can,
  // so every page's safe-area padding keeps its content clear of the bar.
  return isIPhoneDuo ? <SafeAreaProvider>{tabs}</SafeAreaProvider> : tabs;
}
