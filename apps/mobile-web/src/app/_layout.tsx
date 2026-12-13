import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense } from 'react';
import { ActivityIndicator, View, useColorScheme } from 'react-native';

import { databaseName, initDatabase } from '@/data/database';
import { palette } from '@/theme/colors';

export default function RootLayout() {
  const scheme = useColorScheme() === 'light' ? 'light' : 'dark';
  const colors = palette[scheme];
  const base = scheme === 'light' ? DefaultTheme : DarkTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, background: colors.background, card: colors.surface, text: colors.text, border: colors.border, primary: colors.accent },
  };
  return (
    <ThemeProvider value={theme}>
      <Suspense fallback={<Loading background={colors.background} />}>
        <SQLiteProvider databaseName={databaseName} onInit={initDatabase} useSuspense>
          <Stack screenOptions={{ headerShown: false }} />
        </SQLiteProvider>
      </Suspense>
      <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
    </ThemeProvider>
  );
}

function Loading({ background }: { background: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
      <ActivityIndicator />
    </View>
  );
}
