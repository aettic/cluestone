import { type GameSummary, deleteGame, listGames, updateGame } from '@cluestone/db';
import { type GameEnding, gameRecord } from '@cluestone/domain';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { ChessKnight, Handshake, Layers, type LucideIcon, NotebookPen, Swords, Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ConfirmDialog, DialogButton } from '@/components/dialog';
import { ResultDialog } from '@/components/games/result-dialog';
import { SelectField } from '@/components/select-field';
import { SwipeRow } from '@/components/games/swipe-row';
import { useToolbarActions } from '@/components/toolbar-actions';
import { isNativeChrome } from '@/components/use-small-screen';
import { GameTile } from '@/components/games/game-tile';
import { Body, Card, Screen } from '@/components/screen';
import { describeWinRate, loadSeatArt, lossColor, winColor, yourOutcome, yourSeat } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * The game history: your record, then every ended game, newest first. Games
 * come from the tracker when they end, or from Log game for a game played
 * without it.
 */
export default function GamesScreen() {
  const db = useDatabase();
  const router = useRouter();
  // From a deck's All games button: only that deck's games.
  const { deck: deckParam } = useLocalSearchParams<{ deck?: string }>();
  const [deckChoice, setDeckChoice] = useState<string>();
  const deckFilter = deckChoice ?? deckParam ?? '';
  const colors = usePalette();
  const { data, error, reload } = useQuery(async () => {
    const games = await listGames(db);
    return { games, art: await loadSeatArt(db, games) };
  }, 'games');
  // The game a swipe action is for, and which one.
  const [swiped, setSwiped] = useState<{ game: GameSummary; action: 'result' | 'delete' }>();
  const [problem, setProblem] = useState<string>();
  const finish = (task: Promise<void>) =>
    task.then(
      () => {
        setProblem(undefined);
        reload();
      },
      (reason: unknown) => setProblem(reason instanceof Error ? reason.message : String(reason)),
    );
  // The decks you've played, for the filter, by name.
  const decks = new Map<string, string>();
  for (const game of data?.games ?? []) {
    const seat = yourSeat(game);
    if (seat?.deck_id) decks.set(seat.deck_id, seat.deck_name ?? 'Deck');
  }
  if (deckFilter && !decks.has(deckFilter)) decks.set(deckFilter, 'This deck');
  const showFilter = decks.size > 1 || !!deckFilter;
  const shown = deckFilter ? (data?.games.filter((game) => yourSeat(game)?.deck_id === deckFilter) ?? []) : (data?.games ?? []);
  const played = shown.filter((game) => yourSeat(game) && game.status !== 'abandoned');
  const record = gameRecord(played.map(yourOutcome));
  const top = topDeck(played);
  // On iPhone Duo Log game is the prominent button in the side bar, with the icon Notes uses to write a note.
  useToolbarActions(
    isNativeChrome ? [{ key: 'log', label: 'Log game', Icon: NotebookPen, sfSymbol: 'square.and.pencil', primary: true, onPress: () => router.push('/games/log') }] : [],
    'log',
  );

  return (
    <Screen
      title="Games"
      titleAction={
        showFilter || !isNativeChrome ? (
          <View style={styles.titleActions}>
            {showFilter && (
              <SelectField
                label="Deck"
                align="right"
                value={deckFilter}
                options={[{ value: '', label: 'All decks' }, ...[...decks].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }))]}
                onChange={setDeckChoice}
              />
            )}
            {!isNativeChrome && <DialogButton label="Log game" icon={NotebookPen} fit onPress={() => router.push('/games/log')} />}
          </View>
        ) : undefined
      }>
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
      {data && deckFilter && shown.length === 0 && <Body muted>No games with this deck yet.</Body>}
      {record.played > 0 && (
        <Card>
          <View style={styles.summary}>
            <View
              style={styles.recordSide}>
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
                {top.cover && data?.art.get(top.cover) ? (
                  <Image source={{ uri: data.art.get(top.cover) }} style={styles.topArt} contentFit="cover" cachePolicy="memory-disk" />
                ) : (
                  <View style={[styles.topArt, styles.noArt]}>
                    <Layers size={28} color={colors.textMuted} />
                  </View>
                )}
                <View style={styles.topText}>
                  <Text style={[styles.topLabel, { color: colors.textMuted }]}>Top deck</Text>
                  <Text numberOfLines={1} style={[styles.topName, { color: colors.text }]}>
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
      )}
      <View style={styles.list}>
        {data && shown.map((game) => (
          <SwipeRow key={game.id} onEdit={game.status === 'in_progress' || game.status === 'paused' ? undefined : () => (isNativeChrome ? router.push(`/games/result?id=${game.id}`) : setSwiped({ game, action: 'result' }))} onDelete={() => setSwiped({ game, action: 'delete' })}>
            <GameTile game={game} art={data.art} onPress={() => router.push(`/games/${game.id}`)} />
          </SwipeRow>
        ))}
      </View>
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
            void finish(deleteGame(db, id));
          }}
          onClose={() => setSwiped(undefined)}
        />
      )}
    </Screen>
  );
}

/** How a game ended, as the result dialog starts from it. */
function endingOf(game: GameSummary): GameEnding | undefined {
  if (game.status === 'completed' && game.winner_seat !== null) return { kind: 'win', seat: game.winner_seat };
  if (game.status === 'drawn') return { kind: 'draw' };
  if (game.status === 'abandoned') return { kind: 'abandon' };
  return undefined;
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
  // The deck filter sits at the right of the title line, next to Log game where that is a page button.
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // Wrapping does the aligning, with no measuring: the Top deck box grows to fill what's left of its line, so on one line the record sits at the
  // left and Top deck fills out to the right; once Top deck drops to a line of its own, the record is alone on its line and centers.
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
    flexBasis: 300,
    minWidth: 220,
    maxWidth: '100%',
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  topArt: { width: 96, height: 70, borderRadius: radius.sm },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  topText: { flex: 1, gap: 2 },
  topLabel: { fontSize: 13, fontWeight: '600' },
  topName: { fontSize: 17, fontWeight: '700' },
  topWins: { fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.75 },
  list: { gap: spacing.sm },
});
