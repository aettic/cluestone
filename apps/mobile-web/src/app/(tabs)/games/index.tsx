import { type GameSummary, deleteGame, listAllRevisions, listGames, updateGame } from '@cluestone/db';
import { type GameEnding, gameRecord } from '@cluestone/domain';
import { ArtImage } from '@/components/art-image';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeftRight, ChartLine, ChessKnight, GitCommitVertical, Handshake, Layers, type LucideIcon, NotebookPen, NotebookText, Swords, Trash2, Trophy } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { ConfirmDialog, DialogButton, keyboardScroll } from '@/components/dialog';
import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { toDeckCard } from '@/components/deck/deck-cards';
import { noteCardsOf, useCardChanges } from '@/components/deck/card-changes';
import { RecordBars, StatWidgets } from '@/components/deck/revision-charts';
import { useRevisionActions } from '@/components/deck/revision-actions';
import { RevisionNote } from '@/components/deck/revision-note';
import { Chip } from '@/components/games/chip';
import { PendingGamesBanner } from '@/components/games/pending-games';
import { GameView } from '@/components/games/game-view';
import { GameTile } from '@/components/games/game-tile';
import { ResultDialog } from '@/components/games/result-dialog';
import { SwipeRow } from '@/components/games/swipe-row';
import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { Body, Card } from '@/components/screen';
import { Hl, TipSequence } from '@/components/tip';
import { IconDemo } from '@/components/tip-demos';
import { SelectField } from '@/components/select-field';
import { useToolbarActions } from '@/components/toolbar-actions';
import { useToolbarInset } from '@/components/toolbar-inset';
import { besideFrom, isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { useCardRoles } from '@/components/card-roles';
import { useCardRoleIndex } from '@/data/card-roles';
import { useDatabase } from '@/data/database';
import { type ListEntry, type RevisionChanges as Changes, loadDeckList, revisionChanges } from '@/data/deck-list';
import { describeWinRate, formatPlayedDate, loadSeatArt, lossColor, winColor, yourOutcome, yourSeat } from '@/data/games';
import { useSelfProfileId } from '@/data/profile';
import { compareMeasures, measureRevision } from '@/data/revision-compare';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** One empty list, so an unloaded one doesn't look new on every render. */
const noEntries: ListEntry[] = [];
/** Timelines narrower than this stack each game tile's text under its picture. */
const stackedBelow = 600;

const revisionColor = '#d9b92e';

type Event =
  | { kind: 'game'; key: string; time: number; game: GameSummary }
  | { kind: 'revision'; key: string; time: number; deckId: string; deckName: string; number: number; before?: number; date: string; note: string | null; changes?: Changes };

/**
 * Games, as a timeline: every game, newest first, with a line wherever a deck was revised. Pick a deck
 * to see just its history with the stats widgets for the list as it stands, for one revision, or for
 * the difference between two. Where the timeline is a sidebar, a game opens beside it, in place of
 * the widgets; elsewhere it has a page of its own. Games come from the tracker when they end, or from Log game.
 */
export default function GamesScreen() {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const inset = useToolbarInset();
  const profileId = useSelfProfileId();
  const roleIndex = useCardRoleIndex();
  const { define: defineRoles } = useCardRoles();
  const { width } = useWindowDimensions();
  const beside = width >= besideFrom;
  // Measured, because the side bar on iPhone Duo takes some of the window. The timeline gets a third,
  // within limits that keep its tiles readable, and the widgets take the rest.
  const [pageWidth, setPageWidth] = useState<number>();
  const available = pageWidth ?? width;
  const timelineWidth = beside ? Math.min(420, Math.max(280, Math.round(available / 3))) : available;
  const stacked = timelineWidth < stackedBelow;
  // From a deck's Analysis or All games: only that deck's history. rev and compare pick revisions for the widgets.
  // game is the one open beside the timeline.
  const { deck: deckParam, rev, compare, game: gameParam } = useLocalSearchParams<{ deck?: string; rev?: string; compare?: string; game?: string }>();
  const deckFilter = deckParam ?? '';
  const gamePage = (id: string) => router.push({ pathname: '/games/[id]', params: { id, from: 'games', ...(deckFilter ? { deck: deckFilter } : {}) } });
  const openGame = (id: string) => (beside ? router.setParams({ game: id }) : gamePage(id));
  const closeGame = () => router.setParams({ game: undefined });
  const [gameVersion, setGameVersion] = useState(0);
  // When the window gets too narrow for both, as when iPhone Duo is folded, the open game moves to its own page.
  const focused = useIsFocused();
  useEffect(() => {
    if (beside || !focused || !gameParam) return;
    closeGame();
    gamePage(gameParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beside, focused, gameParam]);
  const { data, error, reload } = useQuery(async () => {
    const [games, revisions] = await Promise.all([listGames(db), profileId ? listAllRevisions(db, profileId) : Promise.resolve([])]);
    const changes = new Map<string, Changes>();
    for (const deckId of new Set(revisions.map((revision) => revision.deck_id)))
      for (const [revisionId, found] of await revisionChanges(db, deckId)) changes.set(revisionId, found);
    return { games, revisions, changes, art: await loadSeatArt(db, games) };
  }, `games-${profileId}`);
  // A deck's cards by revision, for the widgets; only when one deck is picked.
  const { data: lists, reload: reloadLists } = useQuery(async () => {
    if (!deckFilter || !data) return [];
    const mine = data.revisions.filter((revision) => revision.deck_id === deckFilter);
    return Promise.all(mine.map(async (revision) => ({ number: revision.number, list: await loadDeckList(db, deckFilter, revision.number) })));
  }, `lists-${deckFilter}-${data?.revisions.length}`);

  // The game a swipe action is for, and which one.
  const [swiped, setSwiped] = useState<{ game: GameSummary; action: 'result' | 'delete' }>();
  const [problem, setProblem] = useState<string>();
  const finish = (task: Promise<void>) =>
    task.then(
      () => {
        setProblem(undefined);
        setGameVersion((version) => version + 1);
        reload();
      },
      (reason: unknown) => setProblem(reason instanceof Error ? reason.message : String(reason)),
    );

  // The decks you've played or revised, for the scope.
  const decks = new Map<string, string>();
  for (const game of data?.games ?? []) {
    const seat = yourSeat(game);
    if (seat?.deck_id) decks.set(seat.deck_id, seat.deck_name ?? 'Deck');
  }
  for (const revision of data?.revisions ?? []) decks.set(revision.deck_id, revision.deck_name);
  if (deckFilter && !decks.has(deckFilter)) decks.set(deckFilter, 'This deck');
  const showFilter = decks.size > 1 || !!deckFilter;
  const deckName = decks.get(deckFilter);
  const scoped = (game: GameSummary) => !deckFilter || yourSeat(game)?.deck_id === deckFilter;
  const shown = useMemo(() => (data?.games ?? []).filter(scoped), [data, deckFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  const played = shown.filter((game) => yourSeat(game) && game.status !== 'abandoned');
  const record = gameRecord(played.map(yourOutcome));

  const numbers = useMemo(() => (data?.revisions ?? []).filter((revision) => revision.deck_id === deckFilter).map((revision) => revision.number).sort((a, b) => a - b), [data, deckFilter]);
  const current = numbers[numbers.length - 1];
  const viewed = rev ? Number(rev) : current;
  const against = compare ? Number(compare) : undefined;
  const select = (next: { rev?: string; compare?: string }) => router.setParams({ rev: next.rev, compare: next.compare, game: undefined });
  const listFor = (number: number | undefined) => lists?.find((entry) => entry.number === number)?.list ?? undefined;
  const deck = listFor(current)?.deck;
  const deckArt = useMemo(() => {
    for (const game of played) {
      const seat = yourSeat(game);
      const url = seat?.cover_printing_id ? data?.art.get(seat.cover_printing_id) : undefined;
      if (url) return url;
    }
    return undefined;
  }, [played, data?.art]);
  const identity = useMemo(() => readColorIdentity(deck?.color_identity ?? null), [deck]);

  const deckRevisions = useMemo(() => (data?.revisions ?? []).filter((revision) => revision.deck_id === deckFilter).sort((a, b) => a.number - b.number), [data, deckFilter]);
  const actions = useRevisionActions({
    deckId: deckFilter,
    revisions: deckRevisions,
    number: viewed,
    onDone: () => {
      select({});
      reload();
    },
  });

  // The timeline: games and revisions by time, newest first. A game falls between the revision it was played with and the next one.
  const events = useMemo<Event[]>(() => {
    if (!data) return [];
    const created = new Map(data.revisions.map((revision) => [`${revision.deck_id}:${revision.number}`, Date.parse(revision.created_at)]));
    // A deck's revisions in order. Numbers can skip one that was deleted.
    const order = new Map<string, number[]>();
    for (const revision of data.revisions) order.set(revision.deck_id, [...(order.get(revision.deck_id) ?? []), revision.number].sort((a, b) => a - b));
    const beside = (deckId: string, number: number, step: 1 | -1) => {
      const mine = order.get(deckId) ?? [];
      return mine[mine.indexOf(number) + step];
    };
    const result: Event[] = [];
    for (const game of shown) {
      const seat = yourSeat(game);
      const base = Date.parse(game.ended_at ?? `${game.played_on}T23:59:59`);
      let time = Number.isNaN(base) ? 0 : base;
      if (seat?.deck_id && seat.revision_number !== null) {
        const from = created.get(`${seat.deck_id}:${seat.revision_number}`);
        const next = created.get(`${seat.deck_id}:${beside(seat.deck_id, seat.revision_number, 1)}`);
        if (from !== undefined) time = Math.max(time, from + 1);
        if (next !== undefined) time = Math.min(time, next - 1);
      }
      result.push({ kind: 'game', key: game.id, time, game });
    }
    for (const revision of data.revisions) {
      const before = beside(revision.deck_id, revision.number, -1);
      if (deckFilter ? revision.deck_id !== deckFilter : before === undefined) continue;
      // Every revision shows, also one from an older version of the app where no card changed: what
      // may start a revision is decided where it's made (editDeckList), not here.
      result.push({
        kind: 'revision',
        key: revision.id,
        time: Date.parse(revision.created_at),
        deckId: revision.deck_id,
        deckName: revision.deck_name,
        number: revision.number,
        before,
        date: revision.created_at.slice(0, 10),
        note: revision.note,
        changes: data.changes.get(revision.id),
      });
    }
    return result.sort((a, b) => b.time - a.time);
  }, [data, shown, deckFilter]);

  const sections = useMemo(() => {
    const from = listFor(viewed);
    if (!deckFilter || !from) return [];
    const measure = (list: NonNullable<typeof from>) => measureRevision(list.entries.map(toDeckCard), identity, roleIndex, defineRoles);
    const first = measure(from);
    const to = against !== undefined ? listFor(against) : undefined;
    return (to ? compareMeasures(first, measure(to)) : compareMeasures(first, first, true)).filter((block) => block.section !== 'Bracket');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists, viewed, against, identity, roleIndex, defineRoles, deckFilter]);
  const gameChangers = (number: number | undefined) =>
    listFor(number)?.entries.filter((entry) => entry.section === 'main' && entry.card?.gameChanger).reduce((total, entry) => total + entry.quantity, 0) ?? 0;

  const logPath = deckFilter ? `/games/log?deck=${deckFilter}` : '/games/log';
  // On iPhone Duo Log game is the prominent button in the side bar, with the icon Notes uses to write a note.
  useToolbarActions(
    isNativeChrome ? [{ key: 'log', label: 'Log game', Icon: NotebookPen, sfSymbol: 'square.and.pencil', primary: true, onPress: () => router.push(logPath as never) }] : [],
    `log ${deckFilter}`,
  );

  const logButton = !isNativeChrome && <DialogButton label="Log game" icon={NotebookPen} fit onPress={() => router.push(logPath as never)} />;
  // In a narrow column the title and Log game share the first line, and the deck picker gets its own.
  // With no Log game button here (iOS has it in the bar), the picker stays on the title's line, and wraps only if it must.
  const stackHeader = stacked && !!logButton;
  const header = (
    <View style={[styles.header, stackHeader && styles.headerStacked]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        Insights
      </Text>
      {stacked && logButton}
      <View style={[styles.headerActions, stackHeader && styles.headerActionsStacked]}>
        {showFilter && (
          <SelectField
            label="Deck"
            align={stackHeader ? 'fill' : 'right'}
            value={deckFilter}
            options={[{ value: '', label: 'All decks' }, ...[...decks].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }))]}
            onChange={(value) => {
              router.setParams({ deck: value, rev: undefined, compare: undefined, game: undefined });
            }}
          />
        )}
        {!stacked && logButton}
      </View>
    </View>
  );

  const timeline = (
    <View>
      <TipSequence
        id="insights"
        steps={[
          {
            title: 'Insights',
            text: (
              <>
                Every game you play lands here, with deck <Hl>revisions</Hl> in between. Tap a revision to compare it, or a game for its details and notes.
              </>
            ),
            demo: <IconDemo Icon={ChartLine} />,
          },
        ]}
      />
      <PendingGamesBanner />
      {error && <Body muted>Couldn’t load your games: {error}</Body>}
      {problem && <Body muted>{problem}</Body>}
      {data && data.games.length === 0 && (
        <Card>
          <Body>No games yet.</Body>
          <Body muted>
            When a game ends in the tracker, it’s saved here with who played which deck and your notes. Use Log game for a game you played
            without the tracker.
          </Body>
        </Card>
      )}
      {data && !!deckFilter && shown.length === 0 && <Body muted>No games with this deck yet.</Body>}
      {events.map((event, index) => (
        <View key={event.key} style={styles.event}>
          <View style={styles.rail}>
            <View style={[styles.dot, { borderColor: colors.textMuted, backgroundColor: event.kind === 'revision' ? colors.textMuted : colors.background }]} />
            {index < events.length - 1 && <View style={[styles.line, { backgroundColor: colors.border }]} />}
          </View>
          <View style={styles.eventBody}>
            {event.kind === 'game' ? (
              <>
                <SwipeRow
                  onEdit={event.game.status === 'in_progress' || event.game.status === 'paused' ? undefined : () => (isNativeChrome ? router.push(`/games/result?id=${event.game.id}`) : setSwiped({ game: event.game, action: 'result' }))}
                  onDelete={() => setSwiped({ game: event.game, action: 'delete' })}>
                  <GameEvent game={event.game} art={data?.art ?? new Map()} resultIcon={!!deckFilter} stacked={stacked} selected={beside && event.game.id === gameParam} onOpen={() => openGame(event.game.id)} />
                </SwipeRow>
              </>
            ) : deckFilter ? (
              <>
                <Text style={[styles.date, { color: colors.textMuted }]}>{formatPlayedDate(event.date)}</Text>
                <RevisionEvent
                  event={event}
                  selected={event.number === viewed && against === undefined && !gameParam}
                  onSelect={() => select({ rev: event.number === current ? undefined : String(event.number) })}
                  onRemove={
                    event.changes && isEmpty(event.changes) && actions.canDelete(event.number) ? () => actions.askDelete(event.number) : undefined
                  }
                  onCompare={event.before !== undefined && !(event.changes && isEmpty(event.changes)) ? () => select({ rev: String(event.before), compare: String(event.number) }) : undefined}
                />
              </>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  router.setParams({ deck: event.deckId, rev: String(event.before), compare: String(event.number), game: undefined });
                }}
                style={styles.marker}>
                <GitCommitVertical size={15} color={revisionColor} />
                <Text style={[styles.markerText, { color: colors.textMuted }]}>
                  {formatPlayedDate(event.date)} · {event.deckName} revised to v{event.number}
                  {event.changes ? ` · ${describeChanges(event.changes)}` : ''}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      ))}
    </View>
  );

  const deckRecords = useMemo(() => {
    const byDeck = new Map<string, { label: string; wins: number; losses: number }>();
    for (const game of played) {
      const seat = yourSeat(game);
      if (!seat?.deck_id) continue;
      const entry = byDeck.get(seat.deck_id) ?? { label: seat.deck_name ?? 'Deck', wins: 0, losses: 0 };
      const outcome = yourOutcome(game);
      if (outcome === 'win') entry.wins++;
      else if (outcome === 'loss') entry.losses++;
      byDeck.set(seat.deck_id, entry);
    }
    return [...byDeck.values()].sort((a, b) => b.wins + b.losses - (a.wins + a.losses));
  }, [played]);
  const tableRecords = useMemo(() => {
    const bySize = new Map<number, { label: string; wins: number; losses: number }>();
    for (const game of played) {
      const size = game.seats.length;
      const entry = bySize.get(size) ?? { label: `${size} players`, wins: 0, losses: 0 };
      const outcome = yourOutcome(game);
      if (outcome === 'win') entry.wins++;
      else if (outcome === 'loss') entry.losses++;
      bySize.set(size, entry);
    }
    return [...bySize].sort((a, b) => a[0] - b[0]).map(([, entry]) => entry);
  }, [played]);
  // The notes on the revision (or both) being looked at, linking the cards in that list.
  const noted = (data?.revisions ?? [])
    .filter((revision) => revision.deck_id === deckFilter && (revision.number === viewed || revision.number === against))
    .sort((a, b) => b.number - a.number);
  const comparing = against !== undefined && !!listFor(viewed) && !!listFor(against);
  const cardChanges = useCardChanges({
    deckId: deckFilter,
    from: listFor(viewed)?.entries ?? noEntries,
    to: comparing ? listFor(against)!.entries : undefined,
    toLabel: `v${against}`,
    revisions: deckRevisions,
    fromNumber: viewed,
    toNumber: against,
    games: shown,
    onOpenGame: openGame,
    onChanged: reloadLists,
  });
  // The newer revision on top, like the timeline.
  const revisionRecordRows = [viewed, against].sort((a, b) => (b ?? 0) - (a ?? 0)).flatMap((number) => {
    if (number === undefined) return [];
    const wins = played.filter((game) => yourSeat(game)?.revision_number === number && yourOutcome(game) === 'win').length;
    const losses = played.filter((game) => yourSeat(game)?.revision_number === number && yourOutcome(game) === 'loss').length;
    return [{ label: `v${number}`, wins, losses }];
  });

  const widgets = deckFilter ? (
    <View style={styles.widgets}>
      <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.deckHead}>
          {deckArt ? <ArtImage source={{ uri: deckArt }} style={styles.deckArt} contentFit="cover" cachePolicy="memory-disk" /> : null}
          <View style={styles.deckHeadText}>
            <Text numberOfLines={2} style={[styles.deckTitle, { color: colors.text }]}>
              {deckName}
            </Text>
            <View style={styles.deckBadges}>
              <ManaPips identity={identity} />
              {!!deck?.bracket_level && <Text style={[styles.meta, { color: colors.textMuted }]}>Bracket {deck.bracket_level}</Text>}
            </View>
          </View>
        </View>
        <Text style={[styles.panelTitle, { color: colors.text }]}>
          {against !== undefined ? `Comparing v${viewed} → v${against}` : viewed === current ? `Current list (v${viewed})` : `Revision v${viewed}`}
        </Text>
        <View style={styles.chips}>
          {[...numbers].reverse().map((number) => (
            <Chip key={number} label={`v${number}`} selected={number === viewed} onPress={() => select({ rev: number === current ? undefined : String(number) })} />
          ))}
        </View>
        <View style={styles.chips}>
          {against === undefined && numbers.length > 1 && (
            <Chip
              label="Compare to previous"
              icon={ArrowLeftRight}
              onPress={() => {
                const before = numbers[numbers.indexOf(viewed ?? -1) - 1];
                if (before !== undefined && viewed !== undefined) select({ rev: String(before), compare: String(viewed) });
              }}
            />
          )}
          {against !== undefined && <Chip label="Stop comparing" onPress={() => select({ rev: rev ? String(against) : undefined })} />}
          {viewed !== undefined && against === undefined && <Chip label="See cards" onPress={() => router.push(`/decks/${deckFilter}/revision?n=${viewed}`)} />}
          <Chip label="Open deck" onPress={() => router.push(`/decks/${deckFilter}`)} />
          {against === undefined && actions.chips}
        </View>
        {against !== undefined && gameChangers(viewed) !== gameChangers(against) && (
          <Text style={{ color: gameChangers(against) > gameChangers(viewed) ? winColor : lossColor, fontWeight: '600' }}>
            Game Changers {gameChangers(viewed)} → {gameChangers(against)}
          </Text>
        )}
        {noted.map((revision) => (
          <RevisionNote key={`${revision.id}:${revision.note ?? ''}`} revision={revision} cards={noteCardsOf(listFor(revision.number)?.entries ?? noEntries)} onOpenCard={cardChanges.openNoted} onSaved={reload} />
        ))}
      </View>
      {cardChanges.list}
      <RecordBars rows={revisionRecordRows} />
      <StatWidgets sections={sections} />
    </View>
  ) : (
    <View style={styles.widgets}>
      {record.played > 0 && <Summary record={record} played={played} art={data?.art} />}
      {deckRecords.length > 0 && <RecordBars title="By deck" rows={deckRecords} labelWidth={available - (beside ? timelineWidth : 0) >= 500 ? 170 : 110} />}
      {tableRecords.length > 0 && <RecordBars title="By table size" rows={tableRecords} labelWidth={88} />}
    </View>
  );

  const top = (isNativeChrome ? 0 : inset) + spacing.sm;
  return (
    <PageSafeArea edges={pageEdges()} style={[styles.fill, { backgroundColor: colors.background }]}>
      <View style={styles.fill} onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}>
        {beside ? (
          <View style={styles.row}>
            <ScrollView style={{ width: timelineWidth, flexGrow: 0, flexShrink: 0 }} contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined} contentContainerStyle={[styles.scroll, { paddingTop: top }]}>
              {header}
              {timeline}
              <BottomInset />
            </ScrollView>
            <ScrollView
              {...keyboardScroll}
              // Each game, and the widgets, start at the top.
              key={gameParam ?? 'widgets'}
              style={{ flex: 1, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}
              contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined}
              contentContainerStyle={[styles.scroll, { paddingTop: top }]}>
              {gameParam ? <GameView id={gameParam} beside version={gameVersion} onClose={closeGame} onChanged={reload} onDeleted={() => (closeGame(), reload())} /> : widgets}
              <BottomInset />
            </ScrollView>
          </View>
        ) : (
          <ScrollView style={styles.fill} contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined} contentContainerStyle={[styles.scroll, { paddingTop: top }]}>
            {header}
            {timeline}
            {widgets}
            <BottomInset />
          </ScrollView>
        )}
      </View>
      {cardChanges.overlay}
      {actions.dialogs}
      {swiped?.action === 'result' && (
        <ResultDialog
          names={Array.from({ length: swiped.game.seat_count ?? 4 }, (_, seat) => swiped.game.seats.find((entry) => entry.seat === seat)?.player_name ?? `Seat ${seat + 1}`)}
          current={endingOf(swiped.game)}
          onSave={(next) => {
            const { id } = swiped.game;
            setSwiped(undefined);
            void finish(updateGame(db, id, { ending: next }));
          }}
          onClose={() => setSwiped(undefined)}
        />
      )}
      {swiped?.action === 'delete' && (
        <ConfirmDialog
          title="Delete game"
          message="Delete this game, its notes and its replay? Decks’ records won’t count it any more. This can’t be undone."
          confirmLabel="Delete game"
          onConfirm={() => {
            const { id } = swiped.game;
            setSwiped(undefined);
            if (id === gameParam) closeGame();
            void finish(deleteGame(db, id));
          }}
          onClose={() => setSwiped(undefined)}
        />
      )}
    </PageSafeArea>
  );
}

