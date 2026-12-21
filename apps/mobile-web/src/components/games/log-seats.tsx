import { type GameEnding, turnOrder } from '@cluestone/domain';
import { ArtCredit } from '@/components/card-text';
import { Image } from 'expo-image';
import { Check, Trophy } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { winColor } from '@/data/games';
import { defaultSeatColorValue, radius, spacing } from '@/theme/colors';

export interface LogSeat {
  /** "Sam", or "Player 2" when nobody is chosen. */
  player: string;
  deck?: string;
  /** The deck's art crop, shown in place of the seat's color. */
  art?: string;
  /** The seat's own color (a tracked game's), where it differs from the default for its place. */
  color?: string;
}

/**
 * The seats of a game being logged, laid out like the tracker: the far side
 * left to right, the near side right to left. Each seat shows its color, or
 * its deck's art once a deck is chosen. Tapping a seat chooses who played it;
 * the box in its corner marks the winner.
 */
export function LogSeats({
  seats,
  ending,
  onChoose,
  onEnding,
}: {
  seats: readonly LogSeat[];
  ending?: GameEnding;
  /** Without it, tapping a seat marks it the winner (for correcting a result). */
  onChoose?: (seat: number) => void;
  onEnding: (ending: GameEnding | undefined) => void;
}) {
  const order = turnOrder(seats.length);
  const far = Math.floor(seats.length / 2);
  // As in the replay: the far side, then the near side.
  const rows = [order.slice(0, far), order.slice(far).reverse()];
  const winner = ending?.kind === 'win' ? ending.seat : undefined;

  return (
    <View style={styles.table}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((seat) => {
            const info = seats[seat]!;
            const won = winner === seat;
            const name = info.deck ? `${info.player} · ${info.deck}` : info.player;
            return (
              <View key={seat} style={[styles.seat, won && styles.wonSeat, winner !== undefined && !won && styles.lostSeat]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={onChoose ? `Choose the player and deck for seat ${seat + 1}` : `${name} won`}
                  onPress={() => (onChoose ? onChoose(seat) : onEnding({ kind: 'win', seat }))}
                  style={[styles.face, { backgroundColor: info.color ?? defaultSeatColorValue(seat) }]}>
                  {info.art && (
                    <>
                      <Image source={{ uri: info.art }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                      <ArtCredit uri={info.art} compact corner="bottom-right" plain />
                      <View style={styles.shade} />
                    </>
                  )}
                  <Text numberOfLines={1} style={styles.player}>
                    {info.player}
                  </Text>
                  {info.deck && (
                    <Text numberOfLines={1} style={styles.deck}>
                      {info.deck}
                    </Text>
                  )}
                </Pressable>
                {won && (
                  <View style={styles.trophy} pointerEvents="none">
                    <Trophy size={18} color="#3a2a00" strokeWidth={2.5} />
                    <Text style={styles.trophyText}>Winner</Text>
                  </View>
                )}
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${name} won`}
                  accessibilityState={{ checked: won }}
                  hitSlop={8}
                  onPress={() => onEnding(won ? undefined : { kind: 'win', seat })}
                  style={[styles.box, won && styles.boxChecked]}>
                  {won && <Check size={18} color="#fff" strokeWidth={3} />}
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  seat: { flex: 1, borderRadius: radius.md, borderWidth: 3, borderColor: 'transparent' },
  wonSeat: { borderColor: '#ffd75e' },
  lostSeat: { opacity: 0.6 },
  face: {
    minHeight: 104,
    borderRadius: radius.md - 3,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
    paddingHorizontal: 36,
    gap: 2,
  },
  // Keeps white text readable on bright art.
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.42)' },
  player: { color: '#fff', fontSize: 17, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  deck: { color: '#fff', fontSize: 13, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  box: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trophy: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: '#ffd75e',
  },
  trophyText: { color: '#3a2a00', fontSize: 13, fontWeight: '700' },
  boxChecked: { backgroundColor: winColor, borderColor: winColor },
});
