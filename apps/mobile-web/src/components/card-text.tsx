import { type CardRulesFace, parseCardRules, splitRulesLine } from '@cluestone/domain';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgUri, SvgXml } from 'react-native-svg';

import { artistNib, cardSymbols } from '@/components/card-symbol-data';
import { SetSymbol } from '@/components/set-symbol';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * One card symbol such as {T}, {2}, {W/U} or {B/P}. Symbols the plugin
 * bundles draw offline; rarer ones ({X}, {E}, {S} …) load from Scryfall.
 */
export function CardSymbol({ symbol, size = 18 }: { symbol: string; size?: number }) {
  const key = symbol.replace(/\//g, '');
  const style = Platform.OS === 'web' ? styles.inline : undefined;
  const xml = cardSymbols[key];
  return (
    <View accessible accessibilityLabel={`{${symbol}}`} style={[{ width: size, height: size }, styles.symbol, style]}>
      {xml ? (
        <SvgXml xml={xml} width={size} height={size} />
      ) : (
        <SvgUri uri={`https://svgs.scryfall.io/card-symbols/${encodeURIComponent(key)}.svg`} width={size} height={size} />
      )}
    </View>
  );
}

/** A mana cost such as {2}{B}{R} as symbols in a row. */
export function ManaCost({ cost, size = 18 }: { cost: string; size?: number }) {
  const symbols = [...cost.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]!);
  if (symbols.length === 0) return null;
  return (
    <View style={styles.cost} accessibilityLabel={cost}>
      {symbols.map((symbol, index) => (symbol === '//' ? null : <CardSymbol key={`${symbol}${index}`} symbol={symbol} size={size} />))}
    </View>
  );
}

/** A rules line with its symbols drawn and reminder text in italics. */
function RulesLine({ line }: { line: string }) {
  const colors = usePalette();
  return (
    <Text style={[styles.rules, { color: colors.text }]}>
      {splitRulesLine(line).map((part, index) =>
        part.kind === 'symbol' ? (
          <CardSymbol key={index} symbol={part.symbol} size={17} />
        ) : (
          <Text key={index} style={part.reminder && styles.reminder}>
            {part.text}
          </Text>
        ),
      )}
    </Text>
  );
}

function Face({ face, setSymbol }: { face: CardRulesFace; setSymbol?: { code: string; rarity?: string } }) {
  const colors = usePalette();
  return (
    <View>
      <View style={[styles.row, { borderBottomColor: colors.border }]}>
        <Text style={[styles.name, { color: colors.text }]}>{face.name}</Text>
        <ManaCost cost={face.cost} />
      </View>
      {!!face.type && (
        <View style={[styles.row, { borderBottomColor: colors.border }]}>
          <Text style={[styles.type, { color: colors.text }]}>{face.type}</Text>
          {setSymbol && (
            <View style={styles.setSymbol}>
              <SetSymbol code={setSymbol.code} rarity={setSymbol.rarity} />
            </View>
          )}
        </View>
      )}
      <View style={styles.body}>
        {face.rules.map((line, index) => (
          <RulesLine key={index} line={line} />
        ))}
        {!!face.stats && <Text style={[styles.stats, { color: colors.text }]}>{face.stats}</Text>}
      </View>
    </View>
  );
}

/** A card's Oracle text laid out like the card: name and cost, type line, rules, stats. Faces one after another. */
export function CardRules({ name, oracleText, setSymbol }: { name: string; oracleText?: string; setSymbol?: { code: string; rarity?: string } }) {
  const colors = usePalette();
  const faces = parseCardRules(oracleText, name);
  if (faces.length === 0) return null;
  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      {faces.map((face, index) => (
        <View key={index} style={index > 0 && [styles.nextFace, { borderTopColor: colors.border }]}>
          <Face face={face} setSymbol={index === 0 ? setSymbol : undefined} />
        </View>
      ))}
    </View>
  );
}

/**
 * The credit Scryfall's guidelines ask for wherever its art crop shows: the
 * artist and the image's source. Scryfall's card data has no copyright
 * string (only the artist), so the notice is Wizards' general one.
 */
export function copyrightLine(artist: string): string {
  return `Illustrated by ${artist}\n™ & © Wizards of the Coast\nCard image from Scryfall`;
}

/**
 * The pen nib and the artist's name, as printed at the bottom of a card.
 * Hovering it (web, iPad with a pointer) or tapping it shows the copyright
 * credit above it. `align` is the side the credit sits on, so the bubble
 * grows away from that edge.
 */
export function ArtistCredit({ artist, align = 'left' }: { artist?: string; align?: 'left' | 'right' }) {
  const colors = usePalette();
  const [shown, setShown] = useState(false);
  if (!artist) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copyrightLine(artist)}
      onHoverIn={() => setShown(true)}
      onHoverOut={() => setShown(false)}
      onPress={() => setShown(!shown)}
      style={[styles.artist, align === 'right' && styles.artistRight]}>
      <SvgXml xml={artistNib} width={18} height={18} color={colors.textMuted} />
      <Text style={[styles.artistName, { color: colors.textMuted }]}>{artist}</Text>
      {shown && (
        <View
          pointerEvents="none"
          style={[styles.credit, align === 'right' ? styles.creditRight : styles.creditLeft, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          <Text style={[styles.creditText, { color: colors.text }]}>{copyrightLine(artist)}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  symbol: { alignItems: 'center', justifyContent: 'center' },
  // Inside a line of rules text, sit on the text's middle like a letter.
  inline: {
    display: 'inline-flex' as 'flex',
    verticalAlign: 'middle',
    marginHorizontal: 1,
    marginTop: -3,
  },
  cost: { flexDirection: 'row', gap: 2, alignItems: 'center' },
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  nextFace: { borderTopWidth: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  type: { fontSize: 16, flexShrink: 1 },
  // Pushed to the right end of the type row.
  setSymbol: { marginLeft: 'auto' },
  body: { padding: spacing.md, gap: 8 },
  rules: { fontSize: 16, lineHeight: 24 },
  reminder: { fontStyle: 'italic' },
  stats: { fontSize: 17, fontWeight: '700', alignSelf: 'flex-end' },
  artist: { flexDirection: 'row', alignItems: 'center', gap: 6, zIndex: 10 },
  artistRight: { alignSelf: 'flex-end' },
  credit: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: 6,
    width: 260,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  creditLeft: { left: 0 },
  creditRight: { right: 0 },
  creditText: { fontSize: 13, lineHeight: 18 },
  artistName: { fontSize: 15 },
});
