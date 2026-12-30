import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { setIconName } from '@/components/set-icon-names';
import { usePalette } from '@/theme/use-palette';

// Scryfall's set icons are one black shape with the inner details cut out, so drawing the shape in the
// text color keeps every detail. Each icon is fetched once per run and kept in memory.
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

/**
 * Draws the icon in one color. Most of Scryfall's icons set no fill at all (so they draw black) and the rest
 * say fill="#000", so any fill is dropped and the color is set once on the svg itself.
 */
function tint(xml: string, color: string): string {
  return xml.replace(/\sfill="[^"]*"/g, '').replace('<svg', `<svg fill="${color}"`);
}

/**
 * A set's symbol, from Scryfall's set icons, in the text color. Draws nothing until the icon has loaded,
 * or for a set Scryfall has no icon for.
 */
export function SetSymbol({ code, height = 22 }: { code: string; height?: number }) {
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
  return (
    <View accessible accessibilityLabel={`${code.toUpperCase()} set symbol`} style={{ width: height * 1.5, height, alignItems: 'center', justifyContent: 'center' }}>
      <SvgXml xml={tint(xml, colors.text)} width={height * 1.5} height={height} />
    </View>
  );
}
