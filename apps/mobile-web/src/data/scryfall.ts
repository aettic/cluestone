import { Scryfall } from '@cluestone/scryfall';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * The app's one Scryfall client, so every screen shares its request spacing.
 * Browsers don't let pages set a User-Agent; native apps name themselves as Scryfall asks.
 */
export const scryfall = new Scryfall(
  (url, init) => fetch(url, init),
  Platform.OS === 'web' ? {} : { 'User-Agent': `Cluestone/${Constants.expoConfig?.version ?? '0'}` },
);
