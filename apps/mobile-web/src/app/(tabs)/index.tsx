import {
  type SeatCount,
  type TrackerGame,
  advanceTurn,
  changeLife,
  endGame,
  endingOffer,
  isSeatOut,
  newGame,
  rewindTo,
  setActiveSeat,
  setSyncCommanderDamage,
  turnOrder,
} from '@cluestone/domain';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { type GameMenuAction, GameMenu } from '@/components/game-menu';
import { LifeTapZones } from '@/components/life-tap-zones';
import { Body, Card, Screen } from '@/components/screen';
import {
  EndGameDialog,
  PlayersDialog,
  RandomDialog,
  ResetDialog,
  RewindDialog,
  SettingsDialog,
  type TrackerSettings,
} from '@/components/tracker-dialogs';
import { TurnButton } from '@/components/turn-button';
import { radius, seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const centerSize = 88;

function describeEnding(game: TrackerGame): string {
  switch (game.status) {
    case 'completed':
      return `Game over · Seat ${game.winnerSeat! + 1} won`;
    case 'drawn':
      return 'Game over · Draw';
    case 'abandoned':
      return 'Game abandoned';
    default:
      return '';
  }
}

/**
 * A preview of the tracker running in the app. The center button passes the
 * turn on a tap and opens the game menu when held. The full tracker (layouts
 * for 2 to 6 seats, commander damage …) is Milestone 2.
 */
export default function TrackerScreen() {
  const [settings, setSettings] = useState<TrackerSettings>({ startingLife: 40, syncCommanderDamage: true });
  const [game, setGame] = useState<TrackerGame>(() => newGame({ seatCount: 4 }));
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<GameMenuAction>();
  const colors = usePalette();

  const playing = game.status === 'in_progress';
  const order = turnOrder(game.seatCount);
  const far = Math.floor(game.seatCount / 2);
  const rows = [order.slice(0, far), order.slice(far).reverse()];
  const offer = endingOffer(game);
  const close = () => setDialog(undefined);
  const startNewGame = (seatCount: SeatCount = game.seatCount) => {
    setGame(newGame({ seatCount, startingLife: settings.startingLife, syncCommanderDamage: settings.syncCommanderDamage }));
    close();
  };

  const choose = (action: GameMenuAction) => {
    setMenuOpen(false);
    if (action === 'extra') setGame((current) => advanceTurn(current, { extra: true }));
    else setDialog(action);
  };

  return (
    <Screen title="Tracker">
      <Card>
        <Body>
          {playing ? `Turn ${game.turn} · Round ${game.round} · Seat ${game.activeSeat + 1} is playing` : describeEnding(game)}
        </Body>
        {playing && offer && (
          <>
            <Body muted>
              {offer.winnerSeat === undefined ? 'No players are left in.' : `Only Seat ${offer.winnerSeat + 1} is left in.`} End the game?
            </Body>
            <DialogActions>
              <DialogButton label="End game" onPress={() => setDialog('end')} />
            </DialogActions>
          </>
        )}
        {!playing && (
          <DialogActions>
            <DialogButton label="New game" kind="primary" onPress={() => startNewGame()} />
          </DialogActions>
        )}
        <Body muted>Tap the center button to pass the turn. Hold it for game options.</Body>
      </Card>
      <View style={styles.board}>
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
                  playing && game.activeSeat === seat && { borderColor: colors.accent },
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
        <View style={styles.center}>
          <TurnButton
            size={centerSize}
            disabled={!playing}
            onAdvance={() => setGame((current) => advanceTurn(current))}
            onOpenMenu={() => setMenuOpen(true)}
          />
        </View>
      </View>

      {menuOpen && (
        <GameMenu
          centerSize={centerSize}
          disabled={{ extra: !playing, rewind: !playing || game.turn <= 1, end: !playing }}
          onChoose={choose}
          onClose={() => setMenuOpen(false)}
        />
      )}
      {dialog === 'random' && <RandomDialog game={game} onClose={close} />}
      {dialog === 'settings' && (
        <SettingsDialog
          settings={settings}
          onChange={(next) => {
            setSettings(next);
            setGame((current) => setSyncCommanderDamage(current, next.syncCommanderDamage));
          }}
          onClose={close}
        />
      )}
      {dialog === 'players' && (
        <PlayersDialog
          game={game}
          onSetActive={(seat) => setGame((current) => setActiveSeat(current, seat))}
          onNewGame={startNewGame}
          onClose={close}
        />
      )}
      {dialog === 'rewind' && (
        <RewindDialog
          game={game}
          onRestore={(turn) => {
            setGame((current) => rewindTo(current, turn));
            close();
          }}
          onClose={close}
        />
      )}
      {dialog === 'reset' && <ResetDialog startingLife={settings.startingLife} onReset={() => startNewGame()} onClose={close} />}
      {dialog === 'end' && (
        <EndGameDialog
          game={game}
          suggestedWinner={offer?.winnerSeat}
          onEnd={(ending) => {
            setGame((current) => endGame(current, ending));
            close();
          }}
          onClose={close}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  board: { position: 'relative', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', pointerEvents: 'box-none' },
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
});
