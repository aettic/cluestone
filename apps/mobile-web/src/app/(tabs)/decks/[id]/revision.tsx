import { deckGameRecord, listGames, listRevisions } from '@cluestone/db';
import { type DiffCard, diffRevisions, findCardMentions, mainCount, roleDefinitions } from '@cluestone/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeftRight, ChevronLeft, NotebookText } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { type Hovered, hoveredRect, useCardPreview } from '@/components/deck/card-preview';
import { CardDialog } from '@/components/deck/card-dialog';
import { CardLabels } from '@/components/deck/card-labels';
import { CardProblems, DeckCards, groupEntries, toDeckCard, tokenGroups } from '@/components/deck/deck-cards';
import { type CardFilter, FilterDialog, isFiltering, matchesFilter, noFilter } from '@/components/deck/deck-dialogs';
import { ListControls } from '@/components/deck/list-controls';
import { RecordBars, StatWidgets } from '@/components/deck/revision-charts';
import { RevisionNote } from '@/components/deck/revision-note';
import { Chip } from '@/components/games/chip';
import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { Body, Card } from '@/components/screen';
import { useToolbarBack } from '@/components/toolbar-actions';
import { useToolbarInset } from '@/components/toolbar-inset';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { useCardRoleIndex } from '@/data/card-roles';
import { useDatabase } from '@/data/database';
import { type ListEntry, annotateCard, loadDeckList } from '@/data/deck-list';
import { formatPlayedDate, lossColor, winColor } from '@/data/games';
import { compareMeasures, measureRevision } from '@/data/revision-compare';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Cards that make a revision's list, for comparing: the deck's own cards and its commanders, not the maybeboard. */
function listed(entries: readonly { section: string; quantity: number; card?: { oracleId: string; name: string } }[]): DiffCard[] {
  return entries.flatMap((entry) =>
    entry.section === 'main' && entry.card ? [{ key: entry.card.oracleId, name: entry.card.name, quantity: entry.quantity }] : [],
  );
}

/**
 * A snapshot of one revision of a deck's card list (list view), or, with `compare`, what changed
 * between it and another revision. `n` is the revision number; `compare` is another number or "current".
 */
