import { useSyncExternalStore } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';

/** What the Appearance setting can be: follow the device, or always light or dark. */
export type AppearanceChoice = 'system' | 'light' | 'dark';

export const appearanceChoices: AppearanceChoice[] = ['system', 'light', 'dark'];

export function isAppearanceChoice(value: unknown): value is AppearanceChoice {
  return value === 'system' || value === 'light' || value === 'dark';
}

let choice: AppearanceChoice = 'system';
const listeners = new Set<() => void>();
const LOCAL_KEY = 'cluestone-appearance';

// On the web the saved choice is also kept in the browser, so the first paint already uses it.
if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
  try {
    const saved = localStorage.getItem(LOCAL_KEY);
    if (isAppearanceChoice(saved)) choice = saved;
  } catch {
    // Storage can be blocked; the saved setting still applies once the database loads.
  }
}

/** Sets the choice everywhere: the app's own colors, and the native chrome (tab bar, pickers, alerts). */
export function setAppearanceChoice(next: AppearanceChoice) {
  choice = next;
  try {
    // 'unspecified' hands control back to the device. Not available (or not needed) everywhere, so never let it throw.
    Appearance.setColorScheme(next === 'system' ? 'unspecified' : next);
  } catch {
    // The app's own colors follow `choice` regardless.
  }
  if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_KEY, next);
    } catch {
      // Ignored, see above.
    }
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppearanceChoice(): AppearanceChoice {
  return useSyncExternalStore(subscribe, () => choice, () => choice);
}

/** The scheme to draw with: the chosen one, or the device's when the choice is "Same as system". */
export function useScheme(): 'light' | 'dark' {
  const system = useColorScheme();
  const picked = useAppearanceChoice();
  if (picked !== 'system') return picked;
  return system === 'light' ? 'light' : 'dark';
}
