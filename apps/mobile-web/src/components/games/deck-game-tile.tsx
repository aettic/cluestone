import type { GameSummary } from '@cluestone/db';
import { Flag, Handshake, Swords, Trophy } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPlayedDate, lossColor, winColor, yourOutcome, yourSeat } from '@/data/games';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A game in a deck's sidebar, where the deck is always the same: your result
 * as an icon beside the green or red edge (a trophy or crossed swords; a
 * handshake for a draw, a flag otherwise), then the date and who you played
 * against.
 */
/** `compact`: smaller text and one line of opponents, for the deck page on a small phone. */
export function DeckGameTile({ game, compact, onPress }: { game: GameSummary; compact?: boolean; onPress: () => void }) {
  const colors = usePalette();
  const outcome = yourOutcome(game);
  const mine = yourSeat(game);
  const opponents = game.seats.filter((seat) => seat !== mine).map((seat) => seat.player_name);
  const date = formatPlayedDate(game.played_on);
  const result =
    outcome === 'win'
      ? { label: 'Win', Icon: Trophy, color: winColor }
      : outcome === 'loss'
        ? { label: 'Loss', Icon: Swords, color: lossColor }
        : game.status === 'drawn'
          ? { label: 'Draw', Icon: Handshake, color: colors.textMuted }
          : { label: 'Abandoned', Icon: Flag, color: colors.textMuted };
  const edge = outcome === 'win' || outcome === 'loss' ? result.color : colors.border;
  const against = opponents.length > 0 ? opponents.join(', ') : 'No opponents recorded';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${date}. ${result.label}. Against ${against}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        compact && styles.compactTile,
        { backgroundColor: withAlpha(colors.surface, 0.8), borderColor: colors.border, borderLeftColor: edge },
        pressed && styles.pressed,
      ]}>
      <result.Icon size={compact ? 16 : 20} color={result.color} />
      <View style={styles.info}>
        <Text numberOfLines={1} style={[styles.date, compact && styles.compactDate, { color: colors.text }]}>
          {date}
        </Text>
        <Text numberOfLines={compact ? 1 : 2} style={[styles.opponents, compact && styles.compactOpponents, { color: colors.textMuted }]}>
          {against}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
  },
  pressed: { opacity: 0.75 },
  compactTile: { gap: spacing.sm, paddingVertical: 6, paddingHorizontal: spacing.sm },
  compactDate: { fontSize: 13 },
  compactOpponents: { fontSize: 12 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  date: { fontSize: 15, fontWeight: '700' },
  opponents: { fontSize: 14 },
});