export default function RevisionScreen() {
  const { id, n, compare } = useLocalSearchParams<{ id: string; n: string; compare?: string }>();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const inset = useToolbarInset();
  const roleIndex = useCardRoleIndex();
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
  const roleLabels = useMemo(() => roleDefinitions(deckCards), [deckCards]);
  const customStatuses = useMemo(() => [...new Set(entries.flatMap((entry) => entry.annotation?.statuses ?? []))], [entries]);
  const noteCards = useMemo(
    () => entries.flatMap((entry) => (entry.card ? [{ key: entry.id, name: entry.card.name, image: entry.card.images[0]?.normal }] : [])),
    [entries],
  );
  const [filter, setFilter] = useState<CardFilter>(noFilter);
  const [filtering, setFiltering] = useState(false);
  const [picking, setPicking] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const { setHovered, preview } = useCardPreview();
  const active = isFiltering(filter);
  const shown = active ? entries.filter((_, index) => matchesFilter(deckCards[index]!, filter, roleIndex, identity)) : entries;
  const mainShown = shown.filter((entry) => entry.section !== 'maybeboard');
  const commanders = mainShown.filter((entry) => entry.commander === 1 && entry.section === 'main');
  const groups = [...groupEntries(mainShown), ...tokenGroups(mainShown)];
  const otherEntries = useMemo(() => data?.other?.entries ?? [], [data]);
  const otherNoteCards = useMemo(
    () => otherEntries.flatMap((entry) => (entry.card ? [{ key: entry.id, name: entry.card.name, image: entry.card.images[0]?.normal }] : [])),
    [otherEntries],
  );
  const opened = [...entries, ...otherEntries].find((entry) => entry.id === openId);
  // A card in a comparison by its Oracle card: from the newer list when it's there, else from this one.
  const entryFor = (key: string): ListEntry | undefined =>
    otherEntries.find((entry) => entry.card?.oracleId === key) ?? entries.find((entry) => entry.card?.oracleId === key);
  const allMeasures = useMemo(() => {
    if (!data?.other) return undefined;
    const otherCards = otherEntries.map(toDeckCard);
    return compareMeasures(measureRevision(deckCards, identity, roleIndex), measureRevision(otherCards, identity, roleIndex));
  }, [data, otherEntries, deckCards, identity, roleIndex]);
  const bracketChange = allMeasures?.find((block) => block.section === 'Bracket')?.changes[0];
  const measures = allMeasures?.filter((block) => block.section !== 'Bracket');
  const diff = useMemo(
    () => (data?.other ? diffRevisions(listed(entries), listed(data.other.entries)) : undefined),
    [data, entries],
  );

  // Game notes (each seat's journal, for this deck) that name a card that changed, with the revision played.
  const mentions = useMemo(() => {
    const found = new Map<string, GameMention[]>();
    if (!diff || !data) return found;
    const cards = [...diff.added, ...diff.removed, ...diff.changed].map((card) => ({ key: card.key, name: card.name }));
    for (const game of data.games)
      for (const seat of game.seats) {
        if (seat.deck_id !== id || !seat.journal?.trim()) continue;
        const named = new Set(findCardMentions(seat.journal, cards).flatMap((part) => (part.key ? [part.key] : [])));
        for (const key of named) found.set(key, [...(found.get(key) ?? []), { gameId: game.id, date: game.played_on, revision: seat.revision_number, text: seat.journal.trim() }]);
      }
    return found;
  }, [diff, data, id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/decks/${id}`));
  useToolbarBack(isNativeChrome ? { label: 'Back to deck', onPress: back } : undefined);
  const go = (target?: string) => {
    setPicking(false);
    router.setParams({ compare: target });
  };
  const label = (value: number) => `v${value}${value === data?.current ? ' (current)' : ''}`;

  // The cards on the change list in the order they show (added, removed, count changed), for stepping through them.
  const changeList = useMemo(() => {
    if (!diff) return [];
    const make = (kind: 'added' | 'removed' | 'changed', cards: { key: string; from?: number; to?: number }[]) =>
      cards.flatMap((card) => {
        const entry = [...otherEntries, ...entries].find((candidate) => candidate.card?.oracleId === card.key && candidate.section === 'main');
        return entry ? [{ entryId: entry.id, kind, from: card.from, to: card.to }] : [];
      });
    return [...make('added', diff.added), ...make('removed', diff.removed), ...make('changed', diff.changed)];
  }, [diff, entries, otherEntries]);
  const changeIndex = opened ? changeList.findIndex((item) => item.entryId === opened.id) : -1;
  const changeItem = changeList[changeIndex];
  const changeBadge = changeItem
    ? changeItem.kind === 'added'
      ? { label: `Added in ${label(data!.against!)}`, color: winColor }
      : changeItem.kind === 'removed'
        ? { label: `Removed in ${label(data!.against!)}`, color: lossColor }
        : { label: `Count ${changeItem.from} → ${changeItem.to}`, color: (changeItem.to ?? 0) > (changeItem.from ?? 0) ? winColor : lossColor }
    : undefined;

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
                      cards={revision.number === number ? noteCards : otherNoteCards}
                      onOpenCard={setOpenId}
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
                <RecordBars
                  rows={[number, data.against!].sort((a, b) => b - a).map((value) => ({
                    label: `v${value}`,
                    wins: data.records.find((entry) => entry.number === value)?.record.wins ?? 0,
                    losses: data.records.find((entry) => entry.number === value)?.record.losses ?? 0,
                  }))}
                />
                <DiffGroup title="Added" color={winColor} rows={diff.added.map((card) => ({ key: card.key, name: card.name, value: `+${card.quantity}` }))} entryFor={entryFor} mentionsFor={(key) => mentions.get(key) ?? []} onOpen={setOpenId} onHover={setHovered} />
                <DiffGroup title="Removed" color={lossColor} rows={diff.removed.map((card) => ({ key: card.key, name: card.name, value: `−${card.quantity}` }))} entryFor={entryFor} mentionsFor={(key) => mentions.get(key) ?? []} onOpen={setOpenId} onHover={setHovered} />
                <DiffGroup
                  title="Count changed"
                  color={colors.textMuted}
                  rows={diff.changed.map((card) => ({ key: card.key, name: card.name, value: `${card.from} → ${card.to}` }))}
                  entryFor={entryFor}
                  mentionsFor={(key) => mentions.get(key) ?? []}
                  onOpen={setOpenId}
                  onHover={setHovered}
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
                  choosing={false}
                  onChoose={() => {}}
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
        {preview}
        {filtering && <FilterDialog filter={filter} cards={deckCards} onChange={setFilter} onClose={() => setFiltering(false)} />}
        {opened && (
          <CardCover
            key={opened.id}
            entry={opened}
            badge={changeBadge}
            onStep={changeList.length > 1 && changeIndex >= 0 ? (delta) => setOpenId(changeList[(changeIndex + delta + changeList.length) % changeList.length]!.entryId) : undefined}
            readOnly
            labels={
              opened.card
                ? (show) => (
                    <CardLabels
                      show={show}
                      name={opened.card!.name}
                      annotation={opened.annotation ?? { statuses: [], addedRoles: [], removedRoles: [] }}
                      roleIndex={roleIndex}
                      roleLabels={roleLabels}
                      customStatuses={customStatuses}
                      noteCards={noteCards.filter((card) => card.key !== opened.id)}
                      onOpenCard={setOpenId}
                      onChange={async (changes) => {
                        await annotateCard(db, id, opened.card!.oracleId, changes);
                        reload();
                      }}
                    />
                  )
                : undefined
            }
            onClose={() => setOpenId(undefined)}
          />
        )}
      </PageSafeArea>
    </CardProblems.Provider>
  );
}

/** The card dialog of a past revision: viewing only, so any attempt to edit the list does nothing. */
function CardCover(props: Omit<React.ComponentProps<typeof CardDialog>, 'onEdit'>) {
  return <CardDialog {...props} onEdit={async () => {}} />;
}

function DiffGroup({
  title,
  color,
  rows,
  entryFor,
  mentionsFor,
  onOpen,
  onHover,
}: {
  title: string;
  color: string;
  rows: { key: string; name: string; value: string }[];
  entryFor: (key: string) => ListEntry | undefined;
  /** Game notes that name a card. */
  mentionsFor: (key: string) => GameMention[];
  onOpen: (entryId: string) => void;
  /** Alt-hover preview on the web. */
  onHover: (hovered: Hovered | undefined) => void;
}) {
  const colors = usePalette();
  if (rows.length === 0) return null;
  return (
    <View style={styles.group}>
      <View style={[styles.groupHeader, { borderColor: colors.border }]}>
        <Text style={[styles.groupTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.groupCount, { color: colors.textMuted }]}>{rows.length}</Text>
      </View>
      {rows.map((row) => (
        <CardRow key={row.key} row={row} color={color} entry={entryFor(row.key)} mentions={mentionsFor(row.key)} onOpen={onOpen} onHover={onHover} />
      ))}
    </View>
  );
}

/** A game note that names a card, and the revision that game was played with. */
interface GameMention {
  gameId: string;
  date: string;
  revision: number | null;
  text: string;
}

/**
 * A changed card: its row (tap to open the card, Alt-hover for a preview), the card's own note under
 * it, and, when game notes name it, a chip that unfolds those notes by game and revision.
 */
function CardRow({
  row,
  color,
  entry,
  mentions,
  onOpen,
  onHover,
}: {
  row: { key: string; name: string; value: string };
  color: string;
  entry?: ListEntry;
  mentions: GameMention[];
  onOpen: (entryId: string) => void;
  onHover: (hovered: Hovered | undefined) => void;
}) {
  const colors = usePalette();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const note = entry?.annotation?.note?.trim();
  const byRevision = new Map<number | null, number>();
  for (const mention of mentions) byRevision.set(mention.revision, (byRevision.get(mention.revision) ?? 0) + 1);
  const summary = [...byRevision].sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0)).map(([revision, count]) => `v${revision ?? '?'} ×${count}`).join(', ');
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${row.value} ${row.name}`}
        onPress={() => entry && onOpen(entry.id)}
        {...(Platform.OS === 'web'
          ? {
              onHoverIn: (event: unknown) => {
                const rect = hoveredRect(event);
                if (rect) onHover({ image: entry?.card?.images[0]?.normal, rect, kind: 'row' });
              },
              onHoverOut: () => onHover(undefined),
            }
          : {})}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.row, (pressed || hovered) && { backgroundColor: colors.surfaceRaised }]}>
        <Text style={[styles.rowValue, { color }]}>{row.value}</Text>
        <Text style={[styles.rowName, { color: colors.text }]}>{row.name}</Text>
      </Pressable>
      {!!note && (
        <Text numberOfLines={2} style={[styles.rowNote, { color: colors.textMuted }]}>
          {note}
        </Text>
      )}
      {mentions.length > 0 && (
        <View style={styles.mentions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`In ${mentions.length} game ${mentions.length === 1 ? 'note' : 'notes'}`}
            onPress={() => setOpen(!open)}
            style={[styles.mentionChip, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
            <NotebookText size={14} color={colors.textMuted} />
            <Text style={[styles.mentionText, { color: colors.text }]}>
              In {mentions.length} game {mentions.length === 1 ? 'note' : 'notes'} · {summary}
            </Text>
          </Pressable>
          {open &&
            mentions.map((mention) => (
              <Pressable
                key={`${mention.gameId}`}
                accessibilityRole="button"
                onPress={() => router.push(`/games/${mention.gameId}`)}
                style={[styles.mentionNote, { borderColor: colors.border }]}>
                <Text style={[styles.mentionText, { color: colors.textMuted }]}>
                  {formatPlayedDate(mention.date)} · v{mention.revision ?? '?'}
                </Text>
                <Text numberOfLines={4} style={{ color: colors.text, fontSize: 14 }}>
                  {mention.text}
                </Text>
              </Pressable>
            ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rowNote: { fontSize: 13, paddingLeft: 64 + spacing.md, paddingBottom: 4 },
  mentions: { paddingLeft: 64 + spacing.md, paddingBottom: 6, gap: 6, alignItems: 'flex-start' },
  mentionChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, paddingVertical: 4, paddingHorizontal: 10 },
  mentionText: { fontSize: 13, fontWeight: '600' },
  mentionNote: { borderLeftWidth: 2, paddingLeft: spacing.sm, gap: 2, alignSelf: 'stretch' },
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
  groupHeader: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 4, marginBottom: 4 },
  groupTitle: { flex: 1, fontSize: 20, fontWeight: '700' },
  groupCount: { fontSize: 17, fontWeight: '600' },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: 3 },
  statsTitle: { fontSize: 22, fontWeight: '700' },
  rowValue: { width: 64, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowName: { flex: 1, fontSize: 15 },
});
