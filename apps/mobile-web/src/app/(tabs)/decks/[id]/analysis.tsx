import { type SqlDatabase, deckGameRecord, listGames, listRevisions } from '@cluestone/db';
import { diffRevisions, mainCount } from '@cluestone/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeftRight, ChevronLeft, Flag, GitCommitVertical, Handshake, NotebookText, Swords, Trophy } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { toDeckCard } from '@/components/deck/deck-cards';
import { RecordBars, StatWidgets } from '@/components/deck/revision-charts';
import { Chip } from '@/components/games/chip';
import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { Body } from '@/components/screen';
import { useToolbarBack } from '@/components/toolbar-actions';
import { useToolbarInset } from '@/components/toolbar-inset';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { useCardRoleIndex } from '@/data/card-roles';
import { useDatabase } from '@/data/database';
import { loadDeckList } from '@/data/deck-list';
import { describeLength, formatPlayedDate, lossColor, winColor, yourOutcome } from '@/data/games';
import { compareMeasures, measureRevision } from '@/data/revision-compare';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Room needed for the widgets to sit beside the timeline: iPhone Duo open, iPad, desktop. */
const sidebarFrom = 600;
const sidebarWidth = 380;

type Event =
  | { kind: 'game'; key: string; game: Awaited<ReturnType<typeof listGames>>[number]; revision: number }
  | { kind: 'revision'; key: string; number: number; date: string; added: number; removed: number; changed: number };

async function loadAnalysis(db: SqlDatabase, deckId: string) {
  const revisions = await listRevisions(db, deckId);
  const [lists, record, games] = await Promise.all([
    Promise.all(revisions.map((revision) => loadDeckList(db, deckId, revision.number))),
    deckGameRecord(db, deckId),
    listGames(db, { deckId }),
  ]);
  return { revisions, lists, records: record.revisions, games };
}

/**
 * A deck's analysis: its history as a timeline (newest first: games, revisions, notes) with the stats
 * widgets in a sidebar, or below on a phone. The widgets show the current list, one revision picked
 * from the timeline, or the difference between two revisions (green and red tips on the bars).
 */
