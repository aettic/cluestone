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
 * Whether this is iPhone Duo open and held wide (about 951 by 669). Other iPhones are under
 * 600 points on their short side, and an iPad is 700 or more, so only the Duo falls in between.
 * There the system shows its clock, Wi-Fi and battery in a vertical strip down one side, and
 * the toolbar's buttons join them as native bar buttons (see duo-bar.tsx). iOS only.
 */
export function useDuoWide() {
  const { width, height } = useWindowDimensions();
  const short = Math.min(width, height);
  return Platform.OS === 'ios' && width > height && short >= 600 && short < 700;
}

/**
 * On an iPhone the display's corners are rounded far more than a seat's or a panel's. iOS
 * doesn't tell apps the display's radius; this one is measured by eye from iPhone Duo, and
 * close to other recent iPhones'. Something that sits in a corner, a gap in from the edge,
 * rounds by this less the gap so the two curves run side by side.
 */
export const screenCornerRadius = 52;
