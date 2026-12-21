import type { GameDetail, GameSeatDetail } from '@cluestone/db';
import { type GameOutcome, type TurnSnapshot, commanderDamageLimit, seatOutcome, turnOrder } from '@cluestone/domain';
import { Image } from 'expo-image';
import { ChevronLeft, ChevronRight, Flag, Handshake, type LucideIcon, Swords, Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { lossColor, seatName, winColor } from '@/data/games';
import { radius, seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A darker green than winColor, so white text on it stays readable. */
const winFill = '#2f8a46';

/**
 * The top of a game's log: one banner with your result (a colored square with
 * its icon), and beside it on grey, the winner with their deck and a trophy.
 */
export function GameBanner({ game }: { game: Pick<GameDetail, 'status' | 'winner_seat' | 'seats'> }) {
  const colors = usePalette();
  const yours = game.seats.find((seat) => seat.player_kind === 'self');
  const outcome: GameOutcome = yours ? seatOutcome({ status: game.status, winnerSeat: game.winner_seat }, yours.seat) : 'other';
  const result: { label: string; icon: LucideIcon; fill: string; text: string } =
    outcome === 'win'
      ? { label: 'Win', icon: Trophy, fill: winFill, text: '#fff' }
      : outcome === 'loss'
        ? { label: 'Loss', icon: Swords, fill: lossColor, text: '#fff' }
        : game.status === 'drawn'
          ? { label: 'Draw', icon: Handshake, fill: colors.border, text: colors.text }
          : game.status === 'abandoned'
            ? { label: 'Abandoned', icon: Flag, fill: colors.border, text: colors.text }
            : { label: 'Ended', icon: Flag, fill: colors.border, text: colors.text };
  const ResultIcon = result.icon;
  const winner = game.status === 'completed' && game.winner_seat !== null ? game.seats.find((seat) => seat.seat === game.winner_seat) : undefined;
  const winnerName = game.winner_seat === null ? undefined : winner?.player_kind === 'self' ? 'You' : (winner?.player_name ?? `Seat ${game.winner_seat + 1}`);
  const summary =
    game.status === 'completed'
      ? winnerName
        ? `${winnerName}${winner?.deck_name ? ` · ${winner.deck_name}` : ''}`
        : 'Winner not recorded'
      : game.status === 'drawn'
        ? 'Nobody won'
        : game.status === 'abandoned'
          ? 'The game was left unfinished'
          : 'Still being played';
  return (
    <View style={[styles.banner, { backgroundColor: colors.surfaceRaised }]}>
      <View accessible accessibilityLabel={`Result: ${result.label}`} style={[styles.result, { backgroundColor: result.fill }]}>
        <ResultIcon size={26} color={result.text} />
        <Text style={[styles.resultText, { color: result.text }]}>{result.label}</Text>
      </View>
      <View style={styles.winner} accessible accessibilityLabel={game.status === 'completed' && winnerName ? `Winner: ${summary}` : summary}>
        {game.status === 'completed' && winnerName && <Trophy size={22} color={winColor} />}
        <Text numberOfLines={2} style={[styles.winnerText, { color: colors.text }]}>
          {summary}
        </Text>
      </View>
    </View>
  );
}

/**
 * The seats as at the table, as in the tracker's replay: each with its
 * player, deck, art (or seat color) and life. A tracked game steps through
 * its turns with the buttons below; a game logged by hand shows its seats
 * (with ending life if it was entered). Tapping a seat opens its notes.
 */
export function SeatGrid({
  game,
  art,
  onOpenSeat,
}: {
  game: GameDetail;
  /** Deck art by printing id (loadSeatArt). */
  art: ReadonlyMap<string, string>;
  onOpenSeat: (seat: number) => void;
}) {
  const colors = usePalette();
  const steps: { label: string; snapshot: TurnSnapshot; end?: boolean }[] = game.snapshots.map((snapshot) => ({
    label: `Round ${snapshot.round}, Turn ${snapshot.turn}`,
    snapshot,
  }));
  if (game.final && game.snapshots.length > 0)
    steps.push({ label: `End of game · Round ${game.final.round}, Turn ${game.final.turn}`, snapshot: game.final, end: true });
  const [index, setIndex] = useState(steps.length - 1);
  const step = steps[index];
  const snapshot = step?.snapshot ?? game.final;
  const seatCount = game.seat_count ?? game.final?.life.length ?? 4;
  const order = turnOrder(seatCount);
  const far = Math.floor(seatCount / 2);
  // Seats sit as at the table: the far side left to right, the near side right to left.
  const rows = [order.slice(0, far), order.slice(far).reverse()];
  const bySeat = new Map(game.seats.map((seat) => [seat.seat, seat]));

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((seat) => (
            <SeatTile
              key={seat}
              seat={seat}
              detail={bySeat.get(seat)}
              game={game}
              snapshot={snapshot}
              active={!!step && !step.end && snapshot?.activeSeat === seat}
              art={art.get(bySeat.get(seat)?.cover_printing_id ?? '')}
              onPress={() => onOpenSeat(seat)}
            />
          ))}
        </View>
      ))}
      {step && steps.length > 1 && (
        <View style={styles.stepper}>
          <StepButton label="Previous turn" disabled={index === 0} onPress={() => setIndex(index - 1)} left />
          <View style={styles.stepText}>
            <Text style={[styles.stepLabel, { color: colors.text }]}>{step.label}</Text>
            <Text style={[styles.stepCount, { color: colors.textMuted }]}>
              {step.end ? `${seatName(game.seats, step.snapshot.activeSeat)} was playing` : `${seatName(game.seats, step.snapshot.activeSeat)} to play`} · step{' '}
              {index + 1} of {steps.length}
            </Text>
          </View>
          <StepButton label="Next turn" disabled={index === steps.length - 1} onPress={() => setIndex(index + 1)} />
        </View>
      )}
    </View>
  );
}

