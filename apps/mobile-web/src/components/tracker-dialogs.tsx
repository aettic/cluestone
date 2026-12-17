import {
  type GameEnding,
  type SeatCount,
  type TrackerGame,
  isSeatOut,
  randomIndex,
  rollDie,
  seatCounts,
  snapshotAt,
  turnOrder,
} from '@cluestone/domain';
import { Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export interface TrackerSettings {
  startingLife: number;
  syncCommanderDamage: boolean;
}

export const startingLifeChoices = [20, 40, 60] as const;

/** Whether any seat has taken damage from this seat's second commander. */
function hasPartnerDamage(game: TrackerGame, seat: number): boolean {
  return game.commanderDamage.some((row) => (row[seat]?.[1] ?? 0) > 0);
}

function SeatDot({ game, seat }: { game: TrackerGame; seat: number }) {
  return <View style={[styles.dot, { backgroundColor: seatColorValues[game.colors[seat]!] }]} />;
}

// ---------------------------------------------------------------------------

/** Dice, a coin and a random player. */
export function RandomDialog({ game, onClose }: { game: TrackerGame; onClose: () => void }) {
  const [result, setResult] = useState<string>();
  const order = turnOrder(game.seatCount).filter((seat) => !isSeatOut(game, seat));
  const players = order.length > 0 ? order : turnOrder(game.seatCount);
  return (
    <Dialog title="Random" onClose={onClose}>
      <DialogActions>
        <DialogButton label="d6" accessibilityLabel="Roll a six-sided die" onPress={() => setResult(`d6: ${rollDie(6)}`)} />
        <DialogButton label="d20" accessibilityLabel="Roll a twenty-sided die" onPress={() => setResult(`d20: ${rollDie(20)}`)} />
        <DialogButton label="Coin" accessibilityLabel="Flip a coin" onPress={() => setResult(rollDie(2) === 1 ? 'Heads' : 'Tails')} />
      </DialogActions>
      {/* Buttons are sized for a row; on their own in the column they collapse. */}
      <DialogActions>
        <DialogButton label="Random player" onPress={() => setResult(`Seat ${players[randomIndex(players.length)]! + 1}`)} />
      </DialogActions>
      <Result text={result} />
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

function Result({ text }: { text?: string }) {
  const colors = usePalette();
  return (
    <Text accessibilityLiveRegion="polite" aria-live="polite" testID="random-result" style={[styles.result, { color: colors.text }]}>
      {text ?? ' '}
    </Text>
  );
}

// ---------------------------------------------------------------------------

/** Starting life (used by the next new game or reset) and commander damage sync. */
export function SettingsDialog({
  settings,
  onChange,
  onClose,
}: {
  settings: TrackerSettings;
  onChange: (settings: TrackerSettings) => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Settings" onClose={onClose}>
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
      <DialogText>Commander damage also changes life</DialogText>
      <DialogActions>
        <DialogButton label="On" selected={settings.syncCommanderDamage} onPress={() => onChange({ ...settings, syncCommanderDamage: true })} />
        <DialogButton label="Off" selected={!settings.syncCommanderDamage} onPress={() => onChange({ ...settings, syncCommanderDamage: false })} />
      </DialogActions>
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

/** Number of players (starts a new game) and who is playing now (keeps the turn count). */
export function PlayersDialog({
  game,
  names = [],
  onPickSeat,
  onSetActive,
  onSetPartner,
  onNewGame,
  onClose,
}: {
  game: TrackerGame;
  /** Each seat's player and deck, such as "Sam · Elves"; "Seat 2" when nobody is chosen. */
  names?: readonly string[];
  /** Opens the choice of player and deck for a seat. */
  onPickSeat?: (seat: number) => void;
  onSetActive: (seat: number) => void;
  onSetPartner: (seat: number, partner: boolean) => void;
  onNewGame: (seatCount: SeatCount) => void;
  onClose: () => void;
}) {
  const [pendingCount, setPendingCount] = useState<SeatCount>();
  const playing = game.status === 'in_progress';
  return (
    <Dialog title="Players" onClose={onClose}>
      {onPickSeat && (
        <>
          <DialogText>Who’s playing</DialogText>
          <DialogText muted>Choose each seat’s player and deck, so the game counts toward their records.</DialogText>
          {turnOrder(game.seatCount).map((seat) => (
            <View key={seat} style={styles.seatRow}>
              <SeatDot game={game} seat={seat} />
              <DialogButton
                label={names[seat] ?? `Seat ${seat + 1}`}
                accessibilityLabel={`Choose the player and deck for seat ${seat + 1}`}
                onPress={() => onPickSeat(seat)}
              />
            </View>
          ))}
        </>
      )}
      <DialogText>Number of players</DialogText>
      <DialogActions>
        {seatCounts.map((count) => (
          <DialogButton
            key={count}
            label={String(count)}
            accessibilityLabel={`${count} players`}
            selected={(pendingCount ?? game.seatCount) === count}
            onPress={() => setPendingCount(count === game.seatCount ? undefined : count)}
          />
        ))}
      </DialogActions>
      {pendingCount !== undefined && (
        <>
          <DialogText muted>Changing the number of players starts a new game.</DialogText>
          <DialogActions>
            <DialogButton label={`New ${pendingCount}-player game`} kind="warning" onPress={() => onNewGame(pendingCount)} />
          </DialogActions>
        </>
      )}
      {playing && (
        <>
          <DialogText>Make active player</DialogText>
          <DialogText muted>Changes who is playing without changing the turn count.</DialogText>
          {turnOrder(game.seatCount).map((seat) => (
            <View key={seat} style={styles.seatRow}>
              <SeatDot game={game} seat={seat} />
              <DialogButton
                label={game.activeSeat === seat ? `${names[seat] ?? `Seat ${seat + 1}`} is playing` : (names[seat] ?? `Seat ${seat + 1}`)}
                accessibilityLabel={`Make seat ${seat + 1} the active player`}
                selected={game.activeSeat === seat}
                onPress={() => onSetActive(seat)}
              />
            </View>
          ))}
          <DialogText>Partner commanders</DialogText>
          <DialogText muted>
            {"Turn on for a seat with two commanders, so each one's damage is counted separately. It can't be turned off while the second commander has dealt damage."}
          </DialogText>
          {turnOrder(game.seatCount).map((seat) => {
            const locked = game.partner[seat] === true && hasPartnerDamage(game, seat);
            return (
              <View key={seat} style={styles.seatRow}>
                <SeatDot game={game} seat={seat} />
                <DialogText>Seat {seat + 1}</DialogText>
                <DialogButton
                  label="Off"
                  accessibilityLabel={`Seat ${seat + 1} partner off`}
                  selected={!game.partner[seat]}
                  disabled={locked}
                  onPress={() => onSetPartner(seat, false)}
                />
                <DialogButton
                  label="On"
                  accessibilityLabel={`Seat ${seat + 1} partner on`}
                  selected={game.partner[seat] === true}
                  onPress={() => onSetPartner(seat, true)}
                />
              </View>
            );
          })}
        </>
      )}
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

/**
 * Previous Turn (an undo, one tap) and Rewind: step back through earlier turns,
 * review each one, and restore it if it is the right one.
 */
export function RewindDialog({
  game,
  onRestore,
  onClose,
}: {
  game: TrackerGame;
  onRestore: (turn: number) => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [turn, setTurn] = useState(game.turn - 1);
  const snapshot = snapshotAt(game, turn);
  return (
    <Dialog title="Rewind" onClose={onClose}>
      <DialogActions>
        <DialogButton label="Previous turn" kind="primary" onPress={() => onRestore(game.turn - 1)} />
      </DialogActions>
      <DialogText muted>Or review an earlier turn before restoring it. Turns after it are discarded.</DialogText>
      <View style={styles.stepper}>
        <DialogButton label="‹" accessibilityLabel="Earlier turn" disabled={turn <= 1} onPress={() => setTurn(turn - 1)} />
        <Text style={[styles.stepperLabel, { color: colors.text }]} testID="rewind-turn">
          Turn {turn}
          {snapshot ? ` · Round ${snapshot.round}` : ''}
        </Text>
        <DialogButton label="›" accessibilityLabel="Later turn" disabled={turn >= game.turn - 1} onPress={() => setTurn(turn + 1)} />
      </View>
      {snapshot && (
        <View style={styles.snapshot}>
          {turnOrder(game.seatCount).map((seat) => (
            <View key={seat} style={styles.seatRow}>
              <SeatDot game={game} seat={seat} />
              <DialogText>
                Seat {seat + 1}: {snapshot.life[seat]} life{snapshot.activeSeat === seat ? ' · playing' : ''}
              </DialogText>
            </View>
          ))}
        </View>
      )}
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label={`Restore turn ${turn}`} kind="warning" onPress={() => onRestore(turn)} />
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

export function ResetDialog({ startingLife, onReset, onClose }: { startingLife: number; onReset: () => void; onClose: () => void }) {
  return (
    <Dialog title="Reset game?" onClose={onClose}>
      <DialogText>
        Everyone returns to {startingLife} life. Commander damage and turn history are cleared, and a starting player is chosen at random.
      </DialogText>
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label="Reset game" kind="warning" onPress={onReset} />
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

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
  seatRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepperLabel: { flex: 2, textAlign: 'center', fontSize: 16, fontWeight: '600' },
  snapshot: { gap: spacing.xs },
  result: { fontSize: 28, fontWeight: '700', textAlign: 'center', minHeight: 36 },
});
