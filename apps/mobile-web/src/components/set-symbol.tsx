import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { setIconName } from '@/components/set-icon-names';
import { setSymbolAlias, setSymbolRoutes } from '@/components/set-symbol-routes';
import { usePalette } from '@/theme/use-palette';

// The same two sources as the Obsidian plugin. First choice is the mtg-vectors set symbol drawn in the
// rarity's own colors (shown as an image, untouched, so none of its detail is lost). Sets it doesn't have
// fall back to Scryfall's black set icon, which is drawn in the text color.
const vectorBase = 'https://raw.githubusercontent.com/Investigamer/mtg-vectors/main/svg/optimized/set';
const raritySuffix: Record<string, string> = { common: 'C', uncommon: 'U', rare: 'R', mythic: 'M', special: 'T' };

type Resolved = { kind: 'color'; uri: string } | { kind: 'mono'; xml: string } | null;

const found = new Map<string, Promise<boolean>>();
const resolved = new Map<string, Promise<Resolved>>();
const scryfallIcons = new Map<string, Promise<string | null>>();

/** Whether the file exists. A network failure isn't remembered, so the next view tries again. */
function exists(url: string): Promise<boolean> {
  let result = found.get(url);
  if (!result) {
    result = fetch(url, { method: 'HEAD' }).then(
      (response) => response.ok,
      () => {
        found.delete(url);
        return false;
      },
    );
    found.set(url, result);
  }
  return result;
}

function scryfallIcon(code: string): Promise<string | null> {
  const name = setIconName(code);
  let icon = scryfallIcons.get(name);
  if (!icon) {
    icon = fetch(`https://svgs.scryfall.io/sets/${name}.svg`)
      .then((response) => (response.ok ? response.text() : null))
      .then((text) => (text && text.includes('<svg') ? text : null))
      .catch(() => null);
    icon.then((text) => text === null && scryfallIcons.delete(name));
    scryfallIcons.set(name, icon);
  }
  return icon;
}

async function resolve(code: string, rarity: string | undefined): Promise<Resolved> {
  const suffix = rarity ? raritySuffix[rarity] : undefined;
  if (suffix && /^[a-z0-9]+$/i.test(code)) {
    const upper = code.toUpperCase();
    const parent = setIconName(code).toUpperCase();
    for (const candidate of new Set([upper, setSymbolRoutes[upper], setSymbolAlias[upper], parent])) {
      if (!candidate || candidate === 'DEFAULT') continue;
      const uri = `${vectorBase}/${candidate}/${suffix}.svg`;
      if (await exists(uri)) return { kind: 'color', uri };
    }
  }
  const xml = await scryfallIcon(code);
  return xml ? { kind: 'mono', xml } : null;
}

function resolveCached(code: string, rarity: string | undefined): Promise<Resolved> {
  const key = `${code.toLowerCase()}/${rarity ?? ''}`;
  let result = resolved.get(key);
  if (!result) {
    result = resolve(code, rarity);
    result.then((value) => value === null && resolved.delete(key));
    resolved.set(key, result);
  }
  return result;
}

/**
 * Most of Scryfall's icons set no fill at all (so they draw black) and the rest say fill="#000", so any fill
 * is dropped and the color is set once on the svg itself.
 */
function tint(xml: string, color: string): string {
  return xml.replace(/\sfill="[^"]*"/g, '').replace('<svg', `<svg fill="${color}"`);
}

/**
 * A set's symbol, in the rarity's colors where mtg-vectors has the set and in the text color otherwise.
 * Draws nothing until it has loaded, or for a set neither source has.
 */
export function SetSymbol({ code, rarity, height = 22 }: { code: string; rarity?: string; height?: number }) {
  const colors = usePalette();
  // The symbol is kept with its set and rarity, so a new card never shows the last one's while loading.
  const [loaded, setLoaded] = useState<{ key: string; symbol: Resolved }>();
  const key = `${code}/${rarity ?? ''}`;
  useEffect(() => {
    let current = true;
    resolveCached(code, rarity).then((symbol) => current && setLoaded({ key, symbol }));
    return () => {
      current = false;
    };
  }, [code, rarity, key]);
  const symbol = loaded?.key === key ? loaded.symbol : null;
  if (!symbol) return null;
  const width = height * 1.5;
  return (
    <View accessible accessibilityLabel={`${code.toUpperCase()}${rarity ? ` ${rarity}` : ''} set symbol`} style={{ width, height }}>
      {symbol.kind === 'color' ? (
        <Image source={{ uri: symbol.uri }} style={{ width, height }} contentFit="contain" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
      ) : (
        <SvgXml xml={tint(symbol.xml, colors.text)} width={width} height={height} />
      )}
    </View>
  );
}
