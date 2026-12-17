import { router, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/native-tabs';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDuoPageInset } from '@/components/duo-bar';
import { Toolbar, tabButtons } from '@/components/toolbar';
import { useTrackerFullScreen } from '@/components/tracker-status';
import { isIPhoneDuo, useShortScreen } from '@/components/use-small-screen';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function TabsLayout() {
  return isIPhoneDuo ? <DuoTabs /> : <TopBarTabs />;
}

/** Everywhere but iPhone Duo: the app's own toolbar along the top. */
function TopBarTabs() {
  return (
    <Tabs tabBar={(props) => <Toolbar {...props} />} screenOptions={{ headerShown: false, tabBarPosition: 'top' }}>
      <Tabs.Screen name="index" options={{ title: 'Cluestone' }} />
      <Tabs.Screen name="tracker" options={{ title: 'Tracker' }} />
      <Tabs.Screen name="decks" options={{ title: 'Decks' }} />
      <Tabs.Screen name="games" options={{ title: 'Games' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

/**
 * iPhone Duo: the five tabs are the native tab bar, which iOS puts at the bottom of its side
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
      <NativeTabs tintColor={colors.tint} hidden={trackerFullScreen || short}>
        {tabButtons.map(({ route, label, sfSymbol }) => (
          <NativeTabs.Trigger key={route} name={route}>
            <NativeTabs.Trigger.Icon sf={sfSymbol} />
            <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
      {short && !trackerFullScreen && <TabsMenuButton />}
    </View>
  );
}

/**
 * Too short for the tab bar beside the page's buttons: the tabs become one round button drawn by
 * the app at the bottom of the side bar (the system's bar buttons all gather at the top), showing
 * the current tab's icon and opening a list of the five.
 */
function TabsMenuButton() {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const [open, setOpen] = useState(false);
  const tabIndex = segments.indexOf('(tabs)');
  const route = (tabIndex >= 0 ? segments[tabIndex + 1] : undefined) ?? 'index';
  const current = tabButtons.find((tab) => tab.route === route) ?? tabButtons[0]!;
  const size = 44;
  // The side bar is on the left or the right; its width is the inset on that side.
  const onRight = insets.right > insets.left;
  const bar = Math.max(insets.left, insets.right);
  const edge = bar >= size ? (bar - size) / 2 : spacing.sm;
  const side = onRight ? { right: edge } : { left: edge };
  const bottom = Math.max(insets.bottom, 0) + spacing.sm;
  return (
    <>
      {open && <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />}
      {open && (
        <View style={[styles.menu, side, { bottom: bottom + size + spacing.sm, backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          {tabButtons.map(({ route: tab, path, label, Icon }) => (
            <Pressable
              key={tab}
              accessibilityRole="menuitem"
              onPress={() => {
                setOpen(false);
                router.navigate(path);
              }}
              style={styles.menuItem}>
              <Icon size={20} color={tab === route ? colors.tint : colors.text} />
              <Text style={[styles.menuLabel, { color: tab === route ? colors.tint : colors.text }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Go to… (now on ${current.label})`}
        onPress={() => setOpen((value) => !value)}
        style={[styles.button, side, { bottom, width: size, height: size, backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <current.Icon size={22} color={colors.tint} />
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  menu: { position: 'absolute', borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 4, minWidth: 170 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  menuLabel: { fontSize: 16, fontWeight: '500' },
});
