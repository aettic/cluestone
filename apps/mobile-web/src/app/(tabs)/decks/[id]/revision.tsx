import { deckGameRecord, listGames, listRevisions } from '@cluestone/db';
import { mainCount } from '@cluestone/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeftRight, ChevronLeft, Download } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { noteCardsOf, useCardChanges } from '@/components/deck/card-changes';
import { CardProblems, DeckCards, groupEntries, toDeckCard, tokenGroups } from '@/components/deck/deck-cards';
import { type CardFilter, FilterDialog, isFiltering, matchesFilter, noFilter } from '@/components/deck/deck-dialogs';
import { ExportDialog } from '@/components/deck/deck-text-dialogs';
import { ListControls } from '@/components/deck/list-controls';
import { RecordBars, StatWidgets } from '@/components/deck/revision-charts';
import { useRevisionActions } from '@/components/deck/revision-actions';
import { RevisionNote } from '@/components/deck/revision-note';
import { Chip } from '@/components/games/chip';
import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { Body, Card } from '@/components/screen';
import { useToolbarBack } from '@/components/toolbar-actions';
import { useToolbarInset } from '@/components/toolbar-inset';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { useCardRoles } from '@/components/card-roles';
import { useCardRoleIndex } from '@/data/card-roles';
import { useDatabase } from '@/data/database';
import { loadDeckList } from '@/data/deck-list';
import { lossColor, winColor } from '@/data/games';
import { compareMeasures, measureRevision } from '@/data/revision-compare';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const noRevisions: { id: string; number: number }[] = [];

/**
 * A snapshot of one revision of a deck's card list (list view), or, with `compare`, what changed
 * between it and another revision. `n` is the revision number; `compare` is another number or "current".
 */