export default function AnalysisScreen() {
  const { id, rev, compare } = useLocalSearchParams<{ id: string; rev?: string; compare?: string }>();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const inset = useToolbarInset();
  const roleIndex = useCardRoleIndex();
  const { width } = useWindowDimensions();
  const beside = width >= sidebarFrom;
  const { data, error } = useQuery(() => loadAnalysis(db, id), id);

  const numbers = useMemo(() => data?.revisions.map((revision) => revision.number) ?? [], [data]);
  const current = numbers[numbers.length - 1];
  const viewed = rev ? Number(rev) : current;
  const against = compare ? Number(compare) : undefined;
  const listFor = (number: number | undefined) => data?.lists[numbers.indexOf(number ?? -1)] ?? undefined;
  const deck = data?.lists[0]?.deck;
  const identity = useMemo(() => readColorIdentity(deck?.color_identity ?? null), [deck]);
  const select = (next: { rev?: string; compare?: string }) => router.setParams({ rev: next.rev, compare: next.compare });

  const events = useMemo<Event[]>(() => {
    if (!data) return [];
    const result: Event[] = [];
    for (const revision of [...data.revisions].reverse()) {
      const games = data.games
        .filter((game) => game.seats.find((seat) => seat.deck_id === id && seat.player_kind === 'self')?.revision_number === revision.number)
        .sort((a, b) => b.played_on.localeCompare(a.played_on) || (b.ended_at ?? b.created_at).localeCompare(a.ended_at ?? a.created_at));
      for (const game of games) result.push({ kind: 'game', key: game.id, game, revision: revision.number });
      const index = numbers.indexOf(revision.number);
      const before = data.lists[index - 1];
      const here = data.lists[index];
      const diff =
        before && here
          ? diffRevisions(
              before.entries.filter((entry) => entry.section === 'main' && entry.card).map((entry) => ({ key: entry.card!.oracleId, name: entry.card!.name, quantity: entry.quantity })),
              here.entries.filter((entry) => entry.section === 'main' && entry.card).map((entry) => ({ key: entry.card!.oracleId, name: entry.card!.name, quantity: entry.quantity })),
            )
          : undefined;
      result.push({
        kind: 'revision',
        key: revision.id,
        number: revision.number,
        date: revision.created_at.slice(0, 10),
        added: diff?.added.length ?? 0,
        removed: diff?.removed.length ?? 0,
        changed: diff?.changed.length ?? 0,
      });
    }
    return result;
  }, [data, id, numbers]);

  const sections = useMemo(() => {
    const from = listFor(viewed);
    if (!from) return [];
    const measure = (list: NonNullable<typeof from>) => measureRevision(list.entries.map(toDeckCard), identity, roleIndex);
    const first = measure(from);
    const to = against !== undefined ? listFor(against) : undefined;
    // On its own a revision's widgets show every stat; compared, only what changed (the curve always).
    return (to ? compareMeasures(first, measure(to)) : compareMeasures(first, first, true)).filter((block) => block.section !== 'Bracket');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, viewed, against, identity, roleIndex]);

  const gameChangers = (number: number | undefined) => {
    const list = listFor(number);
    return list ? list.entries.filter((entry) => entry.section === 'main' && entry.card?.gameChanger).reduce((total, entry) => total + entry.quantity, 0) : 0;
  };
  const recordRows = [viewed, ...(against !== undefined ? [against] : [])].flatMap((number) =>
    number === undefined ? [] : [{ label: `v${number}`, wins: data?.records.find((entry) => entry.number === number)?.record.wins ?? 0, losses: data?.records.find((entry) => entry.number === number)?.record.losses ?? 0 }],
  );
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/decks/${id}`));
  useToolbarBack(isNativeChrome ? { label: 'Back to deck', onPress: back } : undefined);

  const widgets = (
    <View style={styles.widgets}>
      <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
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
          {against !== undefined && viewed !== undefined && (
            <Chip label="See card changes" onPress={() => router.push(`/decks/${id}/revision?n=${viewed}&compare=${against}`)} />
          )}
        </View>
        {against !== undefined && gameChangers(viewed) !== gameChangers(against) && (
          <Text style={{ color: gameChangers(against) > gameChangers(viewed) ? winColor : lossColor, fontWeight: '600' }}>
            Game Changers {gameChangers(viewed)} → {gameChangers(against)}
          </Text>
        )}
      </View>
      <RecordBars rows={recordRows} />
      <StatWidgets sections={sections} />
    </View>
  );

  const timeline = (
    <View style={styles.timeline}>
      {data && events.length === 0 && <Body muted>Nothing has happened with this deck yet. Log a game to start its timeline.</Body>}
      {events.map((event, index) => (
        <View key={event.key} style={styles.event}>
          <View style={styles.rail}>
            <View style={[styles.dot, { borderColor: colors.textMuted, backgroundColor: event.kind === 'revision' ? colors.textMuted : colors.background }]} />
            {index < events.length - 1 && <View style={[styles.line, { backgroundColor: colors.border }]} />}
          </View>
          <View style={styles.eventBody}>
            <Text style={[styles.date, { color: colors.textMuted }]}>{formatPlayedDate(event.kind === 'game' ? event.game.played_on : event.date)}</Text>
            {event.kind === 'game' ? (
              <GameEvent event={event} deckId={id} onOpen={() => router.push(`/games/${event.game.id}`)} />
            ) : (
              <RevisionEvent
                event={event}
                selected={event.number === viewed && against === undefined}
                onSelect={() => select({ rev: event.number === current ? undefined : String(event.number) })}
                onCompare={event.number > 1 ? () => select({ rev: String(event.number - 1), compare: String(event.number) }) : undefined}
              />
            )}
          </View>
        </View>
      ))}
    </View>
  );

  const header = (
    <View style={styles.header}>
      {!isNativeChrome && (
        <Pressable accessibilityRole="button" accessibilityLabel="Back to deck" onPress={back} hitSlop={8}>
          <ChevronLeft size={26} color={colors.text} />
        </Pressable>
      )}
      {deck && (
        <>
          <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
            {deck.name} · Analysis
          </Text>
          <ManaPips identity={identity} />
          {!!deck.bracket_level && <Text style={[styles.meta, { color: colors.textMuted }]}>Bracket {deck.bracket_level}</Text>}
          <Text style={[styles.meta, { color: colors.textMuted }]}>{mainCount((listFor(viewed)?.entries ?? []).map(toDeckCard))} cards</Text>
        </>
      )}
    </View>
  );

  const top = (isNativeChrome ? 0 : inset) + spacing.sm;
  return (
    <PageSafeArea edges={pageEdges()} style={[styles.fill, { backgroundColor: colors.background }]}>
      {beside ? (
        <View style={styles.row}>
          <ScrollView style={styles.fill} contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined} contentContainerStyle={[styles.scroll, { paddingTop: top }]}>
            {header}
            {error && <Body muted>Couldn’t load the analysis: {error}</Body>}
            {timeline}
            <BottomInset />
          </ScrollView>
          <ScrollView
            style={{ width: sidebarWidth, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}
            contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined}
            contentContainerStyle={[styles.scroll, { paddingTop: top }]}>
            {widgets}
            <BottomInset />
          </ScrollView>
        </View>
      ) : (
        <ScrollView style={styles.fill} contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined} contentContainerStyle={[styles.scroll, { paddingTop: top }]}>
          {header}
          {error && <Body muted>Couldn’t load the analysis: {error}</Body>}
          {timeline}
          {widgets}
          <BottomInset />
        </ScrollView>
      )}
    </PageSafeArea>
  );
}

function GameEvent({ event, deckId, onOpen }: { event: Extract<Event, { kind: 'game' }>; deckId: string; onOpen: () => void }) {
  const colors = usePalette();
  const game = event.game;
  const outcome = yourOutcome(game);
  const result =
    outcome === 'win'
      ? { label: 'Won', Icon: Trophy, color: winColor }
      : outcome === 'loss'
        ? { label: 'Lost', Icon: Swords, color: lossColor }
        : game.status === 'drawn'
          ? { label: 'Draw', Icon: Handshake, color: colors.textMuted }
          : { label: 'Abandoned', Icon: Flag, color: colors.textMuted };
  const mine = game.seats.find((seat) => seat.deck_id === deckId && seat.player_kind === 'self');
  const opponents = game.seats.filter((seat) => seat !== mine).map((seat) => seat.player_name);
  const note = mine?.journal?.trim();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${result.label}. ${formatPlayedDate(game.played_on)}`}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: result.color }, pressed && styles.pressed]}>
      <View style={styles.cardTop}>
        <result.Icon size={18} color={result.color} />
        <Text style={[styles.cardTitle, { color: result.color }]}>{result.label}</Text>
        <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
          {[describeLength(game), `${game.seats.length} players`, `v${event.revision}`].filter(Boolean).join(' · ')}
        </Text>
        {!!note && <NotebookText size={15} color={colors.textMuted} />}
      </View>
      {opponents.length > 0 && (
        <Text numberOfLines={2} style={[styles.cardMeta, { color: colors.textMuted }]}>
          Against {opponents.join(', ')}
        </Text>
      )}
      {!!note && (
        <Text numberOfLines={3} style={{ color: colors.text, fontSize: 14 }}>
          {note}
        </Text>
      )}
    </Pressable>
  );
}

