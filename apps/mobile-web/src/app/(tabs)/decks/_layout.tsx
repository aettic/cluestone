import { Stack } from 'expo-router';

/** The deck library, and a deck's own page on top of it. */
export default function DecksLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
