import { Stack } from 'expo-router';

import { useDuoBarOptions } from '@/components/duo-bar';

/** This tab's own stack, so on iOS its navigation bar sits inside the tab controller (see duo-bar.tsx). */
export default function TabStackLayout() {
  return <Stack screenOptions={useDuoBarOptions()} />;
}
