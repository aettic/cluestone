import { useColorScheme } from 'react-native';

import { type Palette, palette } from './colors';

/** The palette for the device's light or dark setting. */
export function usePalette(): Palette {
  return useColorScheme() === 'light' ? palette.light : palette.dark;
}