/** How a game ended, as the result dialog starts from it. */
function endingOf(game: GameSummary): GameEnding | undefined {
  if (game.status === 'completed' && game.winner_seat !== null) return { kind: 'win', seat: game.winner_seat };
  if (game.status === 'drawn') return { kind: 'draw' };
  if (game.status === 'abandoned') return { kind: 'abandon' };
  return undefined;
}

/** A game on the timeline: its tile, then which revision was played and your note on it, if any. */
function GameEvent({ game, art, resultIcon, stacked, selected, onOpen }: { game: GameSummary; art: ReadonlyMap<string, string>; resultIcon: boolean; stacked: boolean; selected: boolean; onOpen: () => void }) {
  const colors = usePalette();
  const mine = yourSeat(game);
  const note = mine?.journal?.trim();
  const revision = mine?.deck_id && mine.revision_number ? `Played with v${mine.revision_number}` : undefined;
  return (
    <View style={styles.gameEvent}>
      <GameTile game={game} art={art} resultIcon={resultIcon} stacked={stacked} selected={selected} onPress={onOpen} />
      {(!!revision || !!note) && (
        <View style={styles.gameExtras}>
          {!!revision && <Text style={[styles.cardMeta, { color: colors.textMuted }]}>{revision}</Text>}
          {!!note && (
            <View style={styles.noteRow}>
              <NotebookText size={15} color={colors.textMuted} />
              <Text numberOfLines={stacked ? 6 : 3} style={[styles.noteText, { color: colors.text }]}>
                {note}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function isEmpty({ cardsIn, cardsOut, commander }: Changes) {
  return cardsIn + cardsOut === 0 && !commander;
}

/**
 * A revision in a few words. A finished Commander deck stays at 100 cards, so what goes in replaces
 * what comes out: "3 cards swapped". Only a list that grew or shrank says "added" or "removed".
 */
function describeChanges(changes: Changes) {
  const back = changes.backTo === undefined ? '' : `back to v${changes.backTo}`;
  if (isEmpty(changes)) return 'no card changes';
  const swapped = Math.min(changes.cardsIn, changes.cardsOut);
  const added = changes.cardsIn - swapped;
  const removed = changes.cardsOut - swapped;
  const parts = [
    { count: swapped, what: 'swapped' },
    { count: added, what: 'added' },
    { count: removed, what: 'removed' },
  ].filter((part) => part.count > 0);
  // "cards" once: "2 cards swapped, 1 added".
  const cards = parts.map(({ count, what }, index) => (index === 0 ? `${count} ${count === 1 ? 'card' : 'cards'} ${what}` : `${count} ${what}`)).join(', ');
  return [back, changes.commander ? 'new commander' : '', cards].filter(Boolean).join(' · ');
}

function RevisionEvent({
  event,
  selected,
  onSelect,
  onCompare,
  onRemove,
}: {
  event: Extract<Event, { kind: 'revision' }>;
  selected: boolean;
  onSelect: () => void;
  onCompare?: () => void;
  /** Deletes it, offered here when no card changed in it. */
  onRemove?: () => void;
}) {
  const colors = usePalette();
  const changes = event.changes;
  return (
    <View style={[styles.card, styles.revisionCard, { backgroundColor: colors.surface, borderColor: selected ? colors.tint : colors.border, borderLeftColor: revisionColor }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Revision ${event.number}`} onPress={onSelect} style={styles.cardTop}>
        <GitCommitVertical size={18} color={revisionColor} />
        <Text style={[styles.cardTitle, { color: revisionColor }]}>Revision v{event.number}</Text>
        {changes && <Text style={[styles.cardMeta, { color: colors.textMuted }]}>{describeChanges(changes)}</Text>}
      </Pressable>
      {!!event.note && (
        <View style={styles.noteRow}>
          <NotebookText size={15} color={colors.textMuted} />
          <Text numberOfLines={6} style={[styles.noteText, { color: colors.text }]}>
            {event.note}
          </Text>
        </View>
      )}
      {onRemove && (
        <View style={styles.chips}>
          <Chip label={`Delete v${event.number}`} icon={Trash2} onPress={onRemove} />
        </View>
      )}
      {onCompare && (
        <View style={styles.chips}>
          <Chip label={`Compare with v${event.before}`} icon={ArrowLeftRight} onPress={onCompare} />
        </View>
      )}
    </View>
  );
}

/** Your record across the games shown, and the deck you've won the most with. */
function Summary({ record, played, art }: { record: ReturnType<typeof gameRecord>; played: readonly GameSummary[]; art?: Map<string, string> }) {
  const colors = usePalette();
  const router = useRouter();
  const top = topDeck(played);
  return (
    <Card>
      <View style={styles.summary}>
        <View style={styles.recordSide}>
          <View style={styles.record}>
            <Stat Icon={ChessKnight} count={record.played} label="played" color={colors.text} />
            <Stat Icon={Trophy} count={record.wins} label="won" color={winColor} />
            <Stat Icon={Swords} count={record.losses} label="lost" color={lossColor} />
            {record.other > 0 && <Stat Icon={Handshake} count={record.other} label="drawn" color={colors.textMuted} />}
          </View>
          <Body muted>{describeWinRate(record)}</Body>
        </View>
        {top && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Top deck: ${top.name}, ${top.wins} ${top.wins === 1 ? 'win' : 'wins'}. Open deck`}
            onPress={() => router.push(`/decks/${top.deckId}`)}
            style={({ pressed }) => [styles.topDeck, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }, pressed && styles.pressed]}>
            {top.cover && art?.get(top.cover) ? (
              <ArtImage source={{ uri: art.get(top.cover) }} style={styles.topArt} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.topArt, styles.noArt]}>
                <Layers size={28} color={colors.textMuted} />
              </View>
            )}
            <View style={styles.topText}>
              <Text style={[styles.topLabel, { color: colors.textMuted }]}>Top deck</Text>
              <Text numberOfLines={2} style={[styles.topName, { color: colors.text }]}>
                {top.name}
              </Text>
              <Text style={[styles.topWins, { color: winColor }]}>
                {top.wins} {top.wins === 1 ? 'win' : 'wins'}
              </Text>
            </View>
          </Pressable>
        )}
      </View>
    </Card>
  );
}

/** One number in your record, with its icon above it. */
function Stat({ Icon, count, label, color }: { Icon: LucideIcon; count: number; label: string; color: string }) {
  const colors = usePalette();
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${count} ${label}`}>
      <View style={styles.statIcon}>
        <Icon size={24} color={color} />
      </View>
      <Text style={[styles.count, { color }]}>{count}</Text>
      <Text style={[styles.statLabel, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

/** The deck you've won the most games with; ties go to the better win rate, then the more recent win. */
function topDeck(games: readonly GameSummary[]) {
  const decks = new Map<string, { deckId: string; name: string; cover: string | null; wins: number; played: number; lastWin: string }>();
  for (const game of games) {
    const seat = yourSeat(game);
    if (!seat?.deck_id) continue;
    const entry = decks.get(seat.deck_id) ?? { deckId: seat.deck_id, name: seat.deck_name ?? 'Deck', cover: seat.cover_printing_id, wins: 0, played: 0, lastWin: '' };
    entry.played++;
    if (yourOutcome(game) === 'win') {
      entry.wins++;
      if (game.played_on > entry.lastWin) entry.lastWin = game.played_on;
    }
    decks.set(seat.deck_id, entry);
  }
  const ranked = [...decks.values()]
    .filter((deck) => deck.wins > 0)
    .sort((a, b) => b.wins - a.wins || b.wins / b.played - a.wins / a.played || b.lastWin.localeCompare(a.lastWin));
  return ranked[0];
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  scroll: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm, zIndex: 10 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginLeft: 'auto' },
  headerStacked: { justifyContent: 'space-between', columnGap: spacing.sm },
  headerActionsStacked: { width: '100%', marginLeft: 0, zIndex: 10 },
  title: { fontSize: 32, fontWeight: '700' },
  meta: { fontSize: 16, fontWeight: '500' },
  event: { flexDirection: 'row', gap: spacing.md },
  rail: { width: 16, alignItems: 'center', paddingTop: 4 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  line: { flex: 1, width: 2, marginTop: 2 },
  eventBody: { flex: 1, minWidth: 0, gap: 4, paddingBottom: spacing.md },
  date: { fontSize: 13, fontWeight: '600' },
  marker: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  markerText: { flex: 1, fontSize: 13 },
  card: { flexDirection: 'row', gap: spacing.sm, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderLeftWidth: 4, padding: spacing.sm + 2 },
  revisionCard: { flexDirection: 'column' },
  cardText: { flex: 1, minWidth: 0, gap: 4 },
  gameEvent: { gap: 4 },
  gameExtras: { gap: 4, paddingHorizontal: spacing.sm, paddingBottom: 4 },
  noteRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  noteText: { flex: 1, fontSize: 14 },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.75 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardMeta: { fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // On a big screen the stats stop growing and sit in the middle of their side.
  widgets: { gap: spacing.md, width: '100%', maxWidth: 860, alignSelf: 'center' },
  panel: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.sm },
  panelTitle: { fontSize: 18, fontWeight: '700' },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  recordSide: { gap: spacing.sm, flexGrow: 0, flexShrink: 0, alignItems: 'center' },
  record: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm },
  stat: { alignItems: 'center', minWidth: 56 },
  statIcon: { height: 26, justifyContent: 'center' },
  count: { fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 14 },
  topDeck: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 200,
    minWidth: 180,
    maxWidth: '100%',
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  deckHead: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  deckArt: { width: 96, height: 70, borderRadius: radius.sm },
  deckHeadText: { flex: 1, gap: 6, minWidth: 0 },
  deckTitle: { fontSize: 20, fontWeight: '700' },
  deckBadges: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  topArt: { width: 96, height: 70, borderRadius: radius.sm },
  topText: { flex: 1, gap: 2 },
  topLabel: { fontSize: 13, fontWeight: '600' },
  topName: { fontSize: 17, fontWeight: '700' },
  topWins: { fontSize: 14, fontWeight: '600' },
});
