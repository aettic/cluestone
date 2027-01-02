import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { DatabaseProvider, useDatabaseConnection } from '@/data/database';
import { DatabaseErrorBoundary } from '@/data/database-error';
import { AppSettingsProvider } from '@/components/app-settings';
import { CardRolesProvider } from '@/components/card-roles';
import { CustomStatusesProvider } from '@/components/custom-statuses';
import { useDuoBarOptions } from '@/components/duo-bar';
import { ToolbarActionsProvider } from '@/components/toolbar-actions';
import { ToolbarInsetProvider } from '@/components/toolbar-inset';
import { TentSlideshow } from '@/components/tent-slideshow';
import { SchemeFade } from '@/components/scheme-fade';
import { WidgetSync } from '@/components/widget-sync';
import { TrackerSettingsProvider } from '@/components/tracker-settings';
import { TrackerStatusProvider, useTrackerFullScreen } from '@/components/tracker-status';
import { isIPad, isIPhoneDuo, isNativeChrome } from '@/components/use-small-screen';
import { hoverCss } from '@/components/hover';
import { cardGrowCss } from '@/components/deck/card-flip';
import { clearPendingInvite, readPendingInvite } from '@/components/players/accept-invite';
import { SyncProvider, useSync } from '@/sync/sync-provider';
import { useSession } from '@/sync/use-session';
import { palette } from '@/theme/colors';
import { useScheme } from '@/theme/color-scheme';
import { setWebPageColors } from '@/theme/web-page-colors';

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
  const scheme = useScheme() === 'light' ? 'light' : 'dark';
  const colors = palette[scheme];
  useEffect(() => setWebPageColors(scheme, colors.background), [scheme, colors.background]);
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
    <GestureHandlerRootView style={{ flex: 1 }}>
    <ThemeProvider value={theme}>
      <DatabaseErrorBoundary>
        <Suspense fallback={<Loading background={colors.background} />}>
          <DatabaseProvider>
            <SyncProvider>
              <AppSettingsProvider>
                <CustomStatusesProvider>
                  <CardRolesProvider>
                  <ToolbarInsetProvider>
                    <ToolbarActionsProvider>
                      <TrackerSettingsProvider>
                        <TrackerStatusProvider>
                          <RootStack />
                          <TentSlideshow />
                          <WidgetSync />
                        </TrackerStatusProvider>
                      </TrackerSettingsProvider>
                    </ToolbarActionsProvider>
                  </ToolbarInsetProvider>
                </CardRolesProvider>
                </CustomStatusesProvider>
              </AppSettingsProvider>
            </SyncProvider>
          </DatabaseProvider>
        </Suspense>
      </DatabaseErrorBoundary>
      <SchemeFade />
      {/*
        Cluestone uses the whole screen, like a game: the system's clock and battery are hidden
        everywhere but iPhone Duo. There they show in Apple's side bar, with the app's buttons
        under them (see duo-bar.tsx). Elsewhere, turning the vertical bar off keeps the status
        bar at the top, where `hidden` applies.
      */}
      <StatusBar
        style={scheme === 'light' ? 'dark' : 'light'}
        hidden={!isNativeChrome}
        verticalBarBehaviorIOS={isIPhoneDuo ? 'automatic' : 'disabled'}
      />
    </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/**
 * The app's screens. The tabs screen's native header shows on iOS and iPadOS, where
 * its bar buttons fill the navigation bar (on iPhone Duo, the system's side bar) (see duo-bar.tsx). The providers
 * the toolbar shares with pages sit above this, so the header can read the page's actions.
 */
function RootStack() {
  const duoBar = useDuoBarOptions();
  const [trackerFullScreen] = useTrackerFullScreen();
  const onTracker = (useSegments() as string[]).includes('tracker');
  // iOS hides the status bar for a screen, not for the app: apps built with the iOS 27 SDK can't
  // do the latter, so the <StatusBar hidden> elsewhere has no effect on iPhone and iPad.
  const statusBarHidden = isNativeChrome ? onTracker && trackerFullScreen : undefined;
  return (
    <>
    <ResumeInvite />
    <Stack screenOptions={{ headerShown: false }}>
      {/* On iPad each tab's own stack has the bar instead (see tab-stack.tsx). */}
      <Stack.Screen name="(tabs)" options={{ ...(isIPad ? undefined : duoBar), statusBarHidden }} />
      {/* Dialogs on iOS and iPadOS: real full-screen screens with their buttons in the navigation bar. */}
      <Stack.Screen name="dialog" options={{ presentation: 'fullScreenModal', headerShown: true, animation: 'slide_from_bottom' }} />
    </Stack>
    </>
  );
}

/**
 * Someone who opened an invite link while signed out comes back to it after signing in (the web's Apple and
 * Google sign-in return to the start of the app, not to the link).
 */
function ResumeInvite() {
  const session = useSession();
  const { phase } = useSync();
  const { sql } = useDatabaseConnection();
  const router = useRouter();
  const ready = Boolean(useRootNavigationState()?.key);
  const onInvite = (useSegments() as string[]).includes('invite');
  useEffect(() => {
    if (!ready || !session || phase !== 'on' || onInvite) return;
    void readPendingInvite(sql).then(async (token) => {
      if (!token) return;
      await clearPendingInvite(sql);
      router.replace(`/invite/${token}` as never);
    });
  }, [ready, session, phase, onInvite, sql, router]);
  return null;
}

function Loading({ background }: { background: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
      <ActivityIndicator />
    </View>
  );
}
