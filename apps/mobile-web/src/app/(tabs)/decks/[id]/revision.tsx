import { deckGameRecord, listGames, listRevisions } from '@cluestone/db';
import { type DiffCard, type Pip, diffRevisions, findCardMentions, mainCount, roleDefinitions, winRate } from '@cluestone/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeftRight, ChevronLeft, NotebookText } from 'lucide-react-native';
import { createContext, useContext, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { SvgXml } from 'react-native-svg';
import { type Hovered, hoveredRect, useCardPreview } from '@/components/deck/card-preview';
import { CardDialog } from '@/components/deck/card-dialog';
import { CardLabels } from '@/components/deck/card-labels';
import { CardProblems, DeckCards, groupEntries, toDeckCard, tokenGroups } from '@/components/deck/deck-cards';
import { type CardFilter, FilterDialog, isFiltering, matchesFilter, noFilter } from '@/components/deck/deck-dialogs';
import { ListControls } from '@/components/deck/list-controls';
import { pipColors } from '@/components/deck/info-pane';
import { manaSymbols } from '@/components/mana-symbol-data';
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
import { type MeasureChange, compareMeasures, measureRevision } from '@/data/revision-compare';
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
    return { snapshot, other, against, current, numbers: revisions.map((revision) => revision.number), records: record.revisions, games };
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
  const [chartSpace, setChartSpace] = useState(0);
  const [openId, setOpenId] = useState<string>();
  const { setHovered, preview } = useCardPreview();
  const active = isFiltering(filter);
  const shown = active ? entries.filter((_, index) => matchesFilter(deckCards[index]!, filter, roleIndex, identity)) : entries;
  const mainShown = shown.filter((entry) => entry.section !== 'maybeboard');
  const commanders = mainShown.filter((entry) => entry.commander === 1 && entry.section === 'main');
  const groups = [...groupEntries(mainShown), ...tokenGroups(mainShown)];
  const otherEntries = useMemo(() => data?.other?.entries ?? [], [data]);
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
                  rows={[number, data.against!].map((value) => ({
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
                  <View style={styles.group} onLayout={(event) => setChartSpace(event.nativeEvent.layout.width)}>
                    <Text style={[styles.statsTitle, { color: colors.text }]}>Other changes</Text>
                    <ColumnWidth.Provider value={sharedColumnWidth(chartSpace)}>{measures.map((block) => {
                      if (block.section === 'Average mana value') return null;
                      const has = (name: string) => measures.some((other) => other.section === name);
                      // Production joins the pips on one line, when the pips are shown; they stack if the screen is narrow.
                      if (block.section === 'Mana production' && has('Color pips')) return null;
                      const average = block.section === 'Mana curve' ? measures.find((other) => other.section === 'Average mana value')?.all[0] : undefined;
                      const group = <MeasureGroup key={block.section} title={block.section} changes={block.changes} all={block.all} average={average} />;
                      const production = block.section === 'Color pips' ? measures.find((other) => other.section === 'Mana production') : undefined;
                      return production ? (
                        <View key={block.section} style={styles.pair}>
                          <View style={styles.pairItem}>{group}</View>
                          <View style={styles.pairItem}>
                            <MeasureGroup title={production.section} changes={production.changes} all={production.all} />
                          </View>
                        </View>
                      ) : (
                        group
                      );
                    })}</ColumnWidth.Provider>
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

const barHeight = 120;

/**
 * Each revision's record as a diverging bar: losses (red) grow left from a center line, wins
 * (green) grow right, on one scale, one row per revision.
 */
function RecordBars({ rows }: { rows: { label: string; wins: number; losses: number }[] }) {
  const colors = usePalette();
  const peak = Math.max(1, ...rows.flatMap((row) => [row.wins, row.losses]));
  return (
    <View style={styles.group}>
      <View style={[styles.groupHeader, { borderColor: colors.border }]}>
        <Text style={[styles.groupTitle, { color: colors.text }]}>Record</Text>
        <Text style={[styles.groupCount, { color: colors.textMuted }]}>losses ◂ ▸ wins</Text>
      </View>
      <View style={styles.recordChart}>
        <View style={styles.recordLabels}>
          {rows.map((row) => {
            const games = row.wins + row.losses;
            return (
              <View key={row.label} style={styles.recordLabel}>
                <Text style={[styles.columnLabel, { color: colors.text }]}>{row.label}</Text>
                <Text style={[styles.columnSmall, { color: colors.textMuted }]}>
                  {games === 0 ? 'No games' : `${winRate(row)}%`}
                </Text>
              </View>
            );
          })}
        </View>
        <View style={styles.recordPlot}>
          {rows.map((row) => (
            <View key={row.label} style={styles.recordRow} accessibilityLabel={`${row.label}: ${row.wins} wins, ${row.losses} losses`}>
              <Text style={[styles.barNote, styles.recordCount, { color: lossColor }]}>{row.losses}</Text>
              <View style={styles.recordSpaceLeft}>
                <View style={[styles.recordBar, { width: `${(row.losses / peak) * 100}%`, backgroundColor: lossColor, borderTopLeftRadius: barRadius, borderBottomLeftRadius: barRadius }]} />
              </View>
              <View style={styles.recordSpace}>
                <View style={[styles.recordBar, { width: `${(row.wins / peak) * 100}%`, backgroundColor: winColor, borderTopRightRadius: barRadius, borderBottomRightRadius: barRadius }]} />
              </View>
              <Text style={[styles.barNote, styles.recordCount, { color: winColor }]}>{row.wins}</Text>
            </View>
          ))}
          {/* One axis through every row; the counts on each side are the same width, so the middle is the axis. */}
          <View pointerEvents="none" style={[styles.recordAxis, { backgroundColor: colors.textMuted }]} />
        </View>
      </View>
    </View>
  );
}
/** The mana color a column stands for, by the name the comparison gives it. */
const manaCodes: Record<string, Pip> = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G', Colorless: 'C' };
/** The usual bar color: a medium grey, with green and red for gains and losses. */
const barGrey = '#8e8e93';
const barRadius = 5;
/** The empty space between a bar and its green or red tip. */
const tipGap = 3;
/** Vertical bars are as wide as fits, between these, and all the same width across the curve, pips and production. */
const maxColumn = 40;
const minColumn = 24;
const columnGap = 10;
/** The least width each of two charts side by side gets (six columns at about 28px) before they stack. */
const pairMin = 230;
/** The shared width of a vertical bar, set by the page from the room it has. */
const ColumnWidth = createContext(maxColumn);

/**
 * One bar width for every vertical chart: the widest that lets the mana curve (9 columns) fit on its line and,
 * where color pips and production share a line, six columns in each half.
 */
function sharedColumnWidth(available: number): number {
  if (available <= 0) return maxColumn;
  available -= 2 * spacing.xs; // the columns' own side padding
  const curve = (available - 8 * columnGap) / 9;
  const sideBySide = available >= pairMin * 2 + spacing.lg;
  const half = sideBySide ? ((available - spacing.lg) / 2 - 5 * columnGap) / 6 : Infinity;
  return Math.max(minColumn, Math.min(maxColumn, Math.floor(Math.min(curve, half))));
}

/** A bar piece's corners: rounded on the outside of the whole bar, square where it meets the other piece. */
function corners(first: boolean, last: boolean, vertical: boolean) {
  const r = barRadius;
  return vertical
    ? { borderTopLeftRadius: first ? r : 0, borderTopRightRadius: first ? r : 0, borderBottomLeftRadius: last ? r : 0, borderBottomRightRadius: last ? r : 0 }
    : { borderTopLeftRadius: first ? r : 0, borderBottomLeftRadius: first ? r : 0, borderTopRightRadius: last ? r : 0, borderBottomRightRadius: last ? r : 0 };
}

/**
 * A measure compared across two revisions as bars: the part both have in the usual color, a gain on
 * top in green and a loss in red. The mana curve is columns, one per mana value; the rest are rows.
 */
function MeasureGroup({ title, changes, all, average }: { title: string; changes: MeasureChange[]; all: MeasureChange[]; average?: MeasureChange }) {
  const colors = usePalette();
  const columnWidth = useContext(ColumnWidth);
  const format = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));
  const peak = Math.max(1, ...all.map((row) => Math.max(row.from, row.to)));
  const heading = (
    <View style={[styles.groupHeader, { borderColor: colors.border }]}>
      <Text style={[styles.groupTitle, { color: colors.text }]}>{title}</Text>
      {average && (
        <Text style={[styles.groupCount, { color: colors.textMuted }]}>
          Avg: {average.from === average.to ? format(average.to) : `${format(average.from)} → `}
          {average.from !== average.to && <Text style={{ color: average.to > average.from ? winColor : lossColor }}>{format(average.to)}</Text>}
        </Text>
      )}
    </View>
  );
  const note = (row: MeasureChange) => (row.from === row.to ? format(row.to) : `${format(row.from)} → ${format(row.to)}`);
  const columnar = title === 'Mana curve' || title === 'Color pips' || title === 'Mana production';
  if (columnar)
    return (
      <View style={styles.group}>
        {heading}
        <View style={styles.columns}>
          {all.map((row) => {
            const kept = Math.min(row.from, row.to);
            const diff = Math.abs(row.to - row.from);
            return (
              <View key={row.label} style={[styles.column, { width: columnWidth }]} accessibilityLabel={`${row.label}: ${note(row)}`}>
                <View style={[styles.columnTrack, { height: barHeight + 20 }]}>
                  {/* The count floats just above its bar, as on the deck page's curve. */}
                  <Text style={[styles.columnCount, { color: row.from === row.to ? colors.textMuted : row.to > row.from ? winColor : lossColor }]}>
                    {row.from === row.to ? row.to : `${row.to > row.from ? '+' : '−'}${diff}`}
                  </Text>
                  {/* The stack is as tall as the taller revision. */}
                  <View style={[styles.stack, { height: (Math.max(row.from, row.to) / peak) * barHeight }]}>
                    {diff > 0 && <View style={[corners(true, kept === 0, true), { flex: diff, backgroundColor: row.to > row.from ? winColor : lossColor }]} />}
                    {kept > 0 && <View style={[corners(diff === 0, true, true), { flex: kept, backgroundColor: manaCodes[row.label] ? pipColors[manaCodes[row.label]!] : barGrey }]} />}
                  </View>
                </View>
                {manaCodes[row.label] ? (
                  <SvgXml xml={manaSymbols[manaCodes[row.label]!].circle} width={22} height={22} />
                ) : (
                  <Text style={[styles.columnLabel, { color: colors.text }]}>{row.label}</Text>
                )}
                <Text style={[styles.columnSmall, { color: colors.textMuted }]}>{row.from === row.to ? '' : `${row.from}→${row.to}`}</Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  if (title === 'Bracket')
    return (
      <View style={styles.group}>
        {heading}
        {changes.map((row) => (
          <Text key={row.label} style={{ color: colors.text }}>
            {row.label}: {format(row.from)} → <Text style={{ color: row.to > row.from ? winColor : lossColor, fontWeight: '700' }}>{format(row.to)}</Text>
          </Text>
        ))}
      </View>
    );
  return (
    <View style={styles.group}>
      {heading}
      {all.map((row) => {
        const kept = Math.min(row.from, row.to);
        const diff = Math.abs(row.to - row.from);
        return (
          <View key={row.label} style={styles.barRow} accessibilityLabel={`${row.label}: ${note(row)}`}>
            <Text numberOfLines={1} style={[styles.barLabel, { color: colors.text }]}>
              {row.label}
            </Text>
            <View style={styles.barTrack}>
              <View style={[styles.barStack, { width: `${(Math.max(row.from, row.to) / peak) * 100}%` }]}>
                {kept > 0 && <View style={[corners(true, diff === 0, false), { flex: kept, backgroundColor: barGrey }]} />}
                {diff > 0 && <View style={[corners(kept === 0, true, false), { flex: diff, backgroundColor: row.to > row.from ? winColor : lossColor }]} />}
              </View>
            </View>
            <Text style={[styles.barNote, { color: row.from === row.to ? colors.textMuted : row.to > row.from ? winColor : lossColor }]}>{note(row)}</Text>
          </View>
        );
      })}
    </View>
  );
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
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: columnGap, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs },
  column: { alignItems: 'center', gap: 6 },
  columnTrack: { width: '100%', justifyContent: 'flex-end', alignItems: 'stretch' },
  stack: { gap: tipGap },
  barStack: { flexDirection: 'row', height: 16, gap: tipGap },
  recordChart: { flexDirection: 'row' },
  recordLabels: { width: 64 },
  recordPlot: { flex: 1 },
  recordRow: { flexDirection: 'row', alignItems: 'center', height: 44 },
  recordLabel: { height: 44, justifyContent: 'center', gap: 1 },
  recordSpace: { flex: 1, height: 22 },
  recordSpaceLeft: { flex: 1, height: 22, alignItems: 'flex-end' },
  recordBar: { height: 22 },
  recordAxis: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, marginLeft: -1 },
  recordCount: { width: 28, textAlign: 'center' },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  pairItem: { flexGrow: 1, flexBasis: 0, minWidth: pairMin },
  columnCount: { fontSize: 13, fontWeight: '700', textAlign: 'center', marginBottom: 4 },
  columnLabel: { fontSize: 14, fontWeight: '600' },
  columnSmall: { fontSize: 10, minHeight: 12 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 5 },
  barLabel: { width: 110, fontSize: 14 },
  barTrack: { flex: 1, height: 16 },
  barNote: { width: 72, textAlign: 'right', fontSize: 13, fontWeight: '600' },
  rowValue: { width: 64, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowName: { flex: 1, fontSize: 15 },
});
