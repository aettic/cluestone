import {
  type SeatCount,
  type TrackerGame,
  advanceTurn,
  changeCommanderDamage,
  changeLife,
  endGame,
  endingOffer,
  isSeatOut,
  newGame,
  pauseGame,
  resumeGame,
  rewindTo,
  setActiveSeat,
  setPartner,
  setSyncCommanderDamage,
  turnOrder,
} from '@cluestone/domain';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { CommanderDamageEditor, CommanderDamageRow, type DamageSource, SeatLabel } from '@/components/commander-damage';
import { DialogActions, DialogButton } from '@/components/dialog';
import { type GameMenuAction, GameMenu } from '@/components/game-menu';
import { LifeTapZones } from '@/components/life-tap-zones';
import { Body, Card } from '@/components/screen';
import { EndGameDialog, PlayersDialog, RandomDialog, ResetDialog, RewindDialog, SettingsDialog } from '@/components/tracker-dialogs';
import { centerButtonSize, seatMetrics } from '@/components/seat-metrics';
import { useToolbarInset } from '@/components/toolbar-inset';
import { useSavedGame } from '@/data/use-saved-game';
import { useTrackerSettings } from '@/components/tracker-settings';
import { useTrackerStatus } from '@/components/tracker-status';
import { type Point, TurnButton } from '@/components/turn-button';
import { radius, seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

function describeEnding(game: TrackerGame): string {
  switch (game.status) {
    case 'completed':
      return `Game over · Seat ${game.winnerSeat! + 1} won`;
    case 'drawn':
      return 'Game over · Draw';
    case 'abandoned':
      return 'Game abandoned';
    case 'paused':
      return 'Game paused';
    default:
      return '';
  }
}

/**
 * The life tracker, filling the window below the toolbar, which shows the
 * round, turn and active player. The center button passes the turn on a tap
 * and opens the game menu when held. The game is saved on the device as it
 * changes, so it survives the app closing.
 */
export default function TrackerScreen() {
  const [settings] = useTrackerSettings();
  const saved = useSavedGame(() =>
    newGame({ seatCount: 4, startingLife: settings.startingLife, syncCommanderDamage: settings.syncCommanderDamage }),
  );
  const colors = usePalette();
  if (!saved.game) {
    return (
      <View style={[styles.screen, styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator />
      </View>
    );
  }
  return <Tracker game={saved.game} setGame={saved.setGame} startOver={saved.startOver} />;
}

function Tracker({
  game,
  setGame,
  startOver,
}: {
  game: TrackerGame;
  setGame: (update: (game: TrackerGame) => TrackerGame) => void;
  startOver: (game: TrackerGame) => void;
}) {
  const [settings, setSettings] = useTrackerSettings();
  const [menuAt, setMenuAt] = useState<Point>();
  const [dialog, setDialog] = useState<GameMenuAction>();
  /** The commander damage each seat is editing, if any. */
  const [editing, setEditing] = useState<Partial<Record<number, DamageSource>>>({});
  const edit = (seat: number, damage: DamageSource | undefined) => setEditing((current) => ({ ...current, [seat]: damage }));
  const colors = usePalette();
  const [, setStatus] = useTrackerStatus();
  const inset = useToolbarInset();
  const focused = useIsFocused();
  // Everything on the board scales with its size, so small screens fit.
  const [boardSize, setBoardSize] = useState({ width: 0, height: 0 });

  const playing = game.status === 'in_progress';
  const paused = game.status === 'paused';
  const order = turnOrder(game.seatCount);
  const far = Math.floor(game.seatCount / 2);
  const rows = [order.slice(0, far), order.slice(far).reverse()];
  const columns = Math.max(...rows.map((row) => row.length));
  const metrics = seatMetrics(
    (boardSize.width - spacing.sm * (columns - 1)) / columns,
    (boardSize.height - spacing.sm * (rows.length - 1)) / rows.length,
  );
  const centerSize = centerButtonSize(boardSize.width, boardSize.height);
  const offer = endingOffer(game);
  const close = () => setDialog(undefined);
  const startNewGame = (seatCount: SeatCount = game.seatCount) => {
    // The same table keeps its Partner toggles; a different number of players starts fresh.
    const partner = seatCount === game.seatCount ? game.partner : undefined;
    startOver(newGame({ seatCount, startingLife: settings.startingLife, syncCommanderDamage: settings.syncCommanderDamage, partner }));
    close();
  };

  const choose = (action: GameMenuAction) => {
    setMenuAt(undefined);
    if (action === 'extra') setGame((current) => advanceTurn(current, { extra: true }));
    else if (action === 'pause') setGame((current) => (current.status === 'paused' ? resumeGame(current) : pauseGame(current)));
    else setDialog(action);
  };

  const status = playing ? `Round ${game.round}, Turn ${game.turn} · Seat ${game.activeSeat + 1}` : describeEnding(game);
  useEffect(() => setStatus(status), [status, setStatus]);

  // Seats run edge to edge (no safe-area padding), so the tracker uses the whole screen.
  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: inset }]}>
      {/*
        Full screen while the tracker is open, like a game: the status bar is hidden.
        On iPhone Duo the status bar sits in a vertical bar beside the app, which
        `hidden` alone doesn't affect; turning the vertical bar off moves it back to
        the top, where `hidden` applies.
      */}
      {focused && <StatusBar hidden verticalBarBehaviorIOS="disabled" />}
      {(offer || !playing) && (
        <Card>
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
          {paused && (
            <>
              <Body muted>The game is paused. Life and turns are locked until you resume.</Body>
              <DialogActions>
                <DialogButton label="Resume" kind="primary" onPress={() => setGame(resumeGame)} />
              </DialogActions>
            </>
          )}
          {!playing && !paused && (
            <DialogActions>
              <DialogButton label="New game" kind="primary" onPress={() => startNewGame()} />
            </DialogActions>
          )}
        </Card>
      )}
      <View
        style={[styles.board, paused && styles.locked]}
        onLayout={(event) => setBoardSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
        {rows.map((row, index) => (
          <View key={index} style={styles.row}>
            {row.map((seat) => {
              const damage = editing[seat];
              // A partner's damage can't be edited once that seat's Partner toggle is off.
              const open = damage && (damage.slot === 0 || game.partner[damage.source]) ? damage : undefined;
              return (
                <View
                  key={seat}
                  testID={`seat-${seat + 1}`}
                  style={[
                    styles.seat,
                    { backgroundColor: seatColorValues[game.colors[seat]!] },
                    isSeatOut(game, seat) && styles.out,
                    playing && game.activeSeat === seat && { borderColor: colors.accent },
                  ]}>
                  {open ? (
                    <CommanderDamageEditor
                      game={game}
                      seat={seat}
                      damage={open}
                      metrics={metrics}
                      // The sync setting lives in Settings (tab or menu); apply it as damage changes.
                      onChange={(delta) =>
                        setGame((current) =>
                          changeCommanderDamage(
                            setSyncCommanderDamage(current, settings.syncCommanderDamage),
                            seat,
                            open.source,
                            open.slot,
                            delta,
                          ),
                        )
                      }
                      onSelect={(next) => edit(seat, next)}
                      onClose={() => edit(seat, undefined)}
                    />
                  ) : (
                    <>
                      <LifeTapZones
                        label={`Seat ${seat + 1}`}
                        iconSize={metrics.iconSize}
                        onChange={(delta) => setGame((current) => changeLife(current, seat, delta))}
                      />
                      {/* Life is centered in the seat; the name sits a quarter down, the damage a quarter up. */}
                      <Text style={[styles.life, { fontSize: metrics.lifeSize }]} accessibilityLabel={`Seat ${seat + 1} life`}>
                        {game.life[seat]}
                      </Text>
                      <SeatLabel text={`Seat ${seat + 1}`} metrics={metrics} />
                      <CommanderDamageRow game={game} seat={seat} metrics={metrics} onOpen={(source) => edit(seat, source)} />
                    </>
                  )}
                </View>
              );
            })}
          </View>
        ))}
        <View style={styles.center}>
          <TurnButton
            size={centerSize}
            disabled={!playing}
            onAdvance={() => setGame((current) => advanceTurn(current))}
            onOpenMenu={setMenuAt}
          />
        </View>
      </View>

      {menuAt && (
        <GameMenu
          center={menuAt}
          centerSize={centerSize}
          disabled={{ extra: !playing, rewind: !playing || game.turn <= 1, end: !playing && !paused, pause: !playing && !paused }}
          paused={paused}
          onChoose={choose}
          onClose={() => setMenuAt(undefined)}
        />
      )}
      {dialog === 'random' && <RandomDialog game={game} onClose={close} />}
      {dialog === 'settings' && <SettingsDialog settings={settings} onChange={setSettings} onClose={close} />}
      {dialog === 'players' && (
        <PlayersDialog
          game={game}
          onSetActive={(seat) => setGame((current) => setActiveSeat(current, seat))}
          onSetPartner={(seat, partner) => setGame((current) => setPartner(current, seat, partner))}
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.sm, paddingTop: 0, gap: spacing.sm },
  board: { flex: 1, position: 'relative', gap: spacing.sm },
  row: { flex: 1, flexDirection: 'row', gap: spacing.sm },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', pointerEvents: 'box-none' },
  seat: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
    borderRadius: radius.lg,
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'transparent',
  },
  out: { opacity: 0.35 },
  loading: { alignItems: 'center', justifyContent: 'center' },
  // The board stays visible while paused, but taps do nothing.
  locked: { opacity: 0.6 },
  // Taps pass through the text to the tap zones underneath.
  life: { color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'], pointerEvents: 'none' },
});
