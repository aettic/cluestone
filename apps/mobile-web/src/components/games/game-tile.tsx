import type { GameSummary } from '@cluestone/db';
import { Image } from 'expo-image';
import { ChessKnight, Trophy } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeLength, describeResult, formatPlayedOn, lossColor, seatTitle, winColor, yourOutcome, yourSeat } from '@/data/games';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A game in a list: your deck's art (or the winner's), the date and length,
 * the result, and who played what. A green or red edge shows whether you won
 * or lost. `compact` leaves out the seats, for the small Recent games panels.
 */
export function GameTile({
  game,
  art,
  compact,
  onPress,
}: {
  game: GameSummary;
  /** Art crops by printing id. */
  art: ReadonlyMap<string, string>;
  compact?: boolean;
  onPress: () => void;
}) {
  const colors = usePalette();
  const outcome = yourOutcome(game);
  const mine = yourSeat(game);
  const winner = game.winner_seat === null ? undefined : game.seats.find((seat) => seat.seat === game.winner_seat);
  const cover = (mine ?? winner ?? game.seats[0])?.cover_printing_id;
  const image = cover ? art.get(cover) : undefined;
  const edge = outcome === 'win' ? winColor : outcome === 'loss' ? lossColor : colors.border;
  const details = [formatPlayedOn(game.played_on), describeLength(game)].filter(Boolean).join(' · ');
  const title = compact && mine?.deck_name ? `${mine.deck_name} · ${outcome === 'win' ? 'Won' : outcome === 'loss' ? 'Lost' : describeResult(game)}` : describeResult(game);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${details}. ${title}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: edge },
        pressed && styles.pressed,
      ]}>
      {image ? (
        <Image source={{ uri: image }} style={[styles.art, compact && styles.smallArt]} contentFit="cover" cachePolicy="disk" />
      ) : (
        <View style={[styles.art, compact && styles.smallArt, styles.noArt, { backgroundColor: colors.surfaceRaised }]}>
          <ChessKnight size={compact ? 18 : 24} color={colors.textMuted} />
        </View>
      )}
      <View style={styles.info}>
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
          {title}
        </Text>
        <Text numberOfLines={1} style={[styles.meta, { color: colors.textMuted }]}>
          {details}
        </Text>
        {!compact && game.seats.length > 0 && (
          <View style={styles.seats}>
            {game.seats.map((seat) => (
              <View key={seat.seat} style={styles.seat}>
                {game.status === 'completed' && game.winner_seat === seat.seat && <Trophy size={13} color={winColor} />}
                <Text numberOfLines={1} style={[styles.seatText, { color: seat.player_kind === 'self' ? colors.text : colors.textMuted }]}>
                  {seatTitle(seat, seat.seat)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
  },
  pressed: { opacity: 0.75 },
  art: { width: 88, height: 64, borderRadius: radius.sm },
  smallArt: { width: 56, height: 40 },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 2, minWidth: 0 },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 13 },
  seats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 2, marginTop: 2 },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  seatText: { fontSize: 13 },
});
