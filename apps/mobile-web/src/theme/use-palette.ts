import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';

import { type Palette, palette } from './colors';

/** Set where a surface keeps one palette whatever the device's setting is (a seat's dark drawer). */
export const PaletteOverride = createContext<Palette | undefined>(undefined);

/** The palette for the device's light or dark setting. */
export function usePalette(): Palette {
  const forced = useContext(PaletteOverride);
  const scheme = useColorScheme();
  return forced ?? (scheme === 'light' ? palette.light : palette.dark);
}
