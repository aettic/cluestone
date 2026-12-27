import * as Device from 'expo-device';
import { Dimensions, Platform } from 'react-native';

/**
 * The display's corner radius in points, by iPhone model identifier. Neither iOS nor React Native offers
 * this to apps (only a private UIKit property, which App Review rejects), so these are the values
 * measured by the community for each model. Values are approximate and can be corrected here.
 */
const iPhoneRadius: Record<string, number> = {
  'iPhone10,3': 39, 'iPhone10,6': 39, // X
  'iPhone11,2': 39, 'iPhone11,4': 39, 'iPhone11,6': 39, // XS, XS Max
  'iPhone11,8': 41.5, 'iPhone12,1': 41.5, // XR, 11
  'iPhone12,3': 39, 'iPhone12,5': 39, // 11 Pro, 11 Pro Max
  'iPhone13,1': 44, 'iPhone14,4': 44, // 12 mini, 13 mini
  'iPhone13,2': 47.33, 'iPhone13,3': 47.33, 'iPhone14,5': 47.33, 'iPhone14,2': 47.33, 'iPhone14,7': 47.33, // 12, 12 Pro, 13, 13 Pro, 14
  'iPhone13,4': 53.33, 'iPhone14,3': 53.33, 'iPhone14,8': 53.33, // 12 Pro Max, 13 Pro Max, 14 Plus
  'iPhone15,2': 55, 'iPhone15,3': 55, 'iPhone15,4': 55, 'iPhone15,5': 55, // 14 Pro, 14 Pro Max, 15, 15 Plus
  'iPhone16,1': 55, 'iPhone16,2': 55, 'iPhone17,3': 55, 'iPhone17,4': 55, // 15 Pro, 15 Pro Max, 16, 16 Plus
  'iPhone17,1': 62, 'iPhone17,2': 62, // 16 Pro, 16 Pro Max
};

/** Measured on an iPhone Duo and a 15 Pro, the table's values ran a point or two tight; every iPhone gets this much extra. */
const iPhoneExtra = 2;

/** The iPad Pro (M4 and later) display's corner radius, measured on a screenshot of the 13-inch (M5) simulator. */
const iPadProMRadius = 30;

/**
 * The iPad Pros from the M4 on. expo-device can't name them: its list spells their identifiers differently
 * from what iPadOS reports, and a simulator only says "arm64". So go by identifier, or by the screen's size
 * in points, which no other iPad shares.
 */
function isIPadProM(id: string): boolean {
  if (/^iPad(16,[3-6]|17,[1-4])\b/.test(id)) return true;
  const { width, height } = Dimensions.get('screen');
  const size = `${Math.min(width, height)}x${Math.max(width, height)}`;
  return size === '1032x1376' || size === '834x1210';
}

function lookUp(): number {
  if (Platform.OS !== 'ios') return 0;
  const id = Device.modelId ?? '';
  if ((Device.modelName ?? '').startsWith('iPhone Duo')) return 52 + iPhoneExtra; // measured by eye
  const known = iPhoneRadius[id];
  if (known) return known + iPhoneExtra;
  // A model newer than this table (or the simulator): its generation's radius, else a typical recent iPhone's.
  if (id.startsWith('iPhone')) return 55 + iPhoneExtra;
  // The M4 and later iPad Pros (11 and 13 inch) have rounder corners than other iPads.
  if (isIPadProM(id)) return iPadProMRadius;
  // Other iPads' corners are only slightly rounded.
  return 18;
}

/** The corner radius of this device's display, or 0 where unknown or square. */
export const deviceCornerRadius = lookUp();
