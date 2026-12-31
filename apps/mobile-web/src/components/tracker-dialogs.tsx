import {
  type GameEnding,
  type SeatCount,
  type TrackerGame,
  seatCounts,
  turnOrder,
} from '@cluestone/domain';
import { Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Platform, StyleSheet, Switch, View } from 'react-native';

import { ConfirmDialog, Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export interface TrackerSettings {
  startingLife: number;
  syncCommanderDamage: boolean;
  /** The default for new games; a game can turn it off in the tracker's Settings. */
  turnTracking: boolean;
  /** Shows how long the current turn has lasted, beside the center button. */
  showTurnTimer: boolean;
  /** Players in the next game; the table's current number until one is applied. */
  seatCount?: SeatCount;
}

export const startingLifeChoices = [20, 40, 60] as const;

function SeatDot({ game, seat }: { game: TrackerGame; seat: number }) {
  return <View style={[styles.dot, { backgroundColor: seatColorValues[game.colors[seat]!] }]} />;
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

/**
 * Number of players, starting life and commander damage sync. Nothing changes until the
 * checkmark, which then asks whether to start a new game with the changes or carry on with
 * the current one and use them from the next game.
 */
export function SettingsDialog({
  settings,
  seatCount,
  unfinished,
  onApply,
  onClose,
}: {
  settings: TrackerSettings;
  /** Players at the table now, shown until a different number has been applied. */
  seatCount: SeatCount;
  /** Whether there is a game to resume. */
  unfinished: boolean;
  onApply: (settings: TrackerSettings, startNewGame: boolean) => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [initial] = useState(() => ({ ...settings, seatCount: settings.seatCount ?? seatCount }));
  const [draft, setDraft] = useState(initial);
  const [asking, setAsking] = useState(false);
  const changed =
    draft.seatCount !== initial.seatCount ||
    draft.startingLife !== initial.startingLife ||
    draft.syncCommanderDamage !== initial.syncCommanderDamage ||
    draft.turnTracking !== initial.turnTracking;
  const question = 'Apply these settings?';
  const explanation = unfinished
    ? 'The current game keeps its settings if you resume it; the new ones are used from the next game.'
    : 'They are used from the next game.';
  const keepLabel = unfinished ? 'Apply and resume game' : 'Apply';
  const newLabel = 'Apply and start new game';
  const done = () => {
    if (!changed) onClose();
    else if (Platform.OS === 'ios') {
      Alert.alert(question, explanation, [
        { text: keepLabel, onPress: () => onApply(draft, false) },
        { text: newLabel, onPress: () => onApply(draft, true) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    } else setAsking(true);
  };
  if (asking) {
    return (
      <Dialog title={question} onClose={() => setAsking(false)}>
        <DialogText muted>{explanation}</DialogText>
        <DialogActions>
          <DialogButton label="Cancel" onPress={() => setAsking(false)} />
          <DialogButton label={keepLabel} onPress={() => onApply(draft, false)} />
          <DialogButton label={newLabel} kind="primary" onPress={() => onApply(draft, true)} />
        </DialogActions>
      </Dialog>
    );
  }
  return (
    <Dialog title="Settings" onClose={onClose}>
      <DialogText>Number of players</DialogText>
      <DialogActions>
        {seatCounts.map((count) => (
          <DialogButton
            key={count}
            label={String(count)}
            accessibilityLabel={`${count} players`}
            selected={draft.seatCount === count}
            onPress={() => setDraft({ ...draft, seatCount: count })}
          />
        ))}
      </DialogActions>
      <DialogText>Starting life</DialogText>
      <DialogActions>
        {startingLifeChoices.map((life) => (
          <DialogButton
            key={life}
            label={String(life)}
            accessibilityLabel={`Start at ${life} life`}
            selected={draft.startingLife === life}
            onPress={() => setDraft({ ...draft, startingLife: life })}
          />
        ))}
      </DialogActions>
      <View style={styles.switchRow}>
        <DialogText>Sync commander damage with life</DialogText>
        <Switch
          accessibilityLabel="Sync commander damage with life"
          value={draft.syncCommanderDamage}
          onValueChange={(syncCommanderDamage) => setDraft({ ...draft, syncCommanderDamage })}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
          {...{ activeThumbColor: '#fff' }}
        />
      </View>
      <View style={styles.switchRow}>
        <DialogText>Track turns</DialogText>
        <Switch
          accessibilityLabel="Track turns"
          value={draft.turnTracking}
          onValueChange={(turnTracking) => setDraft({ ...draft, turnTracking })}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
          {...{ activeThumbColor: '#fff' }}
        />
      </View>
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={done} />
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
