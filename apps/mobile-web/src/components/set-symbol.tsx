import { loadAsync } from 'expo-font';
import { useSyncExternalStore } from 'react';
import { Text, type TextStyle } from 'react-native';

import { setGlyphs } from '@/components/set-glyphs';
import { useScheme } from '@/theme/color-scheme';

const FAMILY = 'Keyrune';
const listeners = new Set<() => void>();
let loaded = false;
let started = false;

function load(attempt: number) {
  loadAsync({ [FAMILY]: require('../../assets/fonts/Keyrune/keyrune.ttf') }).then(
    () => {
      loaded = true;
      listeners.forEach((listener) => listener());
    },
    () => setTimeout(() => load(attempt + 1), Math.min(30000, 1000 * 2 ** attempt)),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    load(0);
  }
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The glyph for a Scryfall set code. Promo and token sets have their own codes ("pmh3", "tmh3");
 * when Keyrune has no symbol for one, the parent set's symbol stands in.
 */
export function setGlyph(code: string): string | undefined {
  const key = code.toLowerCase();
  if (setGlyphs[key]) return setGlyphs[key];
  if (key.length > 3 && (key[0] === 'p' || key[0] === 't')) return setGlyphs[key.slice(1)];
  return undefined;
}

// Keyrune's rarity colors. Its common is near black and its silver is dim, so on a dark background both are lightened.
const lightRarity: Record<string, string> = { common: '#1A1718', uncommon: '#707883', rare: '#A58E4A', mythic: '#BF4427', special: '#652978', bonus: '#BF4427' };
const darkRarity: Record<string, string> = { common: '#D4D4D8', uncommon: '#A9B3BF', rare: '#D1B65F', mythic: '#E8643F', special: '#A56BC4', bonus: '#E8643F' };

/**
 * A set's symbol (Keyrune, SIL Open Font License) tinted by rarity. Draws nothing for a set Keyrune
 * doesn't have, or until the font has loaded.
 */
export function SetSymbol({ code, rarity, size = 22 }: { code: string; rarity?: string; size?: number }) {
  const scheme = useScheme();
  const ready = useSyncExternalStore(subscribe, () => loaded, () => false);
  const glyph = setGlyph(code);
  if (!glyph || !ready) return null;
  const colors = scheme === 'dark' ? darkRarity : lightRarity;
  const style: TextStyle = { fontFamily: FAMILY, fontSize: size, lineHeight: size + 2, color: colors[rarity ?? 'common'] ?? colors.common };
  return (
    <Text accessibilityLabel={`${code.toUpperCase()} ${rarity ?? ''} set symbol`.trim()} style={style}>
      {glyph}
    </Text>
  );
}
