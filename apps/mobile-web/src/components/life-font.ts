import { useFonts } from 'expo-font';
import type { TextStyle } from 'react-native';

/**
 * The tracker's number font (LT Saeada, SIL Open Font License). Until it has loaded the numbers keep the
 * system font, so nothing waits on it. It only has a regular weight, so bold is switched off.
 */
export function useLifeFont(): TextStyle | undefined {
  const [loaded] = useFonts({ LTSaeada: require('../../assets/fonts/LTSaeada-Regular.otf') });
  return loaded ? { fontFamily: 'LTSaeada', fontWeight: 'normal' } : undefined;
}
