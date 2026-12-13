import {
  type TrackerGame,
  advanceTurn,
  changeLife,
  isSeatOut,
  newGame,
  previousTurn,
  turnOrder,
} from '@cluestone/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LifeTapZones } from '@/components/life-tap-zones';
import { Body, Card, Screen } from '@/components/screen';
import { radius, seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A small preview of the tracker rules running in the app. The real tracker
 * (layouts for 2 to 6 seats, commander damage, Rewind, dice …) is Milestone 2.
 */
export default function TrackerScreen() {
  const [game, setGame] = useState<TrackerGame>(() => newGame({ seatCount: 4 }));
  const colors = usePalette();
  const order = turnOrder(game.seatCount);
  const rows = [order.slice(0, game.seatCount / 2), order.slice(game.seatCount / 2).reverse()];

  return (
    <Screen title="Tracker">
      <Card>
        <Body>
          Turn {game.turn} · Round {game.round} · Seat {game.activeSeat + 1} is playing
        </Body>
        <Body muted>A preview of the life tracker. The full tracker arrives in Milestone 2.</Body>
      </Card>
      {rows.map((row, index) => (
        <View key={index} style={styles.row}>
          {row.map((seat) => (
            <View
              key={seat}
              testID={`seat-${seat + 1}`}
              style={[
                styles.seat,
                { backgroundColor: seatColorValues[game.colors[seat]!] },
                isSeatOut(game, seat) && styles.out,
                game.activeSeat === seat && { borderColor: colors.accent },
              ]}>
              <LifeTapZones label={`Seat ${seat + 1}`} onChange={(delta) => setGame((current) => changeLife(current, seat, delta))} />
              <Text style={styles.seatLabel}>Seat {seat + 1}</Text>
              <Text style={styles.life} accessibilityLabel={`Seat ${seat + 1} life`}>
                {game.life[seat]}
              </Text>
            </View>
          ))}
        </View>
      ))}
      <View style={styles.row}>
        <ActionButton label="Previous turn" onPress={() => setGame(previousTurn)} />
        <ActionButton label="Next turn" onPress={() => setGame((current) => advanceTurn(current))} />
        <ActionButton label="New game" onPress={() => setGame(newGame({ seatCount: 4 }))} />
      </View>
    </Screen>
  );
}

function ActionButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }, pressed && styles.pressed]}>
      <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  seat: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    minHeight: 180,
    justifyContent: 'center',
    borderRadius: radius.lg,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  out: { opacity: 0.35 },
  // Taps pass through the text to the tap zones underneath.
  seatLabel: { color: '#fff', fontWeight: '600', pointerEvents: 'none' },
  life: { color: '#fff', fontSize: 56, fontWeight: '700', fontVariant: ['tabular-nums'], pointerEvents: 'none' },
  action: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.7 },
});
