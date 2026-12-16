import { Tabs } from 'expo-router/js-tabs';

import { NoToolbar } from '@/components/duo-bar';
import { Toolbar } from '@/components/toolbar';
import { useDuoWide } from '@/components/use-small-screen';

export default function TabsLayout() {
  // iPhone Duo held wide: the buttons are native bar buttons in the system's side strip
  // (see duo-bar.tsx), so the top bar steps aside.
  const duo = useDuoWide();
  return (
    <Tabs tabBar={(props) => (duo ? <NoToolbar /> : <Toolbar {...props} />)} screenOptions={{ headerShown: false, tabBarPosition: 'top' }}>
      <Tabs.Screen name="index" options={{ title: 'Cluestone' }} />
      <Tabs.Screen name="tracker" options={{ title: 'Tracker' }} />
      <Tabs.Screen name="decks" options={{ title: 'Decks' }} />
      <Tabs.Screen name="games" options={{ title: 'Games' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
