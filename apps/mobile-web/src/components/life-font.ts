import { useFonts } from 'expo-font';
import type { TextStyle } from 'react-native';

/**
 * The tracker's number font (Bebas Neue, SIL Open Font License; the license is next to the font file).
 * Until it has loaded the numbers keep the system font, so nothing waits on it. It only has a regular
 * weight, so bold is switched off.
 */
export function useLifeFont(): TextStyle | undefined {
  const [loaded] = useFonts({ BebasNeue: require('../../assets/fonts/BebasNeue/BebasNeue-Regular.ttf') });
  return loaded ? { fontFamily: 'BebasNeue', fontWeight: 'normal' } : undefined;
}
