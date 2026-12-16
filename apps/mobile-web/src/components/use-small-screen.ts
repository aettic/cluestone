import { useVerticalBarEdgeIOS } from 'expo-status-bar';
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
 * iOS only for now: web and iPad keep the top bar.
 */
export function useDuoWide() {
  const { width, height } = useWindowDimensions();
  const short = Math.min(width, height);
  return Platform.OS === 'ios' && width > height && short >= 600 && short < 700;
}

/**
 * On iPhone Duo held wide, the system shows its clock, Wi-Fi and battery in a vertical strip
 * down one side, and the app's navigation and page actions move from the top bar into a rail
 * beside it, so the page gets the full height. This is the rail's side, or undefined for the
 * top bar. The strip stays on the same side of the device as it turns, so the rail can be
 * on the left; with no strip (it's turned off for the full-screen tracker), the right.
 */
export function useDuoSidebar(): 'left' | 'right' | undefined {
  const duo = useDuoWide();
  const edge = useVerticalBarEdgeIOS();
  if (!duo) return undefined;
  return edge === 'leading' ? 'left' : 'right';
}

/**
 * On an iPhone the display's corners are rounded far more than a seat's or a panel's. iOS
 * doesn't tell apps the display's radius; this one is measured by eye from iPhone Duo, and
 * close to other recent iPhones'. Something that sits in a corner, a gap in from the edge,
 * rounds by this less the gap so the two curves run side by side.
 */
export const screenCornerRadius = 52;
