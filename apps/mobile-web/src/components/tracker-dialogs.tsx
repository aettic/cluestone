import {
  type GameEnding,
  type SeatCount,
  type TrackerGame,
  seatCounts,
  turnOrder,
} from '@cluestone/domain';
import { Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { ConfirmDialog, Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export interface TrackerSettings {
  startingLife: number;
  syncCommanderDamage: boolean;
}

export const startingLifeChoices = [20, 40, 60] as const;

function SeatDot({ game, seat }: { game: TrackerGame; seat: number }) {
  return <View style={[styles.dot, { backgroundColor: seatColorValues[game.colors[seat]!] }]} />;
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

/** Number of players (starts a new game), starting life (used by the next new game or reset) and commander damage sync. */
export function SettingsDialog({
  settings,
  seatCount,
  onChange,
  onNewGame,
  onClose,
}: {
  settings: TrackerSettings;
  seatCount: SeatCount;
  onChange: (settings: TrackerSettings) => void;
  /** Starts a new game with this many players. */
  onNewGame: (seatCount: SeatCount) => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [pendingCount, setPendingCount] = useState<SeatCount>();
  return (
    <Dialog title="Settings" onClose={onClose}>
      <DialogText>Number of players</DialogText>
      <DialogActions>
        {seatCounts.map((count) => (
          <DialogButton
            key={count}
            label={String(count)}
            accessibilityLabel={`${count} players`}
            selected={(pendingCount ?? seatCount) === count}
            onPress={() => setPendingCount(count === seatCount ? undefined : count)}
          />
        ))}
      </DialogActions>
      {pendingCount !== undefined ? (
        <>
          <DialogText muted>Changing the number of players starts a new game.</DialogText>
          <DialogActions>
            <DialogButton label={`New ${pendingCount}-player game`} kind="warning" onPress={() => onNewGame(pendingCount)} />
          </DialogActions>
        </>
      ) : null}
      <DialogText>Starting life</DialogText>
      <DialogActions>
        {startingLifeChoices.map((life) => (
          <DialogButton
            key={life}
            label={String(life)}
            accessibilityLabel={`Start at ${life} life`}
            selected={settings.startingLife === life}
            onPress={() => onChange({ ...settings, startingLife: life })}
          />
        ))}
      </DialogActions>
      <DialogText muted>Applies when you reset or start a new game.</DialogText>
      <View style={styles.switchRow}>
        <DialogText>Sync commander damage with life</DialogText>
        <Switch
          accessibilityLabel="Sync commander damage with life"
          value={settings.syncCommanderDamage}
          onValueChange={(syncCommanderDamage) => onChange({ ...settings, syncCommanderDamage })}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
          {...{ activeThumbColor: '#fff' }}
        />
      </View>
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

export function ResetDialog({ startingLife, onReset, onClose }: { startingLife: number; onReset: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      title="Reset game?"
      message={`Everyone returns to ${startingLife} life. Commander damage and turn history are cleared, and a starting player is chosen at random.`}
      confirmLabel="Reset game"
      onConfirm={onReset}
      onClose={onClose}
    />
  );
}

// ---------------------------------------------------------------------------

/** Asks before the Home Screen widget's New game replaces what's on the table. `unfinished`: that game would be lost. */
export function NewGameDialog({ unfinished, onStart, onClose }: { unfinished: boolean; onStart: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      title="Start a new game?"
      message={
        unfinished
          ? 'The current game isn’t finished, so it won’t be saved. The deck from your widget takes your seat in the new one.'
          : 'The deck from your widget takes your seat.'
      }
      confirmLabel="New game"
      destructive={unfinished}
      onConfirm={onStart}
      onClose={onClose}
    />
  );
}

/** Choose the winner, a draw, or abandon, then confirm. */
export function EndGameDialog({
  game,
  names = [],
  suggestedWinner,
  onEnd,
  onClose,
}: {
  game: TrackerGame;
  names?: readonly string[];
  suggestedWinner?: number;
  onEnd: (ending: GameEnding) => void;
  onClose: () => void;
}) {
  const [ending, setEnding] = useState<GameEnding | undefined>(
    suggestedWinner === undefined ? undefined : { kind: 'win', seat: suggestedWinner },
  );
  const isWinner = (seat: number) => ending?.kind === 'win' && ending.seat === seat;
  return (
    <Dialog title="End game" onClose={onClose}>
      <DialogText muted>Choose the winner. Everyone else lost.</DialogText>
      {turnOrder(game.seatCount).map((seat) => (
        <View key={seat} style={styles.seatRow}>
          <SeatDot game={game} seat={seat} />
          <DialogButton
            label={`${names[seat] ?? `Seat ${seat + 1}`} · ${game.life[seat]} life`}
            icon={isWinner(seat) ? Trophy : undefined}
            accessibilityLabel={`Seat ${seat + 1} won`}
            selected={isWinner(seat)}
            onPress={() => setEnding({ kind: 'win', seat })}
          />
        </View>
      ))}
      <DialogActions>
        <DialogButton label="Draw" selected={ending?.kind === 'draw'} onPress={() => setEnding({ kind: 'draw' })} />
        <DialogButton label="Abandon" selected={ending?.kind === 'abandon'} onPress={() => setEnding({ kind: 'abandon' })} />
      </DialogActions>
      <DialogText muted>Draws and abandoned games don&apos;t count toward win rate.</DialogText>
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label="End game" kind="warning" disabled={!ending} onPress={() => ending && onEnd(ending)} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  dot: { width: 14, height: 14, borderRadius: 7 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  seatRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepperLabel: { flex: 2, textAlign: 'center', fontSize: 16, fontWeight: '600' },
  snapshot: { gap: spacing.xs },
  result: { fontSize: 28, fontWeight: '700', textAlign: 'center', minHeight: 36 },
});
