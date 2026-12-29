import { ArtImage } from '@/components/art-image';
import { ChessKnight, GitCommitVertical, SquareStack } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPlayedDate, formatPlayedOn } from '@/data/games';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A deck event on the home page: a deck was created, or a new version of it was saved.
 * Laid out like a recent game tile (deck art banner, what happened, the deck, the date),
 * and it opens the deck. `small` tightens the text for a small phone.
 */
export function DeckEventCard({
  kind,
  deckName,
  detail,
  date,
  image,
  small,
  onPress,
}: {
  kind: 'created' | 'revision';
  deckName: string;
  /** For a revision, "Version 3". */
  detail?: string;
  /** An ISO timestamp. */
  date: string;
  image?: string;
  small?: boolean;
  onPress: () => void;
}) {
  const colors = usePalette();
  const label = kind === 'created' ? 'Deck created' : 'New version';
  const Icon = kind === 'created' ? SquareStack : GitCommitVertical;
  const day = date.slice(0, 10);
  const when = small ? formatPlayedDate(day) : formatPlayedOn(day);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${deckName}. ${detail ? `${detail}. ` : ''}${when}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && styles.pressed]}>
      {image ? (
        <ArtImage source={{ uri: image }} style={styles.banner} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.banner, styles.noArt, { backgroundColor: colors.surfaceRaised }]}>
          <ChessKnight size={28} color={colors.textMuted} />
        </View>
      )}
      <View style={[styles.info, small && styles.smallInfo]}>
        <View style={styles.result}>
          <Icon size={small ? 15 : 18} color={colors.tint} strokeWidth={2.5} />
          <Text style={[styles.resultText, small && styles.smallResultText, { color: colors.tint }]}>{label}</Text>
        </View>
        <Text style={[styles.deck, small && styles.smallDeck, { color: colors.text }]}>{deckName}</Text>
        <Text style={[styles.details, small && styles.smallDetails, { color: colors.textMuted }]}>{when}</Text>
        <Text style={[styles.details, small && styles.smallDetails, { color: colors.textMuted }]}>{detail ?? ' '}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pressed: { opacity: 0.8 },
  banner: { width: '100%', aspectRatio: 2.4 },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  info: { padding: spacing.md, gap: 4 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  resultText: { fontSize: 15, fontWeight: '700' },
  deck: { fontSize: 18, fontWeight: '700' },
  details: { fontSize: 15, lineHeight: 21 },
  smallInfo: { padding: spacing.sm + 2, gap: 2 },
  smallResultText: { fontSize: 13 },
  smallDeck: { fontSize: 15 },
  smallDetails: { fontSize: 13, lineHeight: 18 },
});
