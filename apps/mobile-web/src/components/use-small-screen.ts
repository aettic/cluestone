import * as Device from 'expo-device';
import { Platform, useWindowDimensions } from 'react-native';

/**
 * A small phone: a window whose shorter side is under 700 points. That covers every
 * iPhone in either orientation and iPhone Duo open (about 951 by 669), but not an iPad.
 */
export function useSmallScreen() {
  const { width, height } = useWindowDimensions();
  return Math.min(width, height) < 700;
}

/**
 * Whether this is iPhone Duo, folded or open, either way up. There Cluestone uses Apple's
 * side bar: the system's clock, Wi-Fi and battery with the app's own buttons as native bar
 * buttons under them (see duo-bar.tsx). iOS decides where the bar goes in each position;
 * where it uses horizontal bars, the same buttons sit in a native bar along the top.
 */
export const isIPhoneDuo = Platform.OS === 'ios' && (Device.modelName ?? '').startsWith('iPhone Duo');

/**
 * On an iPhone the display's corners are rounded far more than a seat's or a panel's. iOS
 * doesn't tell apps the display's radius; this one is measured by eye from iPhone Duo, and
 * close to other recent iPhones'. Something that sits in a corner, a gap in from the edge,
 * rounds by this less the gap so the two curves run side by side.
 */
export const screenCornerRadius = 52;
