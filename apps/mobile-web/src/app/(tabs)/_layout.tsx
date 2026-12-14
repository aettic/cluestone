import { Tabs } from 'expo-router/js-tabs';

import { Toolbar } from '@/components/toolbar';
import { ToolbarActionsProvider } from '@/components/toolbar-actions';
import { ToolbarInsetProvider } from '@/components/toolbar-inset';
import { TrackerSettingsProvider } from '@/components/tracker-settings';
import { TrackerStatusProvider } from '@/components/tracker-status';

export default function TabsLayout() {
  return (
    <ToolbarInsetProvider>
      <ToolbarActionsProvider>
      <TrackerSettingsProvider>
        <TrackerStatusProvider>
          <Tabs tabBar={(props) => <Toolbar {...props} />} screenOptions={{ headerShown: false, tabBarPosition: 'top' }}>
            <Tabs.Screen name="index" options={{ title: 'Cluestone' }} />
            <Tabs.Screen name="tracker" options={{ title: 'Tracker' }} />
            <Tabs.Screen name="decks" options={{ title: 'Decks' }} />
            <Tabs.Screen name="games" options={{ title: 'Games' }} />
            <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
          </Tabs>
        </TrackerStatusProvider>
      </TrackerSettingsProvider>
      </ToolbarActionsProvider>
    </ToolbarInsetProvider>
  );
}
