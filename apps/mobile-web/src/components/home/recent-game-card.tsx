import type { GameSummary } from '@cluestone/db';
import { ArtImage } from '@/components/art-image';
import { ChessKnight, Flag, Handshake, Swords, Trophy } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPlayedDate, formatPlayedOn, lossColor, winColor, yourOutcome, yourSeat } from '@/data/games';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A recent game on the home page, as in the plugin: your deck's art as a
 * banner, then a trophy or crossed swords for how it went, your deck, the date and who
 * else played. Nothing is cut off; the card grows to fit. `small` tightens the
 * text and spacing for a small phone, where three cards share one row.
 */
export function RecentGameCard({
  game,
  art,
  small,
  onPress,
}: {
  game: GameSummary;
  art: ReadonlyMap<string, string>;
  small?: boolean;
  onPress: () => void;
}) {
  const colors = usePalette();
  const mine = yourSeat(game);
  const outcome = yourOutcome(game);
  const cover = (mine ?? game.seats[0])?.cover_printing_id;
  const image = cover ? art.get(cover) : undefined;
  const result =
    outcome === 'win'
      ? { label: 'Win', Icon: Trophy, color: winColor }
      : outcome === 'loss'
        ? { label: 'Loss', Icon: Swords, color: lossColor }
        : game.status === 'drawn'
          ? { label: 'Draw', Icon: Handshake, color: colors.textMuted }
          : { label: 'Abandoned', Icon: Flag, color: colors.textMuted };
  const others = game.seats.filter((seat) => seat.player_kind !== 'self').map((seat) => seat.player_name);
  const date = small ? formatPlayedDate(game.played_on) : formatPlayedOn(game.played_on);
  const opponents = others.length > 0 ? `vs ${others.join(', ')}` : 'No opponents recorded';
  const details = `${date}. ${opponents}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${result.label}. ${mine?.deck_name ?? 'No deck'}. ${details}`}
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
          <result.Icon size={small ? 15 : 18} color={result.color} strokeWidth={2.5} />
          <Text style={[styles.resultText, small && styles.smallResultText, { color: result.color }]}>{result.label}</Text>
        </View>
        <Text style={[styles.deck, small && styles.smallDeck, { color: colors.text }]}>{mine?.deck_name ?? 'No deck chosen'}</Text>
        <Text style={[styles.details, small && styles.smallDetails, { color: colors.textMuted }]}>{date}</Text>
        <Text style={[styles.details, small && styles.smallDetails, { color: colors.textMuted }]}>{opponents}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Every card in the row is as tall as the tallest one.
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
