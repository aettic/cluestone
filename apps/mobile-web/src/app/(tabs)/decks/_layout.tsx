import { Stack } from 'expo-router';

import { useDuoBarOptions } from '@/components/duo-bar';

/** The deck library, and a deck's own page on top of it. */
export default function DecksLayout() {
  return <Stack screenOptions={useDuoBarOptions()} />;
}
