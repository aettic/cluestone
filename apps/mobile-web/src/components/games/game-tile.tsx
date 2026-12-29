import type { GameSummary } from '@cluestone/db';
import { ArtImage } from '@/components/art-image';
import { ChessKnight, Swords, Trophy } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeLength, describeResult, formatPlayedDay, formatPlayedOn, lossColor, seatTitle, winColor, yourOutcome, yourSeat } from '@/data/games';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A game in a list: your deck's art (or the winner's), the date and length,
 * the result, and who played what. A green or red edge shows whether you won
 * or lost. `compact` leaves out the seats, for the small Recent games panels.
 * `brief` goes further for small phones: a smaller picture, the deck's name as
 * the title, and only the day and the outcome below it ("Dec 11 · Lost").
 */
export function GameTile({
  game,
  art,
  compact,
  brief,
  minHeight,
  resultIcon,
  stacked,
  selected,
  onPress,
}: {
  game: GameSummary;
  /** Art crops by printing id. */
  art: ReadonlyMap<string, string>;
  compact?: boolean;
  /** Even shorter than `compact`, for the Statistics panel on small phones. */
  brief?: boolean;
  /** At least this tall, so the tiles of a short list match. */
  minHeight?: number;
  /** Show a win or loss icon where the art goes (the page is already about one deck). */
  resultIcon?: boolean;
  /** For narrow columns: a small picture beside the result, then the date and one line per other player across the whole tile. */
  stacked?: boolean;
  /** Outlined, while the game is open beside the list (only with `stacked`). */
  selected?: boolean;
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
  const said = outcome === 'win' ? 'Won' : outcome === 'loss' ? 'Lost' : describeResult(game);
  const title = brief ? (mine?.deck_name ?? describeResult(game)) : compact && mine?.deck_name ? `${mine.deck_name} · ${said}` : describeResult(game);
  const meta = brief ? [formatPlayedDay(game.played_on), mine?.deck_name ? said : ''].filter(Boolean).join(' · ') : details;
  const small = compact || brief;
  if (stacked) {
    // The title already says who won, so the winner's line is only their deck, right under it.
    const champion = game.status === 'completed' ? winner : undefined;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${details}. ${title}`}
        accessibilityState={{ selected }}
        onPress={onPress}
        style={({ pressed }) => [styles.tile, styles.stackedTile, { backgroundColor: colors.surface, borderColor: selected ? colors.tint : colors.border, borderLeftColor: edge }, pressed && styles.pressed]}>
        <View style={styles.stackedTop}>
          {resultIcon && outcome ? (
            outcome === 'win' ? <Trophy size={22} color={winColor} /> : <Swords size={22} color={lossColor} />
          ) : image ? (
            <ArtImage source={{ uri: image }} style={[styles.art, styles.smallArt]} contentFit="cover" cachePolicy="memory-disk" />
          ) : (
            <View style={[styles.art, styles.smallArt, styles.noArt, { backgroundColor: colors.surfaceRaised }]}>
              <ChessKnight size={18} color={colors.textMuted} />
            </View>
          )}
          <View style={styles.stackedTitle}>
            <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
            {!!champion?.deck_name && <Text style={[styles.seatText, { color: champion.player_kind === 'self' ? colors.text : colors.textMuted }]}>{champion.deck_name}</Text>}
          </View>
        </View>
        <Text style={[styles.meta, { color: colors.textMuted }]}>{meta}</Text>
        {game.seats
          .filter((seat) => seat !== champion)
          .map((seat) => (
            <Text key={seat.seat} style={[styles.seatText, { color: seat.player_kind === 'self' ? colors.text : colors.textMuted }]}>
              {seatTitle(seat, seat.seat)}
            </Text>
          ))}
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${details}. ${brief && mine?.deck_name ? `${mine.deck_name} · ${said}` : title}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        brief && styles.briefTile,
        minHeight !== undefined && { minHeight },
        { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: edge },
        pressed && styles.pressed,
      ]}>
      {resultIcon && outcome ? (
        <View style={styles.resultIcon}>{outcome === 'win' ? <Trophy size={24} color={winColor} /> : <Swords size={24} color={lossColor} />}</View>
      ) : image ? (
        <View style={[styles.art, small && styles.smallArt, brief && styles.briefArt]}>
          <ArtImage source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        </View>
      ) : (
        <View style={[styles.art, small && styles.smallArt, brief && styles.briefArt, styles.noArt, { backgroundColor: colors.surfaceRaised }]}>
          <ChessKnight size={brief ? 14 : small ? 18 : 24} color={colors.textMuted} />
        </View>
      )}
      <View style={styles.info}>
        <Text numberOfLines={brief ? 2 : 1} style={[styles.title, brief && styles.briefTitle, { color: colors.text }]}>
          {title}
        </Text>
        <Text numberOfLines={1} style={[styles.meta, brief && styles.briefMeta, { color: colors.textMuted }]}>
          {meta}
        </Text>
        {!small && game.seats.length > 0 && (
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
  briefTile: { gap: spacing.sm, paddingVertical: 6 },
  briefArt: { width: 40, height: 30 },
  briefTitle: { fontSize: 14 },
  briefMeta: { fontSize: 12 },
  resultIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
  stackedTile: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  stackedTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stackedTitle: { flex: 1, minWidth: 0 },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 2, minWidth: 0 },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 13 },
  seats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 2, marginTop: 2 },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  seatText: { fontSize: 13 },
});
