import { loadAsync } from 'expo-font';
import { useSyncExternalStore } from 'react';
import { Text, type TextStyle } from 'react-native';

import { setGlyphs } from '@/components/set-glyphs';
import { usePalette } from '@/theme/use-palette';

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

/**
 * A set's symbol (Keyrune, SIL Open Font License) in the text color, one color for every rarity. Draws nothing for a set Keyrune
 * doesn't have, or until the font has loaded.
 */
export function SetSymbol({ code, size = 22 }: { code: string; size?: number }) {
  const colors = usePalette();
  const ready = useSyncExternalStore(subscribe, () => loaded, () => false);
  const glyph = setGlyph(code);
  if (!glyph || !ready) return null;
  const style: TextStyle = { fontFamily: FAMILY, fontSize: size, lineHeight: size + 2, color: colors.text };
  return (
    <Text accessibilityLabel={`${code.toUpperCase()} set symbol`} style={style}>
      {glyph}
    </Text>
  );
}
