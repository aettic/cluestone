import type { GameSeatDetail } from '@cluestone/db';
import { type GameOutcome, type SeatColor, seatOutcome } from '@cluestone/domain';
import { Flag, Handshake, type LucideIcon, Swords, Trophy } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { lossColor, winColor } from '@/data/games';
import { radius, seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A darker green than winColor, so white text on it stays readable. */
const winFill = '#2f8a46';

/**
 * A game's result at a glance, as in the plugin: a tile with your result,
 * then one tile per seat with its player, deck and ending life. Your seat
 * comes first. Tapping a seat chooses who sat there, when onPickSeat is given.
 */
export function ResultBar({
  status,
  winnerSeat,
  seatCount,
  life,
  seats,
  colors: seatColors,
  onPickSeat,
}: {
  status: string;
  winnerSeat: number | null | undefined;
  seatCount: number;
  /** Ending life by seat; left out for a game logged by hand. */
  life?: readonly number[];
  seats: readonly GameSeatDetail[];
  colors: readonly SeatColor[];
  onPickSeat?: (seat: number) => void;
}) {
  const colors = usePalette();
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const yours = seats.find((seat) => seat.player_kind === 'self');
  const decided = status === 'completed';
  const outcome: GameOutcome = yours ? seatOutcome({ status, winnerSeat }, yours.seat) : 'other';
  const order = Array.from({ length: seatCount }, (_, seat) => seat).sort(
    (a, b) => Number(b === yours?.seat) - Number(a === yours?.seat),
  );

  const result: { label: string; icon: LucideIcon; fill: string; text: string } =
    outcome === 'win'
      ? { label: 'Win', icon: Trophy, fill: winFill, text: '#fff' }
      : outcome === 'loss'
        ? { label: 'Loss', icon: Swords, fill: lossColor, text: '#fff' }
        : status === 'drawn'
          ? { label: 'Draw', icon: Handshake, fill: colors.surfaceRaised, text: colors.text }
          : status === 'abandoned'
            ? { label: 'Abandoned', icon: Flag, fill: colors.surfaceRaised, text: colors.text }
            : decided && winnerSeat !== null && winnerSeat !== undefined
              ? { label: `${winnerName(bySeat.get(winnerSeat), winnerSeat)} won`, icon: Trophy, fill: colors.surfaceRaised, text: colors.text }
              : { label: 'Ended', icon: Flag, fill: colors.surfaceRaised, text: colors.text };
  const ResultIcon = result.icon;

  return (
    <View style={styles.bar}>
      <View accessibilityLabel={`Result: ${result.label}`} style={[styles.tile, styles.resultTile, { backgroundColor: result.fill }]}>
        <ResultIcon size={26} color={result.text} />
        <Text numberOfLines={2} style={[styles.resultText, { color: result.text }]}>
          {result.label}
        </Text>
      </View>
      {order.map((seat) => {
        const detail = bySeat.get(seat);
        const name = detail ? (detail.player_kind === 'self' ? 'You' : detail.player_name) : `Seat ${seat + 1}`;
        const won = decided && winnerSeat === seat;
        const lost = decided && !won;
        const Icon = won ? Trophy : lost ? Swords : undefined;
        const endingLife = life?.[seat];
        const content = (
          <>
            <View style={styles.tileTop}>
              {Icon && <Icon size={16} color={won ? winColor : colors.textMuted} />}
              <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
                {name}
              </Text>
            </View>
            {detail?.deck_name && (
              <View style={[styles.deckPill, { borderColor: colors.border }]}>
                <Text numberOfLines={1} style={[styles.deckText, { color: colors.textMuted }]}>
                  {detail.deck_name}
                </Text>
              </View>
            )}
            {endingLife !== undefined && <Text style={[styles.life, { color: colors.text }]}>{endingLife}</Text>}
          </>
        );
        const tileStyle = [
          styles.tile,
          { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderLeftColor: seatColorValues[seatColors[seat] ?? 'red'] },
        ];
        const summary = `${name}${detail?.deck_name ? `, ${detail.deck_name}` : ''}${won ? ', won' : lost ? ', lost' : ''}${endingLife !== undefined ? `, ${endingLife} life` : ''}`;
        return onPickSeat ? (
          <Pressable
            key={seat}
            accessibilityRole="button"
            accessibilityLabel={`Seat ${seat + 1}: ${summary}. Choose the player and deck`}
            onPress={() => onPickSeat(seat)}
            style={({ pressed }) => [...tileStyle, pressed && styles.pressed]}>
            {content}
          </Pressable>
        ) : (
          <View key={seat} accessibilityLabel={`Seat ${seat + 1}: ${summary}`} style={tileStyle}>
            {content}
          </View>
        );
      })}
    </View>
  );
}

function winnerName(detail: GameSeatDetail | undefined, seat: number): string {
  return detail?.player_name ?? `Seat ${seat + 1}`;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    flexGrow: 1,
    flexBasis: 96,
    minHeight: 92,
    padding: spacing.sm + 2,
    gap: 6,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
  },
  resultTile: { alignItems: 'center', justifyContent: 'center', borderWidth: 0, borderLeftWidth: 0 },
  resultText: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontSize: 16, fontWeight: '700' },
  deckPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  deckText: { fontSize: 12, fontWeight: '600' },
  life: { marginTop: 'auto', fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.7 },
});