export default function RevisionScreen() {
  // `card`: an entry to open, as from a game's note naming a card that has left the deck since.
  const { id, n, compare, card: linked } = useLocalSearchParams<{ id: string; n: string; compare?: string; card?: string }>();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const inset = useToolbarInset();
  const roleIndex = useCardRoleIndex();
  const { defineFor } = useCardRoles();
  const defineRoles = useMemo(() => defineFor(id), [defineFor, id]);
  const number = Number(n);
  const { data, error, reload } = useQuery(async () => {
    const revisions = await listRevisions(db, id);
    const current = revisions[revisions.length - 1]?.number ?? number;
    const against = compare === undefined ? undefined : compare === 'current' ? current : Number(compare);
    const [snapshot, other] = await Promise.all([loadDeckList(db, id, number), against === undefined ? null : loadDeckList(db, id, against)]);
    const record = await deckGameRecord(db, id);
    const games = await listGames(db, { deckId: id });
    return { snapshot, other, against, current, numbers: revisions.map((revision) => revision.number), revisions, records: record.revisions, games };
  }, `${id}-${n}-${compare ?? ''}`);
  const snapshot = data?.snapshot;
  const deck = snapshot?.deck;
  const entries = useMemo(() => snapshot?.entries ?? [], [snapshot]);
  const deckCards = useMemo(() => entries.map(toDeckCard), [entries]);
  const identity = useMemo(() => readColorIdentity(deck?.color_identity ?? null), [deck]);
  const [filter, setFilter] = useState<CardFilter>(noFilter);
  const [filtering, setFiltering] = useState(false);
  const [picking, setPicking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const active = isFiltering(filter);
  const shown = active ? entries.filter((_, index) => matchesFilter(deckCards[index]!, filter, roleIndex, identity)) : entries;
  const mainShown = shown.filter((entry) => entry.section !== 'maybeboard');
  const commanders = mainShown.filter((entry) => entry.commander === 1 && entry.section === 'main');
  const groups = [...groupEntries(mainShown), ...tokenGroups(mainShown)];
  const otherEntries = useMemo(() => data?.other?.entries ?? [], [data]);
  const allMeasures = useMemo(() => {
    if (!data?.other) return undefined;
    const otherCards = otherEntries.map(toDeckCard);
    return compareMeasures(measureRevision(deckCards, identity, roleIndex, defineRoles), measureRevision(otherCards, identity, roleIndex, defineRoles));
  }, [data, otherEntries, deckCards, identity, roleIndex, defineRoles]);
  const bracketChange = allMeasures?.find((block) => block.section === 'Bracket')?.changes[0];
  const measures = allMeasures?.filter((block) => block.section !== 'Bracket');
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/decks/${id}`));
  useToolbarBack(isNativeChrome ? { label: 'Back to deck', onPress: back } : undefined);
  const go = (target?: string) => {
    setPicking(false);
    router.setParams({ compare: target });
  };
  const label = (value: number) => `v${value}${value === data?.current ? ' (current)' : ''}`;

  const actions = useRevisionActions({ deckId: id, revisions: data?.revisions ?? noRevisions, number, onDone: () => router.dismissTo(`/decks/${id}`) });

  const changes = useCardChanges({
    deckId: id,
    from: entries,
    to: data?.other ? otherEntries : undefined,
    toLabel: data?.against === undefined ? '' : label(data.against),
    revisions: data?.revisions ?? noRevisions,
    fromNumber: number,
    toNumber: data?.against,
    games: data?.games ?? [],
    onChanged: reload,
  });
  const { diff, setOpenId, openNoted, setHovered } = changes;
  const [linkOpened, setLinkOpened] = useState<string>();
  if (linked && linked !== linkOpened && entries.some((entry) => entry.id === linked)) {
    setLinkOpened(linked);
    setOpenId(linked);
  }

  return (
    <CardProblems.Provider value={new Map()}>
      <PageSafeArea edges={pageEdges()} style={[styles.fill, { backgroundColor: colors.background }]}>
        <ScrollView
          contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined}
          contentContainerStyle={[styles.scroll, { paddingTop: (isNativeChrome ? 0 : inset) + spacing.sm }]}>
          <View style={styles.content}>
            <View style={styles.header}>
              {!isNativeChrome && (
                <Pressable accessibilityRole="button" accessibilityLabel="Back to deck" onPress={back} hitSlop={8}>
                  <ChevronLeft size={26} color={colors.text} />
                </Pressable>
              )}
              {deck && (
                <>
                  <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
                    {deck.name}
                  </Text>
                  <ManaPips identity={identity} />
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{mainCount(deckCards)} cards</Text>
                  {!!deck.bracket_level && <Text style={[styles.meta, { color: colors.textMuted }]}>Bracket {deck.bracket_level}</Text>}
                  {bracketChange && (
                    <Text style={[styles.meta, { color: bracketChange.to > bracketChange.from ? winColor : lossColor }]}>
                      Game Changers {bracketChange.from} → {bracketChange.to}
                    </Text>
                  )}
                </>
              )}
            </View>
            {deck && (
              <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.bannerText, { color: colors.text }]}>
                  {data?.against !== undefined ? `Comparing ${label(number)} to ${label(data.against)}` : `Revision ${label(number)}`}
                </Text>
                <View style={styles.bannerActions}>
                  <Chip label={picking ? 'Cancel' : 'Compare to…'} icon={ArrowLeftRight} onPress={() => setPicking(!picking)} />
                  {data?.against !== undefined && <Chip label="Stop comparing" onPress={() => go(undefined)} />}
                  {data?.against === undefined && entries.length > 0 && <Chip label="Export" icon={Download} onPress={() => setExporting(true)} />}
                  {data?.against === undefined && actions.chips}
                </View>
                {picking && (
                  <View style={styles.bannerActions}>
                    {[...(data?.numbers ?? [])]
                      .reverse()
                      .filter((value) => value !== number)
                      .map((value) => (
                        <Chip
                          key={value}
                          label={label(value)}
                          selected={data?.against === value}
                          onPress={() => go(value === data?.current ? 'current' : String(value))}
                        />
                      ))}
                  </View>
                )}
                {(data?.revisions ?? [])
                  .filter((revision) => revision.number === number || revision.number === data?.against)
                  .sort((a, b) => b.number - a.number)
                  .map((revision) => (
                    <RevisionNote
                      key={`${revision.id}:${revision.note ?? ''}`}
                      revision={revision}
                      cards={noteCardsOf(revision.number === number ? entries : otherEntries)}
                      onOpenCard={openNoted}
                      onSaved={reload}
                    />
                  ))}
              </View>
            )}

            {error && <Body muted>Couldn’t load this revision: {error}</Body>}
            {data && !snapshot && <Body muted>This deck doesn’t exist anymore.</Body>}
            {snapshot && !snapshot.revision && <Body muted>This revision doesn’t exist.</Body>}

            {snapshot?.revision && diff && data?.other && (
              <>
                <Text style={{ color: colors.textMuted }}>
                  From {label(number)} to {label(data.against!)}: {diff.added.length} added, {diff.removed.length} removed, {diff.changed.length}{' '}
                  with a different count, {diff.unchanged} the same.
                </Text>
                {changes.list}
                <RecordBars
                  rows={[number, data.against!].sort((a, b) => b - a).map((value) => ({
                    label: `v${value}`,
                    wins: data.records.find((entry) => entry.number === value)?.record.wins ?? 0,
                    losses: data.records.find((entry) => entry.number === value)?.record.losses ?? 0,
                  }))}
                />
                {measures && measures.length > 0 && (
                  <View style={styles.group}>
                    <Text style={[styles.statsTitle, { color: colors.text }]}>Other changes</Text>
                    <StatWidgets sections={measures} />
                  </View>
                )}
                {measures && measures.every((block) => block.changes.length === 0) && <Text style={{ color: colors.textMuted }}>Card types, mana and roles are the same in both.</Text>}
              </>
            )}

            {snapshot?.revision && !diff && (
              <>
                <ListControls
                  filtering={active}
                  onFilter={() => setFiltering(true)}
                  views={[]}
                  view="list"
                  onView={() => {}}
                />
                {entries.length === 0 ? (
                  <Card>
                    <Body muted>This revision has no cards.</Body>
                  </Card>
                ) : (
                  <DeckCards
                    view="list"
                    groups={[
                      ...(commanders.length > 0
                        ? [{ key: 'commanders', title: 'Commander', entries: commanders.map((entry) => ({ ...entry, commander: 0 as const })) }]
                        : []),
                      ...groups.filter((group) => group.key !== 'Commander'),
                    ]}
                    onOpen={(entry) => setOpenId(entry.id)}
                    onHover={setHovered}
                    selected={new Set()}
                    selecting={false}
                    onSelect={() => {}}
                    onDragBegin={() => {}}
                    onDragChange={() => {}}
                  />
                )}
              </>
            )}
          </View>
          <BottomInset />
        </ScrollView>
        {filtering && <FilterDialog filter={filter} cards={deckCards} roleLabels={defineRoles(deckCards)} onChange={setFilter} onClose={() => setFiltering(false)} />}
        {changes.overlay}
        {deck && exporting && <ExportDialog deckName={`${deck.name} v${number}`} entries={entries} onClose={() => setExporting(false)} />}
        {actions.dialogs}
      </PageSafeArea>
    </CardProblems.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', padding: spacing.md },
  content: { width: '100%', maxWidth: 1200, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm },
  title: { fontSize: 26, fontWeight: '700' },
  meta: { fontSize: 16, fontWeight: '500' },
  banner: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.sm },
  bannerText: { fontSize: 18, fontWeight: '700' },
  bannerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  group: { gap: 4, paddingBottom: spacing.sm },
  statsTitle: { fontSize: 22, fontWeight: '700' },
});
