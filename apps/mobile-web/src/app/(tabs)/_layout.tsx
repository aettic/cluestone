import { Tabs } from 'expo-router/js-tabs';

import { Sidebar } from '@/components/sidebar';
import { Toolbar } from '@/components/toolbar';
import { ToolbarActionsProvider } from '@/components/toolbar-actions';
import { ToolbarInsetProvider } from '@/components/toolbar-inset';
import { TrackerSettingsProvider } from '@/components/tracker-settings';
import { TrackerStatusProvider } from '@/components/tracker-status';
import { useDuoSidebar } from '@/components/use-small-screen';

export default function TabsLayout() {
  // iPhone Duo held wide: the toolbar becomes a rail down one side, beside the system's strip.
  const sidebar = useDuoSidebar();
  return (
    <ToolbarInsetProvider>
      <ToolbarActionsProvider>
      <TrackerSettingsProvider>
        <TrackerStatusProvider>
          <Tabs
            tabBar={(props) => (sidebar ? <Sidebar {...props} side={sidebar} /> : <Toolbar {...props} />)}
            screenOptions={{ headerShown: false, tabBarPosition: sidebar ?? 'top' }}>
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
