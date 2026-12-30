import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { setIconName } from '@/components/set-icon-names';
import { usePalette } from '@/theme/use-palette';

// Scryfall's set icons are one black shape with the inner details cut out, so painting the shape keeps every
// detail. Each icon is fetched once per run and kept in memory.
const icons = new Map<string, Promise<string | null>>();

function loadIcon(code: string): Promise<string | null> {
  const name = setIconName(code);
  let icon = icons.get(name);
  if (!icon) {
    icon = fetch(`https://svgs.scryfall.io/sets/${name}.svg`)
      .then((response) => (response.ok ? response.text() : null))
      .then((text) => (text && text.includes('<svg') ? text : null))
      .catch(() => null);
    // A failed fetch is tried again next time instead of leaving that set without a symbol.
    icon.then((text) => text === null && icons.delete(name));
    icons.set(name, icon);
  }
  return icon;
}

// The Obsidian plugin's rarity fills: a diagonal (135deg) gradient per rarity. Common is plain near-black.
const rarityStops: Record<string, [string, string, string]> = {
  common: ['#181818', '#181818', '#181818'],
  uncommon: ['#657988', '#e0edf4', '#8298a6'],
  rare: ['#866323', '#f4df8c', '#af8536'],
  mythic: ['#ad3424', '#ffc167', '#be4926'],
  special: ['#6b3e7d', '#e2acef', '#88519e'],
  bonus: ['#6b3e7d', '#e2acef', '#88519e'],
};

function viewBoxWidth(xml: string): number {
  const box = /viewBox="\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)/.exec(xml);
  return box ? Number(box[1]) : 500;
}

/**
 * Paints the icon with a fill (a color, or a gradient from `stops`) and, optionally, an outline. Most of
 * Scryfall's icons set no fill (so they draw black) and the rest say fill="#000", so any fill is dropped
 * and the paint is set once on the svg itself.
 */
function paint(xml: string, options: { fill?: string; stops?: [string, string, string]; id?: string; stroke?: { color: string; width: number } }): string {
  const { fill, stops, stroke } = options;
  // Instances share one page on web, so each rarity's gradient needs its own id.
  const id = options.id ?? 'g';
  const gradient = stops
    ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${stops.map((color, i) => `<stop offset="${i / 2}" stop-color="${color}"/>`).join('')}</linearGradient></defs>`
    : '';
  const attrs = `fill="${stops ? `url(#${id})` : fill}"${stroke ? ` stroke="${stroke.color}" stroke-width="${stroke.width}" stroke-linejoin="round"` : ''}`;
  return xml.replace(/\s(fill|stroke)="[^"]*"/g, '').replace(/<svg([^>]*)>/, (_tag, rest: string) => `<svg${rest} ${attrs}>${gradient}`);
}

/**
 * A set's symbol, from Scryfall's set icons, filled with the rarity's gradient as in the Obsidian plugin
 * (muted grey when the rarity is unknown) and given a soft outline in the muted text color so the
 * near-black common stays visible on dark. Draws nothing until the icon has loaded, or for a set Scryfall
 * has no icon for.
 */
export function SetSymbol({ code, rarity, height = 22 }: { code: string; rarity?: string; height?: number }) {
  const colors = usePalette();
  // The icon is kept with its set code, so a new code never shows the last set's symbol while loading.
  const [loaded, setLoaded] = useState<{ code: string; xml: string | null }>();
  useEffect(() => {
    let current = true;
    loadIcon(code).then((text) => current && setLoaded({ code, xml: text }));
    return () => {
      current = false;
    };
  }, [code]);
  const xml = loaded?.code === code ? loaded.xml : null;
  if (!xml) return null;
  const width = height * 1.5;
  const stops = rarity ? rarityStops[rarity] : undefined;
  // About a pixel of outline: the stroke is centered on the edge, so only half shows outside the shape.
  const outline = (viewBoxWidth(xml) / width) * 1.6;
  return (
    <View accessible accessibilityLabel={`${code.toUpperCase()}${rarity ? ` ${rarity}` : ''} set symbol`} style={{ width, height }}>
      <View style={StyleSheet.absoluteFill}>
        <SvgXml xml={paint(xml, { fill: colors.textMuted, stroke: { color: colors.textMuted, width: outline } })} width={width} height={height} />
      </View>
      <View style={StyleSheet.absoluteFill}>
        <SvgXml xml={paint(xml, stops ? { stops, id: `rarity-${rarity}` } : { fill: colors.textMuted })} width={width} height={height} />
      </View>
    </View>
  );
}
