import * as Device from 'expo-device';
import { Platform, useWindowDimensions } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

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
/**
 * iOS and iPadOS: the app uses the system's own bars (a native tab bar, and the page's buttons as
 * native navigation bar buttons) instead of its floating toolbar. Desktop and Android keep the toolbar.
 */
export const isNativeChrome = Platform.OS === 'ios';

export const isIPhoneDuo = Platform.OS === 'ios' && (Device.modelName ?? '').startsWith('iPhone Duo');

/**
 * The safe-area edges a page pads by, so the side bar's controls never cover its content.
 * Pages keep clear of the sides (the camera cutout when turned sideways, or Duo's side bar),
 * and `bottom` adds the bottom edge, except on Duo, where scrolling content runs to the screen's
 * bottom edge.
 */
export function pageEdges(bottom = false): Edge[] {
  // On Duo the page runs to the bottom of the screen under the tab bar; it pads its end by the
  // bar's inset instead (see BottomInset).
  if (isNativeChrome) return ['left', 'right'];
  if (bottom) return ['left', 'right', 'bottom'];
  return ['left', 'right'];
}

/**
 * On an iPhone the display's corners are rounded far more than a seat's or a panel's. iOS
 * doesn't tell apps the display's radius; this one is measured by eye from iPhone Duo, and
 * close to other recent iPhones'. Something that sits in a corner, a gap in from the edge,
 * rounds by this less the gap so the two curves run side by side.
 */
export const screenCornerRadius = 52;

/**
 * Whether the window is too short for the side bar to hold the page's buttons and the five-tab
 * bar together, as on iPhone Duo folded and turned sideways. The tabs then collapse into one
 * menu button among the page's buttons (see duo-bar.tsx).
 */
export function useShortScreen() {
  const { height } = useWindowDimensions();
  return isIPhoneDuo && height < 500;
}
