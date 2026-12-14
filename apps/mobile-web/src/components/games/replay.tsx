import type { GameDetail } from '@cluestone/db';
import { type TurnSnapshot, commanderDamageLimit, turnOrder } from '@cluestone/domain';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { seatName } from '@/data/games';
import { radius, seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * Replay: step through a tracked game turn by turn. Each step shows life and
 * the commander damage each seat had taken at the start of that turn, with the
 * active player outlined; the last step is how the game ended.
 */
export function Replay({ game }: { game: GameDetail }) {
  const colors = usePalette();
  const steps: { label: string; snapshot: TurnSnapshot; end?: boolean }[] = game.snapshots.map((snapshot) => ({
    label: `Round ${snapshot.round}, Turn ${snapshot.turn}`,
    snapshot,
  }));
  if (game.final) steps.push({ label: `End of game · Round ${game.final.round}, Turn ${game.final.turn}`, snapshot: game.final, end: true });
  const [index, setIndex] = useState(steps.length - 1);
  const step = steps[index];
  if (!step) return null;
  const { snapshot } = step;
  const seatCount = snapshot.life.length;
  const order = turnOrder(seatCount);
  const far = Math.floor(seatCount / 2);
  // Seats sit as at the table: the far side left to right, the near side right to left.
  const rows = [order.slice(0, far), order.slice(far).reverse()];

  return (
    <View style={styles.replay}>
      <View style={styles.stepper}>
        <StepButton label="Previous turn" disabled={index === 0} onPress={() => setIndex(index - 1)} left />
        <View style={styles.stepText}>
          <Text style={[styles.stepLabel, { color: colors.text }]}>{step.label}</Text>
          <Text style={[styles.stepCount, { color: colors.textMuted }]}>
            {step.end ? `${seatName(game.seats, snapshot.activeSeat)} was playing` : `${seatName(game.seats, snapshot.activeSeat)} to play`} · step{' '}
            {index + 1} of {steps.length}
          </Text>
        </View>
        <StepButton label="Next turn" disabled={index === steps.length - 1} onPress={() => setIndex(index + 1)} />
      </View>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((seat) => {
            const damage = (snapshot.commanderDamage[seat] ?? []).flatMap((slots, source) =>
              slots.flatMap((amount, slot) => (amount > 0 ? [{ source, slot, amount }] : [])),
            );
            const out = (snapshot.life[seat] ?? 0) <= 0 || damage.some((entry) => entry.amount >= commanderDamageLimit);
            return (
              <View
                key={seat}
                accessibilityLabel={`${seatName(game.seats, seat)}: ${snapshot.life[seat]} life`}
                style={[
                  styles.seat,
                  { backgroundColor: seatColorValues[game.colors[seat] ?? 'red'] },
                  out && styles.out,
                  snapshot.activeSeat === seat && !step.end && { borderColor: colors.accent },
                ]}>
                <Text numberOfLines={1} style={styles.name}>
                  {seatName(game.seats, seat)}
                </Text>
                <Text style={styles.life}>{snapshot.life[seat]}</Text>
                <Text numberOfLines={2} style={styles.damage}>
                  {damage
                    .map(
                      (entry) =>
                        `${entry.amount} from ${seatName(game.seats, entry.source)}${game.partner[entry.source] ? ` (${entry.slot + 1})` : ''}`,
                    )
                    .join(', ') || ' '}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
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
  replay: { gap: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepText: { flex: 1, alignItems: 'center' },
  stepLabel: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  stepCount: { fontSize: 13, textAlign: 'center' },
  stepButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.4 },
  row: { flexDirection: 'row', gap: spacing.sm },
  seat: {
    flex: 1,
    minHeight: 110,
    borderRadius: radius.md,
    borderWidth: 3,
    borderColor: 'transparent',
    padding: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  out: { opacity: 0.35 },
  name: { color: '#fff', fontSize: 14, fontWeight: '600' },
  life: { color: '#fff', fontSize: 36, fontWeight: '700', fontVariant: ['tabular-nums'] },
  damage: { color: '#fff', fontSize: 12, textAlign: 'center' },
});