function RevisionEvent({
  event,
  selected,
  onSelect,
  onCompare,
}: {
  event: Extract<Event, { kind: 'revision' }>;
  selected: boolean;
  onSelect: () => void;
  onCompare?: () => void;
}) {
  const colors = usePalette();
  const swaps = event.added + event.removed + event.changed;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: selected ? colors.tint : colors.border, borderLeftColor: '#d9b92e' }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Revision ${event.number}`} onPress={onSelect} style={styles.cardTop}>
        <GitCommitVertical size={18} color="#d9b92e" />
        <Text style={[styles.cardTitle, { color: '#d9b92e' }]}>{event.number === 1 ? 'Deck created · v1' : `Revision v${event.number}`}</Text>
        {event.number > 1 && (
          <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
            {swaps === 0 ? 'no card changes' : `+${event.added} −${event.removed}${event.changed ? ` ±${event.changed}` : ''} cards`}
          </Text>
        )}
      </Pressable>
      {onCompare && (
        <View style={styles.chips}>
          <Chip label={`Compare with v${event.number - 1}`} icon={ArrowLeftRight} onPress={onCompare} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  scroll: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm },
  title: { fontSize: 26, fontWeight: '700' },
  meta: { fontSize: 16, fontWeight: '500' },
  timeline: { gap: 0 },
  event: { flexDirection: 'row', gap: spacing.md },
  rail: { width: 16, alignItems: 'center', paddingTop: 4 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  line: { flex: 1, width: 2, marginTop: 2 },
  eventBody: { flex: 1, minWidth: 0, gap: 4, paddingBottom: spacing.md },
  date: { fontSize: 13, fontWeight: '600' },
  card: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderLeftWidth: 4, padding: spacing.sm + 2, gap: 6 },
  pressed: { opacity: 0.75 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardMeta: { fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  widgets: { gap: spacing.md },
  panel: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.sm },
  panelTitle: { fontSize: 18, fontWeight: '700' },
});
