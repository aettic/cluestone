import { type CardRulesFace, artistForArt, parseCardRules, splitRulesLine } from '@cluestone/domain';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Platform, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { SvgUri, SvgXml } from 'react-native-svg';

import { artistNib, cardSymbols } from '@/components/card-symbol-data';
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

function Face({ face }: { face: CardRulesFace }) {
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
        </View>
      )}
      <View style={styles.body}>
        {face.rules.map((line, index) => (
          <RulesLine key={index} line={line} />
        ))}
        {face.stats && <Text style={[styles.stats, { color: colors.text }]}>{face.stats}</Text>}
      </View>
    </View>
  );
}

/** A card's Oracle text laid out like the card: name and cost, type line, rules, stats. Faces one after another. */
export function CardRules({ name, oracleText }: { name: string; oracleText?: string }) {
  const colors = usePalette();
  const faces = parseCardRules(oracleText, name);
  if (faces.length === 0) return null;
  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      {faces.map((face, index) => (
        <View key={index} style={index > 0 && [styles.nextFace, { borderTopColor: colors.border }]}>
          <Face face={face} />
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

/**
 * The credit on top of an art crop, in the image's own corner: the pen nib and (unless `compact`) the
 * artist's name on a dark pill, with the full copyright notice on hover or tap. `uri` is the crop's address; the
 * artist is looked up from it. Put it inside the view that holds the image. Draws nothing for art
 * with no known artist.
 */
export function ArtCredit({
  uri,
  compact,
  corner = 'bottom-left',
  plain,
}: {
  uri?: string;
  compact?: boolean;
  corner?: 'bottom-left' | 'bottom-right';
  /** Just the label, not a button: for art inside a button, which can't hold another (the full notice is on the card). */
  plain?: boolean;
}) {
  const artist = artistForArt(uri);
  const [shown, setShown] = useState(false);
  const colors = usePalette();
  if (!artist) return null;
  const right = corner === 'bottom-right';
  if (plain) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.artCredit, right && styles.artCreditRight]}>
        <View style={styles.artPill}>
          <SvgXml xml={artistNib} width={14} height={14} color="#fff" />
          {!compact && (
            <Text numberOfLines={1} style={styles.artPillText}>
              {artist}
            </Text>
          )}
        </View>
      </View>
    );
  }
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.artCredit, right && styles.artCreditRight]}>
      {shown && (
        <View pointerEvents="none" style={[styles.artBubble, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          <Text style={[styles.creditText, { color: colors.text }]}>{copyrightLine(artist)}</Text>
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copyrightLine(artist)}
        hitSlop={8}
        onHoverIn={() => setShown(true)}
        onHoverOut={() => setShown(false)}
        onPress={(event) => {
          event.stopPropagation?.();
          setShown(!shown);
        }}
        style={styles.artPill}>
        <SvgXml xml={artistNib} width={14} height={14} color="#fff" />
        {!compact && (
          <Text numberOfLines={1} style={styles.artPillText}>
            {artist}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

/** An art crop with Scryfall's artist credit on it: `style` is the box's size and shape. */
export function ArtImage({
  uri,
  style,
  compact = true,
  corner,
  plain,
}: {
  uri: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  corner?: 'bottom-left' | 'bottom-right';
  plain?: boolean;
}) {
  const radiusOfBox = StyleSheet.flatten(style)?.borderRadius;
  return (
    <View style={style}>
      <Image source={{ uri }} style={[StyleSheet.absoluteFill, { borderRadius: radiusOfBox }]} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
      <ArtCredit uri={uri} compact={compact} corner={corner} plain={plain} />
    </View>
  );
}

const styles = StyleSheet.create({
  artCredit: { justifyContent: 'flex-end', alignItems: 'flex-start', padding: 4, gap: 4 },
  artCreditRight: { alignItems: 'flex-end' },
  artBubble: { maxWidth: '100%', padding: 6, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  artPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    paddingVertical: 2,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  artPillText: { color: '#fff', fontSize: 11, flexShrink: 1 },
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
  type: { fontSize: 16 },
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
