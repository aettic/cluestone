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
import { type GameSeatDetail, getCards, listGameSeats, setGameSeat, setSeatJournal } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { Maximize } from 'lucide-react-native';
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { StatusBar, useVerticalBarEdgeIOS } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CommanderDamageDealt,
  CommanderDamageEditor,
  CommanderDamageReceived,
  CommanderDamageRow,
  type DamageSource,
  InnerGlow,
  SeatLabel,
} from '@/components/commander-damage';
import { SeatSwipe } from '@/components/seat-swipe';
import { FlameEdge } from '@/components/flame-edge';
import { useLifeFont } from '@/components/life-font';
import { SeatShade } from '@/components/seat-shade';
import { SlideAway } from '@/components/slide-away';
import { DialogActions, DialogButton } from '@/components/dialog';
import { GameRecordDialog } from '@/components/games/game-record-dialog';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { type GameMenuAction, GameMenu } from '@/components/game-menu';
import { LifeTapZones } from '@/components/life-tap-zones';
import { Body, Card } from '@/components/screen';
import { EndGameDialog, PlayersDialog, RandomDialog, ResetDialog, RewindDialog, SettingsDialog } from '@/components/tracker-dialogs';
import { centerButtonSize, seatMetrics } from '@/components/seat-metrics';
import { useToolbarInset } from '@/components/toolbar-inset';
import { isNativeChrome, screenCornerRadius, useSmallScreen } from '@/components/use-small-screen';
import { seatTitle } from '@/data/games';
import { useSavedGame } from '@/data/use-saved-game';
import { useTrackerSettings } from '@/components/tracker-settings';
import { useTrackerFullScreen, useTrackerStatus } from '@/components/tracker-status';
import { useToolbarActions } from '@/components/toolbar-actions';
import { type Point, TurnButton } from '@/components/turn-button';
import { radius, seatColorValues, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

function describeEnding(game: TrackerGame, names: readonly string[]): string {
  switch (game.status) {
    case 'completed':
      return `Game over · ${names[game.winnerSeat!] ?? `Seat ${game.winnerSeat! + 1}`} won`;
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
  // On iPhone Duo the side bar's inset reaches this screen only through a provider inside it
  // (the app's own sits above the native bars), so the seats can keep clear of the bar.
  return isNativeChrome ? (
    <SafeAreaProvider>
      <TrackerLoader />
    </SafeAreaProvider>
  ) : (
    <TrackerLoader />
  );
}

function TrackerLoader() {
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
  return (
    <Tracker
      id={saved.id!}
      game={saved.game}
      setGame={saved.setGame}
      startOver={saved.startOver}
      withGame={saved.withGame}
    />
  );
}

/** A dialog over the tracker that isn't one of the game menu's: the end-of-game record, or choosing a seat's player. */
type Panel =
  | { kind: 'record' }
  | { kind: 'seat'; seat: number; back?: 'record' | 'players'; /** Open inside the seat, from this local edge (a swipe on it). */ inline?: 'top' | 'bottom' };

function Tracker({
  id,
  game,
  setGame,
  startOver,
  withGame,
}: {
  id: string;
  game: TrackerGame;
  setGame: (update: (game: TrackerGame) => TrackerGame) => void;
  startOver: (game: TrackerGame, options?: { keepSeats?: boolean }) => void;
  withGame: (task: (id: string) => Promise<void>) => Promise<void>;
}) {
  const db = useDatabase();
  const [panel, setPanel] = useState<Panel>();
  // Each seat's player and deck, from the game's record.
  const [seats, setSeats] = useState<GameSeatDetail[]>([]);
  const [seatArt, setSeatArt] = useState<ReadonlyMap<number, string>>(new Map());
  const reloadSeats = useCallback(() => {
    withGame(async (gameId) => {
      const loaded = await listGameSeats(db, gameId);
      // Each seat's background: the art of its deck (chosen artwork or commander).
      const cards = await getCards(
        db,
        loaded.flatMap((entry) => (entry.cover_printing_id ? [entry.cover_printing_id] : [])),
      );
      if (gameId !== id) return;
      setSeats(loaded);
      setSeatArt(new Map(loaded.flatMap((entry) => {
        const art = entry.cover_printing_id ? cards.get(entry.cover_printing_id)?.artCrop : undefined;
        return art ? [[entry.seat, art] as const] : [];
      })));
    }).catch((error: unknown) => console.warn('Could not load the players', error));
  }, [db, id, withGame]);
  // Again when the tracker comes back into view, as a deck may have been renamed.
  useFocusEffect(reloadSeats);
  const names = Array.from({ length: game.seatCount }, (_, seat) => seatTitle(seats.find((entry) => entry.seat === seat), seat));
  const changeSeats = (task: (gameId: string) => Promise<void>) =>
    withGame(task)
      .catch((error: unknown) => console.warn('Could not save the players', error))
      .then(reloadSeats);
  const [settings, setSettings] = useTrackerSettings();
  const [menuAt, setMenuAt] = useState<Point>();
  const [dialog, setDialog] = useState<GameMenuAction>();
  /** The commander damage each seat is editing, if any. */
  const [editing, setEditing] = useState<Partial<Record<number, DamageSource>>>({});
  // iPhone and iPad: swiping a seat sideways opens the commander damage view for it (the other
  // seats show the damage each dealt to it), and up or down opens the drawer for who sits there.
  const swipes = Platform.OS === 'ios';
  const lifeFont = useLifeFont();
  // The seat whose damage view is open; its face slides off the way it was swiped, and back.
  const [damageFor, setDamageFor] = useState<number>();
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const edit = (seat: number, damage: DamageSource | undefined) => setEditing((current) => ({ ...current, [seat]: damage }));
  const colors = usePalette();
  const [, setStatus] = useTrackerStatus();
  const inset = useToolbarInset();
  // Only an iPhone's display has corners rounder than a seat's (an iPad's are about as round).
  const smallScreen = useSmallScreen();
  const screenCorners = Platform.OS === 'ios' && smallScreen;
  // iPhone Duo: the buttons sit in the system's side bar, and the round and turn go in a line
  // along the top. A Full screen button in the bar hides the bar and the clock; the center
  // button's menu has the way back.
  const duo = isNativeChrome;
  const [fullScreenSetting, setFullScreen] = useTrackerFullScreen();
  const fullScreen = duo && fullScreenSetting;
  useToolbarActions(
    duo && !fullScreen ? [{ key: 'full-screen', label: 'Full screen', Icon: Maximize, sfSymbol: 'arrow.up.left.and.arrow.down.right', onPress: () => setFullScreen(true) }] : [],
    `${duo} ${fullScreen}`,
  );
  // The side bar is a safe area on its side (seen through the tabs' own safe-area provider):
  // the seats stop short of it, and the seats on that side aren't in the display's corners.
  // With horizontal bars the native bar is above the tracker, so nothing changes at the sides.
  const stripEdge = useVerticalBarEdgeIOS();
  const strip = !duo || fullScreen || stripEdge === null ? undefined : stripEdge === 'leading' ? 'left' : 'right';
  const safe = useSafeAreaInsets();
  const focused = useIsFocused();
  // Everything on the board scales with its size, so small screens fit.
  const [boardSize, setBoardSize] = useState({ width: 0, height: 0 });

  const playing = game.status === 'in_progress';
  const paused = game.status === 'paused';
  // The damage view only lasts while the game is being played.
  const damageSeat = swipes && playing && damageFor !== undefined && damageFor < game.seatCount ? damageFor : undefined;
  const order = turnOrder(game.seatCount);
  const far = Math.floor(game.seatCount / 2);
  const rows = [order.slice(0, far), order.slice(far).reverse()];
  const columns = Math.max(...rows.map((row) => row.length));
  const seatWidth = (boardSize.width - spacing.sm * (columns - 1)) / columns;
  const seatHeight = (boardSize.height - spacing.sm * (rows.length - 1)) / rows.length;
  const baseMetrics = seatMetrics(seatWidth, seatHeight);
  // On iPhone and iPad the life total is as big as the seat allows (the damage buttons that shared the seat are gone).
  const metrics = swipes
    ? { ...baseMetrics, lifeSize: Math.max(baseMetrics.lifeSize, Math.round(Math.min(seatHeight * 0.58, seatWidth * 0.6))) }
    : baseMetrics;
  const centerSize = centerButtonSize(boardSize.width, boardSize.height);
  const offer = endingOffer(game);
  const close = () => setDialog(undefined);
  const startNewGame = (seatCount: SeatCount = game.seatCount) => {
    // The same table keeps its Partner toggles; a different number of players starts fresh.
    const partner = seatCount === game.seatCount ? game.partner : undefined;
    // The same table also keeps its players and decks, for the next game with the same group.
    setSeats(seatCount === game.seatCount ? seats : []);
    if (seatCount !== game.seatCount) setSeatArt(new Map());
    startOver(newGame({ seatCount, startingLife: settings.startingLife, syncCommanderDamage: settings.syncCommanderDamage, partner }), {
      keepSeats: seatCount === game.seatCount,
    });
    close();
    setPanel(undefined);
    setDamageFor(undefined);
  };
  // Home's Add menu asks for a fresh game (/tracker?new=…), once. A game still being played asks
  // before it is replaced; one that has ended just starts the next.
  const { new: freshRequest } = useLocalSearchParams<{ new?: string }>();
  const router = useRouter();
  useEffect(() => {
    if (!freshRequest) return;
    router.setParams({ new: undefined });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-shot route param has to become state
    if (game.status === 'in_progress' || game.status === 'paused') setDialog('reset');
    else startNewGame();
    // Only the request itself should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshRequest]);

  const choose = (action: GameMenuAction) => {
    setMenuAt(undefined);
    if (action === 'exitFullScreen') setFullScreen(false);
    else if (action === 'extra') setGame((current) => advanceTurn(current, { extra: true }));
    else if (action === 'pause') setGame((current) => (current.status === 'paused' ? resumeGame(current) : pauseGame(current)));
    else setDialog(action);
  };

  const status = playing ? `Round ${game.round}, Turn ${game.turn} · ${names[game.activeSeat]}` : describeEnding(game, names);
  useEffect(() => setStatus(status), [status, setStatus]);

  // The player and deck picker for a seat: a dialog, or (iPhone and iPad) a drawer.
  const picker = (p: Extract<Panel, { kind: 'seat' }>, drawer?: { from: 'top' | 'bottom'; inline?: boolean }) => (
        <SeatPlayerDialog
          drawer={drawer}
          title={`Seat ${p.seat + 1}`}
          current={(() => {
            const detail = seats.find((entry) => entry.seat === p.seat);
            return detail
              ? { profileId: detail.profile_id, deckId: detail.deck_id, opponentDeckId: detail.opponent_deck_id }
              : undefined;
          })()}
          onChoose={(player) => {
            const seat = p.seat;
            void changeSeats((gameId) =>
              setGameSeat(db, gameId, seat, player, randomUUID, { color: game.colors[seat], partner: game.partner[seat] }),
            );
            setPanel(p.back === 'record' ? { kind: 'record' } : undefined);
            if (p.back === 'players') setDialog('players');
          }}
          onClose={() => {
            setPanel(p.back === 'record' ? { kind: 'record' } : undefined);
            if (p.back === 'players') setDialog('players');
          }}
        />
  );

  // Seats run edge to edge (no safe-area padding), so the tracker uses the whole screen.
  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: swipes ? 0 : duo ? 0 : inset },
        // On iPhone and iPad the seats run right up to the edges of the display.
        swipes && styles.edgeToEdge,
        duo && !fullScreen && { paddingLeft: Math.max(swipes ? 0 : spacing.sm, safe.left), paddingRight: Math.max(swipes ? 0 : spacing.sm, safe.right) },
      ]}>
      {/*
        Full screen while the tracker is open, like a game: the status bar is hidden.
        On iPhone Duo the status bar sits in a vertical bar beside the app, which
        `hidden` alone doesn't affect; turning the vertical bar off moves it back to
        the top, where `hidden` applies, and the seats take the space the bar had. The Duo
        keeps its side bar, clock and all (with the app's buttons in it), until the
        tracker goes full screen.
      */}
      {focused && <StatusBar hidden={!duo || fullScreen} verticalBarBehaviorIOS={duo && !fullScreen ? 'automatic' : 'disabled'} />}
      {(offer || !playing) && (
        <Card>
          {playing && offer && (
            <>
              <Body muted>
                {offer.winnerSeat === undefined ? 'No players are left in.' : `Only ${names[offer.winnerSeat]} is left in.`} End the game?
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
              <DialogButton label="Players and notes" onPress={() => setPanel({ kind: 'record' })} />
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
            {row.map((seat, place) => {
              // The seats in the screen's bottom corners follow the curve of the display. Beside the
              // Duo's side strip, the seats on its side aren't in a corner.
              const bottom = !swipes && index === rows.length - 1 && screenCorners;
              const corners = bottom && {
                ...(place === 0 && strip !== 'left' && { borderBottomLeftRadius: screenCornerSeatRadius }),
                ...(place === row.length - 1 && strip !== 'right' && { borderBottomRightRadius: screenCornerSeatRadius }),
              };
              const damage = editing[seat];
              // A partner's damage can't be edited once that seat's Partner toggle is off.
              const open = damage && (damage.slot === 0 || game.partner[damage.source]) ? damage : undefined;
              const seatView = (
                <View
                  key={seat}
                  testID={`seat-${seat + 1}`}
                  style={[
                    styles.seat,
                    { backgroundColor: seatColorValues[game.colors[seat]!] },
                    corners,
                    isSeatOut(game, seat) && styles.out,
                    // On iPhone and iPad a soft inner glow marks the seat's color (and whose turn it is) instead of a border.
                    // The seats across the table face their players: the top row is upside down.
                    swipes && index === 0 && styles.upsideDown,
                    swipes ? styles.plainSeat : playing && game.activeSeat === seat && { borderColor: colors.accent },
                  ]}>
                  {swipes && damageSeat === seat && <CommanderDamageReceived metrics={metrics} onClose={() => setDamageFor(undefined)} />}
                  {swipes ? (
                    // The seat's face slides off sideways to reveal the damage view that was waiting underneath.
                    <SlideAway away={damageSeat === seat} direction={slideDir} color={seatColorValues[game.colors[seat]!]}>
                      {seatArt.get(seat) && (
                    // The deck's art fills the seat, under a wash of the seat's color so life stays readable.
                    <View style={styles.art}>
                      <Image source={{ uri: seatArt.get(seat) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                      {!(playing && game.activeSeat === seat) && (
                        // The active seat shows its art untouched; only the glow marks it.
                        <>
                          <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(seatColorValues[game.colors[seat]!], 0.18) }]} />
                          <View style={[StyleSheet.absoluteFill, styles.shade]} />
                        </>
                      )}
                    </View>
                  )}
                  <SeatShade active={game.activeSeat === seat} playing={playing} />
                  {swipes && playing && game.activeSeat === seat ? (
                    // The active seat's edges flicker like flame in the seat's own color.
                    <FlameEdge color={seatColorValues[game.colors[seat]!]} />
                  ) : (
                    <InnerGlow
                      color={playing && game.activeSeat === seat ? colors.accent : seatColorValues[game.colors[seat]!]}
                      strength={playing && game.activeSeat === seat ? 0.5 : 0.35}
                    />
                  )}
                  {damageSeat !== undefined && seat !== damageSeat ? null : !swipes && open ? (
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
                        label={names[seat]!}
                        iconSize={metrics.iconSize}
                        onChange={(delta) => setGame((current) => changeLife(current, seat, delta))}
                      />
                      {/* Life is centered in the seat; the name sits a quarter down, the damage a quarter up. */}
                      <Text
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        style={[styles.life, lifeFont, { fontSize: metrics.lifeSize }]}
                        accessibilityLabel={`Seat ${seat + 1} life`}>
                        {game.life[seat]}
                      </Text>
                      {swipes ? (
                        // The name is only a label; swiping up or down chooses who sits here.
                        <SeatLabel text={names[seat]!} metrics={metrics} below />
                      ) : (
                        <>
                          <SeatLabel
                            text={names[seat]!}
                            metrics={metrics}
                            accessibilityLabel={`Choose who sits in seat ${seat + 1}`}
                            onPress={() => setPanel({ kind: 'seat', seat })}
                          />
                          <CommanderDamageRow game={game} seat={seat} metrics={metrics} onOpen={(source) => edit(seat, source)} />
                        </>
                      )}
                    </>
                  )}
                    </SlideAway>
                  ) : (
                    <>
                  {seatArt.get(seat) && (
                    // The deck's art fills the seat, under a wash of the seat's color so life stays readable.
                    <View style={styles.art}>
                      <Image source={{ uri: seatArt.get(seat) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                      <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(seatColorValues[game.colors[seat]!], 0.18) }]} />
                      <View style={[StyleSheet.absoluteFill, styles.shade]} />
                    </View>
                  )}
                  {damageSeat !== undefined && seat !== damageSeat ? null : !swipes && open ? (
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
                        label={names[seat]!}
                        iconSize={metrics.iconSize}
                        onChange={(delta) => setGame((current) => changeLife(current, seat, delta))}
                      />
                      {/* Life is centered in the seat; the name sits a quarter down, the damage a quarter up. */}
                      <Text
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        style={[styles.life, lifeFont, { fontSize: metrics.lifeSize }]}
                        accessibilityLabel={`Seat ${seat + 1} life`}>
                        {game.life[seat]}
                      </Text>
                      {swipes ? (
                        // The name is only a label; swiping up or down chooses who sits here.
                        <SeatLabel text={names[seat]!} metrics={metrics} below />
                      ) : (
                        <>
                          <SeatLabel
                            text={names[seat]!}
                            metrics={metrics}
                            accessibilityLabel={`Choose who sits in seat ${seat + 1}`}
                            onPress={() => setPanel({ kind: 'seat', seat })}
                          />
                          <CommanderDamageRow game={game} seat={seat} metrics={metrics} onOpen={(source) => edit(seat, source)} />
                        </>
                      )}
                    </>
                  )}
                    </>
                  )}
                  {swipes && damageSeat !== undefined && seat !== damageSeat && (
                    <CommanderDamageDealt
                      game={game}
                      receiver={damageSeat}
                      source={seat}
                      metrics={metrics}
                      // The sync setting lives in Settings (tab or menu); apply it as damage changes.
                      onChange={(slot, delta) =>
                        setGame((current) =>
                          changeCommanderDamage(setSyncCommanderDamage(current, settings.syncCommanderDamage), damageSeat, seat, slot, delta),
                        )
                      }
                    />
                  )}
                  {panel?.kind === 'seat' && panel.inline && panel.seat === seat && picker(panel, { from: panel.inline, inline: true })}
                </View>
              );
              return swipes ? (
                <SeatSwipe
                  key={seat}
                  enabled={!panel}
                  onSwipe={(direction, sign) => {
                    if (direction === 'horizontal') {
                      if (damageSeat === seat) setDamageFor(undefined);
                      else if (damageSeat === undefined && !panel) {
                        // The top row is turned around, so its left and right are the screen's right and left.
                        setSlideDir(index === 0 ? ((-sign) as 1 | -1) : sign);
                        setDamageFor(seat);
                      }
                    }
                    else if (damageSeat === undefined && !panel) {
                      // The drawer comes in from the edge the swipe started toward, in the player's own view:
                      // up from below, or down from above (and the top row is turned around).
                      const fromBottom = (sign < 0) !== (index === 0);
                      setPanel({ kind: 'seat', seat, inline: fromBottom ? 'bottom' : 'top' });
                    }
                  }}>
                  {seatView}
                </SeatSwipe>
              ) : (
                seatView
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
          fullScreen={fullScreen}
          onChoose={choose}
          onClose={() => setMenuAt(undefined)}
        />
      )}
      {dialog === 'random' && <RandomDialog game={game} onClose={close} />}
      {dialog === 'settings' && <SettingsDialog settings={settings} onChange={setSettings} onClose={close} />}
      {dialog === 'players' && (
        <PlayersDialog
          game={game}
          names={names}
          onPickSeat={(seat) => {
            close();
            setPanel({ kind: 'seat', seat, back: 'players' });
          }}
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
            setDamageFor(undefined);
            close();
          }}
          onClose={close}
        />
      )}
      {dialog === 'reset' && <ResetDialog startingLife={settings.startingLife} onReset={() => startNewGame()} onClose={close} />}
      {dialog === 'end' && (
        <EndGameDialog
          game={game}
          names={names}
          suggestedWinner={offer?.winnerSeat}
          onEnd={(ending) => {
            setGame((current) => endGame(current, ending));
            close();
            // Straight on to who played what, and notes: the moment a game gets recorded.
            setPanel({ kind: 'record' });
          }}
          onClose={close}
        />
      )}
      {panel?.kind === 'record' && !playing && !paused && (
        <GameRecordDialog
          game={game}
          seats={seats}
          onPickSeat={(seat) => setPanel({ kind: 'seat', seat, back: 'record' })}
          onJournal={(seat, journal) => void changeSeats((gameId) => setSeatJournal(db, gameId, seat, journal))}
          onNewGame={() => startNewGame()}
          onClose={() => setPanel(undefined)}
        />
      )}
      {panel?.kind === 'seat' && !panel.inline && picker(panel, swipes ? { from: 'bottom' } : undefined)}
    </View>
  );
}

const screenCornerSeatRadius = screenCornerRadius - spacing.sm;

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.sm, paddingTop: 0, gap: spacing.sm },
  // The round, turn and active player along the top, on iPhone Duo: a slim line, so the seats keep the height.
  statusLine: { textAlign: 'center', fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], paddingTop: spacing.xs, marginBottom: -2 },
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
  // No border: every corner is rounded the same, as the inner corners of the bordered seats were.
  plainSeat: { borderWidth: 0, borderRadius: radius.lg - 3 },
  edgeToEdge: { padding: 0 },
  upsideDown: { transform: [{ rotate: '180deg' }] },
  art: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  shade: { backgroundColor: 'rgba(0,0,0,0.25)' },
  loading: { alignItems: 'center', justifyContent: 'center' },
  // The board stays visible while paused, but taps do nothing.
  locked: { opacity: 0.6 },
  // Taps pass through the text to the tap zones underneath.
  life: { maxWidth: '94%', textAlign: 'center', color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'], pointerEvents: 'none', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
});
