import { Stack } from 'expo-router';

import { useDuoBarOptions } from '@/components/duo-bar';

/** The game history, a game's own page, and logging a game by hand. */
export default function GamesLayout() {
  return <Stack screenOptions={useDuoBarOptions()} />;
}
