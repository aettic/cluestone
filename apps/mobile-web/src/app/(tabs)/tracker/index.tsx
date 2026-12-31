import {
  type SeatColor,
  type SeatCount,
  type TrackerGame,
  advanceTurn,
  changeSeatColor,
  changeCommanderDamage,
  setCommanderDamage,
  setLife,
  changeLife,
  endGame,
  endingOffer,
  isSeatOut,
  newGame,
  pauseGame,
  resumeGame,
  rewindTo,
  setTurnTracking,
  hasPlayedThisRound,
  seatRows,
  setActiveSeat,
  setPartner,
  turnOrder,
} from '@cluestone/domain';
import { type GameSeatDetail, getCards, listGameSeats, setGameSeat, setSeatJournal } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import Animated, { FadeIn, LayoutAnimationConfig } from 'react-native-reanimated';
import { ArtImage } from '@/components/art-image';
import { Maximize, NotebookPen, Plus } from 'lucide-react-native';
import { useFocusEffect, useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { readSelfProfile, useDatabase } from '@/data/database';
import { StatusBar, useVerticalBarEdgeIOS } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CommanderDamageDealt,
  CommanderDamageEditor,
  CommanderDamageReceived,
  CommanderDamageRow,
  type DamageSource,
  SeatLabel,
} from '@/components/commander-damage';
import { SeatSwipe } from '@/components/seat-swipe';
import { deviceCornerRadius } from '@/components/device-corner-radius';
import { SeatShade } from '@/components/seat-shade';
import { SlideAway } from '@/components/slide-away';
import { DialogActions, DialogButton } from '@/components/dialog';
import { GameRecordDialog } from '@/components/games/game-record-dialog';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { type GameMenuAction, GameMenu } from '@/components/game-menu';
import { LifeNumber, netChangeTop } from '@/components/life-number';
import { LifeTapZones } from '@/components/life-tap-zones';
import { Body, Card } from '@/components/screen';
import { EndGameDialog, NewGameDialog, ResetDialog, SettingsDialog } from '@/components/tracker-dialogs';
import { ringSegments } from '@/components/round-ring';
import { centerButtonSize, seatMetrics } from '@/components/seat-metrics';
import { useToolbarInset } from '@/components/toolbar-inset';
import { isNativeChrome, screenCornerRadius, useSmallScreen } from '@/components/use-small-screen';
import { seatTitle } from '@/data/games';
import { useSavedGame } from '@/data/use-saved-game';
import { Hl, TipSequence, type TipStep } from '@/components/tip';
import { LifeDemo, SwipeDemo, TurnDemo } from '@/components/tip-demos';
import { useTrackerSettings } from '@/components/tracker-settings';
import { useTrackerFullScreen, useTrackerStatus } from '@/components/tracker-status';
import { useToolbarActions } from '@/components/toolbar-actions';
import { TurnTimer } from '@/components/turn-timer';
import { type Point, TurnButton } from '@/components/turn-button';
import { radius, seatColorValue, seatDrawerColor, spacing } from '@/theme/colors';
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
    newGame({
      seatCount: settings.seatCount ?? 4,
      startingLife: settings.startingLife,
      syncCommanderDamage: settings.syncCommanderDamage,
      turnTracking: settings.turnTracking,
    }),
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
  | { kind: 'seat'; seat: number; back?: 'record'; /** Open inside the seat, from this local edge (a swipe on it). */ inline?: 'top' | 'bottom'; /** Inline: the drawer has been let go open (false while a finger is still dragging it in). */ open?: boolean };

