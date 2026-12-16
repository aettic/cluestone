import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Suspense } from 'react';
import { ActivityIndicator, Platform, View, useColorScheme } from 'react-native';

import { DatabaseProvider } from '@/data/database';
import { DatabaseErrorBoundary } from '@/data/database-error';
import { AppSettingsProvider } from '@/components/app-settings';
import { CustomStatusesProvider } from '@/components/custom-statuses';
import { useDuoBarOptions } from '@/components/duo-bar';
import { ToolbarActionsProvider } from '@/components/toolbar-actions';
import { ToolbarInsetProvider } from '@/components/toolbar-inset';
import { TrackerSettingsProvider } from '@/components/tracker-settings';
import { TrackerStatusProvider } from '@/components/tracker-status';
import { useDuoWide } from '@/components/use-small-screen';
import { hoverCss } from '@/components/hover';
import { logoGlowCss } from '@/components/home/logo-glow';
import { cardGrowCss } from '@/components/deck/card-flip';
import { SyncProvider } from '@/sync/sync-provider';
import { palette } from '@/theme/colors';

// On the web, the text inside buttons, switches, tabs and links can't be
// selected, so a click or drag on one doesn't highlight its label. Text fields
// and plain text (card rules, notes) stay selectable.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `[role="button"], [role="checkbox"], [role="switch"], [role="tab"], [role="link"], [role="menuitem"], button, a {
    -webkit-user-select: none;
    user-select: none;
  }
  ${hoverCss}
  ${logoGlowCss}
  ${cardGrowCss}`;
  document.head.appendChild(style);

  // The tab icon. Expo's dev server shows its own default, so the page names ours (public/favicon.png).
  document.querySelectorAll('link[rel~="icon"]').forEach((link) => link.remove());
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.type = 'image/png';
  icon.href = '/favicon.png';
  document.head.appendChild(icon);
}

export default function RootLayout() {
  const scheme = useColorScheme() === 'light' ? 'light' : 'dark';
  const duoWide = useDuoWide();
  const colors = palette[scheme];
  const base = scheme === 'light' ? DefaultTheme : DarkTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };
  return (
    <ThemeProvider value={theme}>
      <DatabaseErrorBoundary>
        <Suspense fallback={<Loading background={colors.background} />}>
          <DatabaseProvider>
            <SyncProvider>
              <AppSettingsProvider>
                <CustomStatusesProvider>
                  <ToolbarInsetProvider>
                    <ToolbarActionsProvider>
                      <TrackerSettingsProvider>
                        <TrackerStatusProvider>
                          <RootStack />
                        </TrackerStatusProvider>
                      </TrackerSettingsProvider>
                    </ToolbarActionsProvider>
                  </ToolbarInsetProvider>
                </CustomStatusesProvider>
              </AppSettingsProvider>
            </SyncProvider>
          </DatabaseProvider>
        </Suspense>
      </DatabaseErrorBoundary>
      {/*
        Cluestone uses the whole screen, like a game: the system's clock and battery are hidden
        everywhere but iPhone Duo held wide. There they sit in a vertical strip beside the app
        (which `hidden` doesn't affect), and the app's own rail goes next to it. Held tall, turning
        the vertical bar off moves the clock back to the top, where `hidden` applies.
      */}
      <StatusBar style={scheme === 'light' ? 'dark' : 'light'} hidden verticalBarBehaviorIOS={duoWide ? 'automatic' : 'disabled'} />
    </ThemeProvider>
  );
}

/**
 * The app's screens. The tabs screen's native header is hidden except on iPhone Duo held
 * wide, where its bar buttons fill the system's side strip (see duo-bar.tsx). The providers
 * the toolbar shares with pages sit above this, so the header can read the page's actions.
 */
function RootStack() {
  const duoBar = useDuoBarOptions();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={duoBar} />
    </Stack>
  );
}

function Loading({ background }: { background: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
      <ActivityIndicator />
    </View>
  );
}