function SeatTile({
  seat,
  detail,
  game,
  snapshot,
  active,
  art,
  onPress,
}: {
  seat: number;
  detail?: GameSeatDetail;
  game: GameDetail;
  snapshot?: TurnSnapshot;
  active: boolean;
  art?: string;
  onPress: () => void;
}) {
  const colors = usePalette();
  const color = seatColorValues[game.colors[seat] ?? 'red'];
  const name = detail ? (detail.player_kind === 'self' ? 'You' : detail.player_name) : `Seat ${seat + 1}`;
  const life = snapshot?.life[seat];
  const damage = (snapshot?.commanderDamage[seat] ?? []).flatMap((slots, source) =>
    slots.flatMap((amount, slot) => (amount > 0 ? [{ source, slot, amount }] : [])),
  );
  const out = life !== undefined && (life <= 0 || damage.some((entry) => entry.amount >= commanderDamageLimit));
  const won = game.status === 'completed' && game.winner_seat === seat;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}${detail?.deck_name ? `, ${detail.deck_name}` : ''}${life !== undefined ? `, ${life} life` : ''}${won ? ', winner' : ''}. Open notes`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.seat,
        { backgroundColor: color, borderColor: active ? colors.accent : won ? winColor : 'transparent' },
        pressed && styles.pressed,
      ]}>
      {art && (
        // Clipped to the border's inner corners: on iPhone the seat's own clip ignores its border, so the art would poke past the rounded border.
        <View style={styles.artClip} pointerEvents="none">
          <Image source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
          {/* Darkened so the white text reads over any art, with the seat's color along the bottom. */}
          <View style={[StyleSheet.absoluteFill, styles.shade]} />
          <View style={[styles.colorEdge, { backgroundColor: color }]} />
        </View>
      )}
      <View style={[styles.seatContent, out && styles.out]}>
        <View style={styles.nameRow}>
          {won && <Trophy size={14} color={winColor} />}
          <Text numberOfLines={1} style={styles.name}>
            {name}
          </Text>
        </View>
        {detail?.deck_name && (
          <Text numberOfLines={1} style={styles.deck}>
            {detail.deck_name}
          </Text>
        )}
        {life !== undefined && <Text style={styles.life}>{life}</Text>}
        {damage.length > 0 && (
          <Text numberOfLines={2} style={styles.damage}>
            {damage
              .map((entry) => `${entry.amount} from ${seatName(game.seats, entry.source)}${game.partner[entry.source] ? ` (${entry.slot + 1})` : ''}`)
              .join(', ')}
          </Text>
        )}
        {!detail && <Text style={styles.deck}>Tap to choose who played</Text>}
      </View>
    </Pressable>
  );
}

function StepButton({ label, disabled, onPress, left }: { label: string; disabled: boolean; onPress: () => void; left?: boolean }) {
  const colors = usePalette();
  const Icon = left ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.stepButton, { backgroundColor: colors.surfaceRaised }, (pressed || disabled) && styles.dim]}>
      <Icon size={24} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'stretch', borderRadius: radius.md, overflow: 'hidden', minHeight: 76 },
  result: { width: 96, alignItems: 'center', justifyContent: 'center', gap: 4, padding: spacing.sm },
  resultText: { fontSize: 18, fontWeight: '800' },
  winner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  winnerText: { flexShrink: 1, fontSize: 18, fontWeight: '700' },
  grid: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  seat: {
    flex: 1,
    minHeight: 120,
    borderRadius: radius.md,
    borderWidth: 3,
    overflow: 'hidden',
  },
  artClip: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.md - 3, overflow: 'hidden' },
  shade: { backgroundColor: 'rgba(0,0,0,0.5)' },
  colorEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 5 },
  seatContent: { flex: 1, padding: spacing.sm, alignItems: 'center', justifyContent: 'center', gap: 2 },
  out: { opacity: 0.4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  name: { color: '#fff', fontSize: 15, fontWeight: '700', flexShrink: 1 },
  deck: { color: '#fff', fontSize: 12, opacity: 0.9, textAlign: 'center' },
  life: { color: '#fff', fontSize: 36, fontWeight: '700', fontVariant: ['tabular-nums'] },
  damage: { color: '#fff', fontSize: 12, textAlign: 'center' },
  pressed: { opacity: 0.8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepText: { flex: 1, alignItems: 'center' },
  stepLabel: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  stepCount: { fontSize: 13, textAlign: 'center' },
  stepButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.4 },
});