/** A seat's background: its deck's art (the partner's art only shows in the commander damage view). */
function SeatArt({ art }: { art: string }) {
  return (
    <View style={styles.art}>
      <ArtImage source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
    </View>
  );
}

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
  // A seat whose deck has a partner also shows the partner's art, on its second half.
  const [commanderArt, setCommanderArt] = useState<ReadonlyMap<number, string>>(new Map());
  const [partnerArt, setPartnerArt] = useState<ReadonlyMap<number, string>>(new Map());
  // Seats whose second commander is a creature (or a card that fights like one): only those can deal commander damage.
  const [partnerFights, setPartnerFights] = useState<ReadonlySet<number>>(new Set());
  const reloadSeats = useCallback(() => {
    withGame(async (gameId) => {
      const loaded = await listGameSeats(db, gameId);
      // Each seat's background: the art of its deck (chosen artwork or commander).
      const cards = await getCards(
        db,
        loaded.flatMap((entry) => [entry.cover_printing_id, entry.commander_printing_id, entry.partner_printing_id].filter((printing): printing is string => !!printing)),
      );
      if (gameId !== id) return;
      setSeats(loaded);
      setSeatArt(new Map(loaded.flatMap((entry) => {
        const art = entry.cover_printing_id ? cards.get(entry.cover_printing_id)?.artCrop : undefined;
        return art ? [[entry.seat, art] as const] : [];
      })));
      setCommanderArt(new Map(loaded.flatMap((entry) => {
        const art = entry.commander_printing_id ? cards.get(entry.commander_printing_id)?.artCrop : undefined;
        return art ? [[entry.seat, art] as const] : [];
      })));
      setPartnerArt(new Map(loaded.flatMap((entry) => {
        const art = entry.partner_printing_id ? cards.get(entry.partner_printing_id)?.artCrop : undefined;
        return art ? [[entry.seat, art] as const] : [];
      })));
      // A second commander that isn't a creature (a Background) deals no damage. A card not cached yet counts as one.
      setPartnerFights(
        new Set(
          loaded.flatMap((entry) => {
            if (!entry.partner_printing_id) return [];
            const type = cards.get(entry.partner_printing_id)?.typeLine?.split('//')[0];
            return type === undefined || /\b(?:Creature|Vehicle|Spacecraft)\b/.test(type) ? [entry.seat] : [];
          }),
        ),
      );
    }).catch((error: unknown) => console.warn('Could not load the players', error));
  }, [db, id, withGame]);
  // A deck whose second commander is a creature turns Partner on for its seat (so damage from either is counted);
  // a Background doesn't, as it deals no damage. A game already set to Partner by hand keeps it.
  useEffect(() => {
    for (const entry of seats) {
      if (entry.partner_printing_id && partnerFights.has(entry.seat)) setGame((current) => setPartner(current, entry.seat, true));
    }
  }, [seats, partnerFights, setGame]);
  // Again when the tracker comes back into view, as a deck may have been renamed.
  useFocusEffect(reloadSeats);
  const names = Array.from({ length: game.seatCount }, (_, seat) => seatTitle(seats.find((entry) => entry.seat === seat), seat));
  // Tapping the life number types a value by hand: a manual override of life.
  const lifeEntry = (seat: number) => ({
    value: game.life[seat]!,
    size: metrics.lifeSize,
    title: `${names[seat]} life`,
    who: `${names[seat]}'s life`,
    onSet: (value: number) => {
      setLifeTaps((taps) => Array.from({ length: Math.max(taps.length, seat + 1) }, (_, index) => (taps[index] ?? 0) + (index === seat ? 1 : 0)));
      setGame((current) => setLife(current, seat, value));
    },
  });
  const changeSeats = (task: (gameId: string) => Promise<void>) =>
    withGame(task)
      .catch((error: unknown) => console.warn('Could not save the players', error))
      .then(reloadSeats);
  const [settings, setSettings] = useTrackerSettings();
  const [menuAt, setMenuAt] = useState<Point>();
  const [dialog, setDialog] = useState<GameMenuAction>();
  /** The commander damage each seat is editing, if any. */
  const [editing, setEditing] = useState<Partial<Record<number, DamageSource>>>({});
  // iPhone, iPad and the web (dragging with the mouse): swiping a seat sideways opens the commander damage view for it (the other
  // seats show the damage each dealt to it), and up or down opens the drawer for who sits there.
  const swipes = Platform.OS === 'ios' || Platform.OS === 'web';
  // The seat whose damage view is open; its face slides off the way it was swiped, and back.
  const [damageFor, setDamageFor] = useState<number>();
  // Life taps so far per seat, so the net change only shows what a player tapped.
  const [lifeTaps, setLifeTaps] = useState<number[]>([]);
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
  const rows = seatRows(game.seatCount);
  const columns = Math.max(...rows.map((row) => row.length));
  const seatWidth = (boardSize.width - spacing.sm * (columns - 1)) / columns;
  const seatHeight = (boardSize.height - spacing.sm * (rows.length - 1)) / rows.length;
  const baseMetrics = seatMetrics(seatWidth, seatHeight);
  // On iPhone and iPad the life total is as big as the seat allows (the damage buttons that shared the seat are gone).
  const metrics = swipes
    ? { ...baseMetrics, lifeSize: Math.max(baseMetrics.lifeSize, Math.round(Math.min(seatHeight * 0.58, seatWidth * 0.6))) }
    : baseMetrics;
  const labelClear = { seatHeight, line: netChangeTop(seatHeight, metrics.lifeSize) };
  const centerSize = centerButtonSize(boardSize.width, boardSize.height);
  // The turn can't be passed while the commander damage view or a player drawer is open.
  const drawerOpen = damageSeat !== undefined || (panel?.kind === 'seat' && !!panel.inline);
  const offer = endingOffer(game);
  // iPhone and iPad: once a game is over, its two buttons are in the bar at the top right (the Duo's
  // side strip), where the tabs can't cover them. Full screen has no bar, so they stay on the page.
  const over = !playing && !paused;
  const barButtons = duo && !fullScreen;
  /** The deck the Home Screen widget asked for a new game with, while the tracker asks whether to start it. */
  const [nextDeck, setNextDeck] = useState<string>();
  const close = () => setDialog(undefined);
  /** `deckId`: your deck for the new game, in your seat. */
  const startNewGame = (deckId?: string, using = settings) => {
    const seatCount: SeatCount = using.seatCount ?? game.seatCount;
    // The same table keeps its Partner toggles; a different number of players starts fresh.
    const partner = seatCount === game.seatCount ? game.partner : undefined;
    // The same table also keeps its players and decks, for the next game with the same group.
    setSeats(seatCount === game.seatCount ? seats : []);
    if (seatCount !== game.seatCount) {
      setSeatArt(new Map());
      setPartnerArt(new Map());
      setCommanderArt(new Map());
    }
    startOver(newGame({ seatCount, startingLife: using.startingLife, syncCommanderDamage: using.syncCommanderDamage, turnTracking: using.turnTracking, partner }), {
      keepSeats: seatCount === game.seatCount,
    });
    if (deckId) {
      withGame(async (gameId) => {
        const profile = await readSelfProfile(db);
        if (!profile) return;
        // Your seat at this table, else the first empty one, else the first.
        const table = await listGameSeats(db, gameId);
        const empty = turnOrder(seatCount).find((seat) => !table.some((entry) => entry.seat === seat));
        const seat = table.find((entry) => entry.profile_id === profile.id)?.seat ?? empty ?? 0;
        // The new deck decides whether the seat has a partner, as when choosing it by hand.
        setGame((current) => setPartner(current, seat, false));
        await setGameSeat(db, gameId, seat, { profileId: profile.id, deckId }, randomUUID);
      }).catch((error: unknown) => console.warn('Could not seat the deck', error));
    }
    close();
    setNextDeck(undefined);
    setPanel(undefined);
    setDamageFor(undefined);
  };
  useToolbarActions(
    barButtons
      ? [
          ...(over
            ? [
                { key: 'new-game', label: 'New game', Icon: Plus, sfSymbol: 'plus' as const, primary: true, onPress: () => startNewGame() },
                { key: 'record', label: 'Players and notes', Icon: NotebookPen, sfSymbol: 'square.and.pencil' as const, onPress: () => setPanel({ kind: 'record' }) },
              ]
            : []),
          { key: 'full-screen', label: 'Full screen', Icon: Maximize, sfSymbol: 'arrow.up.left.and.arrow.down.right' as const, onPress: () => setFullScreen(true) },
        ]
      : [],
    `${barButtons} ${over}`,
  );
  // Home's Add menu asks for a fresh game (/tracker?new=…), once. A game still being played asks
  // before it is replaced; one that has ended just starts the next. The Home Screen widget also
  // names the deck to play (/tracker?new=…&deck=…), and always asks, whatever is on the table.
  const { new: freshRequest, deck: requestedDeck } = useLocalSearchParams<{ new?: string; deck?: string }>();
  const navigation = useNavigation<{ setParams: (params: { new?: string; deck?: string }) => void }>();
  useEffect(() => {
    if (!freshRequest) return;
    // On this page's own route: the router's setParams would change whichever screen is in front, such
    // as a dialog on iPhone and iPad, and the request would stay here and hide the next one.
    navigation.setParams({ new: undefined, deck: undefined });
    if (requestedDeck) {
      // Whatever was open belongs to the game this would replace.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-shot route param has to become state
      close();
      setMenuAt(undefined);
      setPanel(undefined);
      setNextDeck(requestedDeck);
    } else if (game.status === 'in_progress' || game.status === 'paused') setDialog('reset');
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

  const status = playing ? (game.turnTracking ? `Round ${game.round}, Turn ${game.turn} · ${names[game.activeSeat]}` : 'Game in progress') : describeEnding(game, names);
  useEffect(() => setStatus(status), [status, setStatus]);

  // The player and deck picker for a seat: a dialog, or (iPhone and iPad) a drawer.
  const picker = (p: Extract<Panel, { kind: 'seat' }>, drawer?: { from: 'top' | 'bottom'; inline?: boolean; topInset?: number; color?: string; open?: boolean; onClosed?: () => void }) => (
        <SeatPlayerDialog
          drawer={drawer}
          title={`Seat ${p.seat + 1}`}
          current={(() => {
            const detail = seats.find((entry) => entry.seat === p.seat);
            return detail
              ? { profileId: detail.profile_id, deckId: detail.deck_id, opponentDeckId: detail.opponent_deck_id }
              : undefined;
          })()}
          onChoose={(player, profileColor) => {
            const seat = p.seat;
            // A player with no deck brings their own color along, when they have one.
            const preset = player && !player.deckId && !player.opponentDeckId && profileColor ? (profileColor as SeatColor) : undefined;
            if (preset) setGame((current) => changeSeatColor(current, seat, preset));
            // The new deck decides whether the seat has a partner (it comes back on when the deck has one).
            setGame((current) => setPartner(current, seat, false));
            void changeSeats((gameId) =>
              setGameSeat(db, gameId, seat, player, randomUUID, { color: preset ?? game.colors[seat], partner: game.partner[seat] }),
            );
            setPanel(p.back === 'record' ? { kind: 'record' } : undefined);
          }}
          onMakeActive={playing ? () => {
            setGame((current) => setActiveSeat(current, p.seat));
            setPanel(undefined);
          } : undefined}
          activeSeat={game.turnTracking && game.activeSeat === p.seat}
          seatColor={game.colors[p.seat]}
          onColor={(color) => setGame((current) => changeSeatColor(current, p.seat, color))}
          onClose={() => {
            setPanel(p.back === 'record' ? { kind: 'record' } : undefined);
          }}
        />
  );

  // Seats run edge to edge (no safe-area padding), so the tracker uses the whole screen.
  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: duo || (swipes && Platform.OS !== 'web') ? 0 : inset },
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
      {focused && (
        <TipSequence
          id="tracker"
          steps={trackerTips(swipes)}
        />
      )}
      {focused && <StatusBar hidden={!duo || fullScreen} verticalBarBehaviorIOS={duo && !fullScreen ? 'automatic' : 'disabled'} />}
      {(paused || (playing && offer) || (over && !barButtons)) && (
        // On iPad the page runs under the bar at the top, so the card and its buttons start below it.
        <View style={barButtons && { paddingTop: safe.top }}>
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
            {over && (
              <DialogActions>
                <DialogButton label="Players and notes" onPress={() => setPanel({ kind: 'record' })} />
                <DialogButton label="New game" kind="primary" onPress={() => startNewGame()} />
              </DialogActions>
            )}
          </Card>
        </View>
      )}
      <View
        style={[styles.board, paused && styles.locked]}
        onLayout={(event) => setBoardSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
        <LayoutAnimationConfig skipEntering>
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
              // Edge to edge, a seat in a corner of the display takes the display's own corner radius.
              // The top row is turned around, so its corners are the opposite ones in the seat's own view.
              const atTop = index === 0;
              const atBottom = index === rows.length - 1;
              const atLeft = place === 0 && strip !== 'left';
              const atRight = place === row.length - 1 && strip !== 'right';
              const turned = atTop;
              const round = (on: boolean) => (swipes && on ? deviceCornerRadius : undefined);
              const displayCorners = swipes
                ? {
                    borderTopLeftRadius: round(turned ? atBottom && atRight : atTop && atLeft),
                    borderTopRightRadius: round(turned ? atBottom && atLeft : atTop && atRight),
                    borderBottomLeftRadius: round(turned ? atTop && atRight : atBottom && atLeft),
                    borderBottomRightRadius: round(turned ? atTop && atLeft : atBottom && atRight),
                  }
                : undefined;
              const damage = editing[seat];
              // A partner's damage can't be edited once that seat's Partner toggle is off.
              const open = damage && (damage.slot === 0 || game.partner[damage.source]) ? damage : undefined;
              const seatView = (
                <View
                  key={seat}
                  testID={`seat-${seat + 1}`}
                  style={[
                    styles.seat,
                    { backgroundColor: seatColorValue(game.colors[seat]!) },
                    corners,
                    displayCorners,
                    isSeatOut(game, seat) && styles.out,
                                        // The seats across the table face their players: the top row is upside down.
                    swipes && index === 0 && styles.upsideDown,
                    styles.plainSeat,
                  ]}>
                  {swipes && <CommanderDamageReceived metrics={metrics} active={damageSeat === seat} color={seatDrawerColor(seatColorValue(game.colors[seat]!))} onClose={() => setDamageFor(undefined)} />}
                  {/* The player drawer waits under the face too, above the damage view, and is uncovered as the face slides up or down. */}
                  {panel?.kind === 'seat' && panel.inline && panel.seat === seat && picker(panel, { from: panel.inline, inline: true, open: panel.open, onClosed: () => setPanel(undefined), topInset: centerSize / 2, color: seatDrawerColor(seatColorValue(game.colors[seat]!)) })}
                  {swipes ? (
                    // The seat's face slides off sideways to reveal the damage view that was waiting underneath.
                    <SlideAway away={damageSeat === seat} color={seatColorValue(game.colors[seat]!)} corners={{ borderRadius: radius.lg - 3, ...displayCorners }}>
                      {seatArt.get(seat) && (
                        // The deck's art fills the seat as it is; only the dimming of inactive seats touches it.
                        <SeatArt art={seatArt.get(seat)!} />
                      )}
                      <SeatShade active={game.turnTracking && game.activeSeat === seat} playing={playing} corners={displayCorners} />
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
                            current,
                            seat,
                            open.source,
                            open.slot,
                            delta,
                          ),
                        )
                      }
                      onSet={(value) => setGame((current) => setCommanderDamage(current, seat, open.source, open.slot, value))}
                      onSelect={(next) => edit(seat, next)}
                      onClose={() => edit(seat, undefined)}
                    />
                  ) : (
                    <>
                      {/* Life is centered in the seat; the name sits a quarter down, the damage a quarter up. */}
                      {swipes ? (
                        // Back from the commander damage view, the life total fades in as the damage fades out (not when the board first appears).
                        <Animated.View entering={FadeIn.duration(220)} pointerEvents="none" style={styles.lifeLayer}>
                          <LifeNumber life={game.life[seat]!} taps={lifeTaps[seat] ?? 0} fontSize={metrics.lifeSize} label={`Seat ${seat + 1} life`} />
                        </Animated.View>
                      ) : (
                        <LifeNumber life={game.life[seat]!} taps={lifeTaps[seat] ?? 0} fontSize={metrics.lifeSize} label={`Seat ${seat + 1} life`} />
                      )}
                      {swipes ? (
                        // The name is only a label; swiping up or down chooses who sits here.
                        <SeatLabel text={names[seat]!} metrics={metrics} below />
                      ) : (
                        <>
                          <SeatLabel
                            text={names[seat]!}
                            metrics={metrics}
                            clear={labelClear}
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
                    <SeatArt art={seatArt.get(seat)!} />
                  )}
                  <SeatShade active={game.turnTracking && game.activeSeat === seat} playing={playing} corners={displayCorners} />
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
                            current,
                            seat,
                            open.source,
                            open.slot,
                            delta,
                          ),
                        )
                      }
                      onSet={(value) => setGame((current) => setCommanderDamage(current, seat, open.source, open.slot, value))}
                      onSelect={(next) => edit(seat, next)}
                      onClose={() => edit(seat, undefined)}
                    />
                  ) : (
                    <>
                      <LifeTapZones
                        label={names[seat]!}
                        iconSize={metrics.iconSize}
                        onChange={(delta) => {
                          setLifeTaps((taps) => Array.from({ length: Math.max(taps.length, seat + 1) }, (_, index) => (taps[index] ?? 0) + (index === seat ? 1 : 0)));
                          setGame((current) => changeLife(current, seat, delta));
                        }}
                        entry={lifeEntry(seat)}
                      />
                      {/* Life is centered in the seat; the name sits a quarter down, the damage a quarter up. */}
                      <LifeNumber life={game.life[seat]!} taps={lifeTaps[seat] ?? 0} fontSize={metrics.lifeSize} label={`Seat ${seat + 1} life`} />
                      {swipes ? (
                        // The name is only a label; swiping up or down chooses who sits here.
                        <SeatLabel text={names[seat]!} metrics={metrics} below />
                      ) : (
                        <>
                          <SeatLabel
                            text={names[seat]!}
                            metrics={metrics}
                            clear={labelClear}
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
                  {swipes && damageSeat === undefined && !(panel?.kind === 'seat' && panel.inline && panel.seat === seat) && (
                    // The tap zones stay put while the face slides: a press that moves with the finger loses its hold on it.
                    <LifeTapZones
                      label={names[seat]!}
                      iconSize={metrics.iconSize}
                      onChange={(delta) => {
                          setLifeTaps((taps) => Array.from({ length: Math.max(taps.length, seat + 1) }, (_, index) => (taps[index] ?? 0) + (index === seat ? 1 : 0)));
                          setGame((current) => changeLife(current, seat, delta));
                        }}
                      entry={lifeEntry(seat)}
                    />
                  )}
                  {swipes && damageSeat !== undefined && seat !== damageSeat && (
                    <CommanderDamageDealt
                      game={game}
                      receiver={damageSeat}
                      source={seat}
                      metrics={metrics}
                      art={[commanderArt.get(seat), partnerArt.get(seat)]}
                      // The sync setting lives in Settings (tab or menu); apply it as damage changes.
                      onChange={(slot, delta) =>
                        setGame((current) =>
                          changeCommanderDamage(current, damageSeat, seat, slot, delta),
                        )
                      }
                      onSet={(slot, value) => setGame((current) => setCommanderDamage(current, damageSeat, seat, slot, value))}
                    />
                  )}
                </View>
              );
              return swipes ? (
                <SeatSwipe
                  key={seat}
                  turned={index === 0}
                  canSlide={damageSeat === seat || (damageSeat === undefined && !panel)}
                  canOpenDrawer={damageSeat === undefined && !panel}
                  closeEdge={panel?.kind === 'seat' && panel.inline && panel.open && panel.seat === seat ? (panel.inline === 'bottom' ? 1 : -1) : 0}
                  enabled={damageSeat === undefined || damageSeat === seat ? !panel || (panel.kind === 'seat' && panel.seat === seat) : false}
                  onDrawerStart={(fromBottom) => {
                    // The drawer is on its way in under the finger (up from below, or down from above in the player's own view).
                    setPanel({ kind: 'seat', seat, inline: fromBottom ? 'bottom' : 'top', open: false });
                  }}
                  onDrawerCancel={() => setPanel((current) => (current?.kind === 'seat' && current.inline && !current.open ? undefined : current))}
                  onSwipe={(direction) => {
                    if (direction === 'vertical') {
                      // Let go far enough: an opening drawer settles open, an open one slides away.
                      setPanel((current) => (current?.kind === 'seat' && current.inline && current.seat === seat ? { ...current, open: !current.open } : current));
                    } else if (damageSeat === seat) setDamageFor(undefined);
                    else if (damageSeat === undefined && !panel) {
                      setDamageFor(seat);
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
        </LayoutAnimationConfig>
        <View style={styles.center}>
          <View style={{ width: centerSize, height: centerSize }}>
          <TurnButton
            size={centerSize}
            disabled={!playing || drawerOpen}
            tracking={game.turnTracking}
            onAdvance={() => setGame((current) => advanceTurn(current))}
            onOpenMenu={setMenuAt}
            round={{
              number: game.round,
              segments: ringSegments(game.seatCount, boardSize.width, boardSize.height),
              colors: game.colors.map((color) => seatColorValue(color!)),
              opacities: Array.from({ length: game.seatCount }, (_, seat) =>
                isSeatOut(game, seat) ? 0.1 : hasPlayedThisRound(game, seat) ? 1 : 0.25,
              ),
            }}
          />
          {game.turnTracking && settings.showTurnTimer && playing && (
            <View style={[styles.timer, { left: centerSize + spacing.md }]}>
              <TurnTimer turnKey={`${game.turn}:${game.activeSeat}`} running={!paused} />
            </View>
          )}
          </View>
        </View>
      </View>

      {menuAt && (
        <GameMenu
          center={menuAt}
          centerSize={centerSize}
          disabled={{ extra: !playing || !game.turnTracking, rewind: !playing || !game.turnTracking || game.turn <= 1, end: !playing && !paused, pause: !playing && !paused }}
          paused={paused}
          fullScreen={fullScreen}
          game={game}
          onRewind={(turn) => {
            setGame((current) => rewindTo(current, turn));
            setDamageFor(undefined);
            setMenuAt(undefined);
          }}
          onChoose={choose}
          onClose={() => setMenuAt(undefined)}
        />
      )}
      {dialog === 'settings' && (
        <SettingsDialog
          settings={settings}
          seatCount={game.seatCount}
          unfinished={playing || paused}
          onApply={(next, startNew) => {
            setSettings(next);
            if (startNew) startNewGame(undefined, next);
            else {
              // Turn tracking is the one setting a game in progress can change right away.
              setGame((current) => setTurnTracking(current, next.turnTracking));
              close();
            }
          }}
          onClose={close}
        />
      )}
      {dialog === 'reset' && <ResetDialog startingLife={settings.startingLife} onReset={() => startNewGame()} onClose={close} />}
      {nextDeck && (
        <NewGameDialog
          unfinished={playing || paused}
          onStart={() => startNewGame(nextDeck)}
          onClose={() => setNextDeck(undefined)}
        />
      )}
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
  timer: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', pointerEvents: 'none' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', pointerEvents: 'box-none' },
  seat: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
    borderRadius: radius.lg,
    alignItems: 'center',
  },
  out: { opacity: 0.35 },
  // No border (the active seat's white one is drawn by SeatShade): every corner is rounded the same.
  plainSeat: { borderWidth: 0, borderRadius: radius.lg - 3 },
  edgeToEdge: { padding: 0 },
  lifeLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  upsideDown: { transform: [{ rotate: '180deg' }] },
  art: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  loading: { alignItems: 'center', justifyContent: 'center' },
  // The board stays visible while paused, but taps do nothing.
  locked: { opacity: 0.6 },
  // Taps pass through the text to the tap zones underneath.
});

/** The tracker's one-time tips, in the order a player needs them. Swipes exist on iPhone, iPad and the web. */
function trackerTips(swipes: boolean): TipStep[] {
  return [
    {
      title: 'Change life',
      text: (
        <>
          Tap the <Hl>left</Hl> half of a seat to lose life and the <Hl>right</Hl> half to gain it. <Hl>Hold</Hl> to change by 10. Tap the <Hl>number</Hl> to type an exact total.
        </>
      ),
      demo: <LifeDemo />,
    },
    ...(swipes
      ? [
          {
            title: 'Commander damage',
            text: (
              <>
                Swipe a seat <Hl>sideways</Hl> to track commander damage.
              </>
            ),
            demo: <SwipeDemo axis="x" label="Commander damage" />,
          },
          {
            title: 'Player drawer',
            text: (
              <>
                Swipe a seat <Hl>up or down</Hl> to choose who is playing and which deck.
              </>
            ),
            demo: <SwipeDemo axis="y" label="Players and decks" />,
          },
        ]
      : []),
    {
      title: 'Pass the turn',
      text: (
        <>
          <Hl>Tap</Hl> the center button to pass the turn.
        </>
      ),
      demo: <TurnDemo />,
    },
    {
      title: 'The game menu',
      text: (
        <>
          <Hl>Press and hold</Hl> the center button to access Random dice rolling, Extra turn, and even Rewind to turn back the clock in the game. When the game is over, press <Hl>End game</Hl> in that same radial menu and enter your notes.
        </>
      ),
      demo: <TurnDemo />,
    },
  ];
}
