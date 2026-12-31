import { loadAsync } from 'expo-font';
import { useSyncExternalStore } from 'react';
import { Platform, type TextStyle } from 'react-native';

// On web an unknown family with no fallback renders in the browser's default serif, so name sans-serif fallbacks
// in case the font file is blocked or dropped after it was marked loaded.
const style: TextStyle = {
  fontFamily: Platform.OS === 'web' ? 'BebasNeue, system-ui, -apple-system, "Segoe UI", sans-serif' : 'BebasNeue',
  fontWeight: 'normal',
};
const listeners = new Set<() => void>();
let loaded = false;
let started = false;

function load(attempt: number) {
  loadAsync({ BebasNeue: require('../../assets/fonts/BebasNeue/BebasNeue-Regular.ttf') }).then(
    () => {
      loaded = true;
      listeners.forEach((listener) => listener());
    },
    // A slow first load can time out (web gives up after 12 seconds). Every number on screen shares this one
    // loader, so they would all stay on the system font; try again until it arrives.
    () => setTimeout(() => load(attempt + 1), Math.min(30000, 1000 * 2 ** attempt)),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    load(0);
  }
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The tracker's number font (Bebas Neue, SIL Open Font License; the license is next to the font file).
 * Until it has loaded the numbers keep the system font, so nothing waits on it. It only has a regular
 * weight, so bold is switched off. All numbers share one loader, so they switch together, and a failed
 * load is retried instead of leaving the numbers already on screen on the system font.
 */
export function useLifeFont(): TextStyle | undefined {
  return useSyncExternalStore(subscribe, () => (loaded ? style : undefined), () => undefined);
}
