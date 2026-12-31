import { type PrintedCard, type RoleSettings, cardRoles, commanderWarnings, formatPrice, mainCount, roleDefinitions, rolesUsedIn, totalPrice } from '@cluestone/domain';
import { LayoutGrid, List } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { useAppSettings } from '@/components/app-settings';
import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { CardDialog } from '@/components/deck/card-dialog';
import { useCardPreview } from '@/components/deck/card-preview';
import { DeckBanner, useBannerTextShadow } from '@/components/deck/deck-banner';
import { type CardView, CardProblems, DeckCards, cardViews, cardWidthFor, groupEntries, toDeckCard, tokenGroups } from '@/components/deck/deck-cards';
import { type CardFilter, FilterDialog, isFiltering, matchesFilter, noFilter } from '@/components/deck/deck-dialogs';
import { type DeckSort, type SortKey, defaultSort, isDefaultSort, readSort, sortKeys, sortLabels, withPrimary, withSecondary } from '@/components/deck/deck-sort';
import { CommanderPane, DeckStats } from '@/components/deck/info-pane';
import { ListControls } from '@/components/deck/list-controls';
import { useSidebarWidth } from '@/components/deck/sidebar-resizer';
import { describeError } from '@/components/error-details';
import { FoldSection } from '@/components/fold-section';
import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { Body, Card } from '@/components/screen';
import { type SortGroup, SortButton } from '@/components/sort-menu';
import { useToolbarInset } from '@/components/toolbar-inset';
import { useSavedChoice } from '@/components/use-saved-choice';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { useCardRoleIndex } from '@/data/card-roles';
import type { ListEntry } from '@/data/deck-list';
import { scryfall } from '@/data/scryfall';
import { type SharedDeck, fetchSharedDeck } from '@/sync/deck-share';
import { getSupabase } from '@/sync/supabase';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type State = { kind: 'loading' } | { kind: 'missing' } | { kind: 'error'; message: string } | { kind: 'ready'; deck: SharedDeck; cards: Map<string, PrintedCard> };

const viewIcons = { grid: LayoutGrid, list: List };

/** Looks the cards up on Scryfall (75 per request, which the client spaces out), as the deck page does for cards it hasn't cached. */
async function loadCards(ids: readonly string[]): Promise<Map<string, PrintedCard>> {
  const found = await scryfall.collection([...new Set(ids)].map((id) => ({ id })));
  return new Map(found.cards.map((card) => [card.id, card]));
}

/** The owner's role settings from the server's setting rows, in the shapes the deck page uses. */
function ownerRoleSettings(raw: Record<string, unknown>) {
  const changes: Record<string, { label?: string; deleted?: boolean }> = {};
  const strings = (value: unknown) => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
  let deckRoles: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('builtin-role:') && value && typeof value === 'object') changes[key.slice('builtin-role:'.length)] = value as { label?: string; deleted?: boolean };
    else if (key.startsWith('deck-roles:')) deckRoles = strings(value);
  }
  const tags = (Array.isArray(raw['otag-roles']) ? raw['otag-roles'] : []) as { id: string; label: string; slug: string }[];
  const settings: Required<RoleSettings> = { changes, tags, custom: [] };
  // Until the owner changes it, the six default roles are the ones shown in every deck.
  const universal = 'universal-roles' in raw ? strings(raw['universal-roles']) : cardRoles.map((role) => role.id as string);
  return { settings, universal, deckRoles };
}

/**
 * A shared deck: the deck page, read-only. The same banner, header, commanders, stats, filter, sort, grid and list,
 * and card view, with the owner's primer and roles. Nothing here can be changed or saved, and the owner's card notes,
 * statuses, games and maybeboard aren't part of the share.
 */
export function SharedDeckView({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  useEffect(() => {
    let active = true;
    (async () => {
      const deck = await fetchSharedDeck(getSupabase(), token);
      if (!active) return;
      if (!deck) return setState({ kind: 'missing' });
      const ids = [...deck.entries.map((entry) => entry.printingId), ...(deck.artwork ? [deck.artwork] : [])];
      const cards = await loadCards(ids).catch(() => new Map<string, PrintedCard>());
      if (active) setState({ kind: 'ready', deck, cards });
    })().catch((reason: unknown) => active && setState({ kind: 'error', message: describeError(reason) }));
    return () => {
      active = false;
    };
  }, [token]);

  if (state.kind === 'ready') return <Page deck={state.deck} cards={state.cards} />;
  return (
    <Frame>
      {state.kind === 'loading' && <ActivityIndicator />}
      {state.kind === 'missing' && <Body muted>This link isn’t valid any more. Ask whoever sent it for a new one.</Body>}
      {state.kind === 'error' && <Body muted>{state.message}</Body>}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const colors = usePalette();
  const inset = useToolbarInset();
  return (
    <PageSafeArea edges={pageEdges()} style={[styles.fill, { backgroundColor: colors.background }]}>
      <View style={[styles.scroll, { paddingTop: inset + spacing.lg }]}>{children}</View>
    </PageSafeArea>
  );
}

function Page({ deck, cards }: { deck: SharedDeck; cards: Map<string, PrintedCard> }) {
  const colors = usePalette();
  const halo = useBannerTextShadow();
  const inset = useToolbarInset();
  const { width, height } = useWindowDimensions();
  const wide = width >= 1000;
  const beside = !wide && width >= 600;
  const [sidebarWidth] = useSidebarWidth(width);
  const { currency, deckBanner } = useAppSettings();
  const { setHovered, preview } = useCardPreview();

  const entries = useMemo<ListEntry[]>(() => {
    const byOracle = new Map(deck.annotations.map((note) => [note.oracleId, note]));
    return deck.entries.map((entry, index) => {
      const card = cards.get(entry.printingId);
      const note = card ? byOracle.get(card.oracleId) : undefined;
      return {
        id: `${index}`,
        revision_id: '',
        printing_id: entry.printingId,
        quantity: entry.quantity,
        finish: entry.finish,
        section: entry.section,
        commander: entry.commander ? 1 : 0,
        card,
        // Only the roles come along, never the owner's statuses or notes.
        annotation: note ? { statuses: [], addedRoles: note.addedRoles, removedRoles: note.removedRoles } : undefined,
      } as ListEntry;
    });
  }, [deck, cards]);
  const deckCards = useMemo(() => entries.map(toDeckCard), [entries]);
  const identity = useMemo(() => readColorIdentity(deck.colorIdentity ? JSON.stringify(deck.colorIdentity) : null), [deck]);
  const owner = useMemo(() => ownerRoleSettings(deck.roleSettings), [deck]);
  const roleIndex = useCardRoleIndex(owner.settings);
  const roleLabels = useMemo(() => {
    // The roles this deck shows, as the deck page works them out.
    const shown = new Set([...owner.universal, ...owner.deckRoles, ...rolesUsedIn(deckCards)]);
    return new Map([...roleDefinitions(deckCards, owner.settings)].filter(([id]) => shown.has(id)));
  }, [owner, deckCards]);

  const commanders = entries.filter((entry) => entry.commander === 1 && entry.section === 'main');
  const count = mainCount(deckCards);
  const price = useMemo(() => totalPrice(entries.filter((entry) => entry.section === 'main'), currency), [entries, currency]);
  const warnings = useMemo(() => {
    const found = commanderWarnings(deckCards, undefined);
    return new Map(entries.map((entry, index) => [entry.id, found.get(deckCards[index]!)]));
  }, [entries, deckCards]);

  // The banner's art, as on the deck page: the deck's chosen art, else its first commander's.
  const coverArt = deck.artwork ? cards.get(deck.artwork)?.artCrop : undefined;
  const customArt = !!deck.artwork && !!coverArt && !commanders.some((entry) => entry.printing_id === deck.artwork || entry.card?.artCrop === coverArt);
  const bannerArt = deckBanner === 'off' || (deckBanner === 'custom' && !customArt) ? undefined : (coverArt ?? commanders[0]?.card?.artCrop);
  const bannerHeight = height < 500 ? 130 : Math.min(1000, Math.max(220, Math.round(((width - (wide ? sidebarWidth : 0)) * 0.7) / 1.37)));

  const [view, setView] = useState<CardView>('grid');
  const [filter, setFilter] = useState<CardFilter>(noFilter);
  const [filtering, setFiltering] = useState(false);
  const active = isFiltering(filter);
  const [sort, setSort] = useSavedChoice<DeckSort>('deckSort', defaultSort, readSort);
  const choices = (keys: readonly SortKey[]) => keys.map((key) => ({ value: key, label: sortLabels[key] }));
  const sortGroups: SortGroup[] = [
    { title: 'Group by', options: choices(sortKeys), value: sort.primary, onChange: (value) => setSort(withPrimary(sort, value as SortKey)), descending: sort.primaryDescending, onDirection: (primaryDescending) => setSort({ ...sort, primaryDescending }) },
    { title: 'Then by', options: choices(sortKeys.filter((key) => key !== sort.primary)), value: sort.secondary, onChange: (value) => setSort(withSecondary(sort, value as SortKey)), descending: sort.secondaryDescending, onDirection: (secondaryDescending) => setSort({ ...sort, secondaryDescending }) },
  ];
  const shown = active ? entries.filter((entry, index) => matchesFilter(deckCards[index]!, filter, roleIndex, identity)) : entries;
  const mainShown = shown.filter((entry) => entry.section !== 'maybeboard');
  const tokens = useMemo(() => tokenGroups(mainShown), [mainShown]);
  const tokenCount = tokens.reduce((total, group) => total + group.entries.reduce((sum, entry) => sum + entry.quantity, 0), 0);

  const [openId, setOpenId] = useState<string>();
  const opened = entries.find((entry) => entry.id === openId);
  const order = [...commanders, ...groupEntries(mainShown, sort).flatMap((group) => group.entries.filter((entry) => !(entry.commander === 1 && entry.section === 'main')))];
  const step = (delta: 1 | -1) => {
    if (!opened || order.length < 2) return;
    const next = order[(Math.max(order.findIndex((entry) => entry.id === opened.id), 0) + delta + order.length) % order.length];
    if (next) setOpenId(next.id);
  };

  const [columnWidth, setColumnWidth] = useState(0);
  const pageWidth = Math.min(width, 1800) - spacing.md * 2;
  const foldedDuo = isNativeChrome && !wide && !beside;
  const commanderWidth = beside ? Math.min(250, Math.floor(pageWidth * 0.3)) : foldedDuo && columnWidth > 0 ? Math.floor(columnWidth) : Math.min(320, cardWidthFor(pageWidth));
  const commanderPane = <CommanderPane commanders={commanders} width={wide ? Math.min(sidebarWidth - spacing.lg * 2, 360) : commanderWidth} compact={beside} onOpen={(entry) => setOpenId(entry.id)} />;
  // The primer sits with the overview in the stats column.
  const extras = deck.primer ? (
    <FoldSection title="Primer" compact={beside} startOpen={false}>
      <Text selectable style={{ color: colors.text, fontSize: beside ? 13 : 15, lineHeight: beside ? 18 : 22 }}>
        {deck.primer}
      </Text>
    </FoldSection>
  ) : undefined;
  const stats = (sidebar: boolean) => (
    <DeckStats
      cards={deckCards}
      identity={identity}
      roleIndex={roleIndex}
      roleLabels={roleLabels}
      overview={beside && !sidebar ? null : deck.overview}
      filter={filter}
      onFilter={setFilter}
      compact={beside && !sidebar}
      hideStatus
      games={extras}
    />
  );
  const mainCards = groupEntries(mainShown, sort);

  return (
    <CardProblems.Provider value={warnings}>
      <PageSafeArea edges={pageEdges()} style={[styles.fill, { backgroundColor: colors.background }]}>
        <View style={styles.row}>
          <View style={styles.fill}>
            {bannerArt && <DeckBanner art={bannerArt} height={bannerHeight} bleedRight={!wide} />}
            <ScrollView
              style={styles.fill}
              contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined}
              contentContainerStyle={[styles.scroll, { paddingTop: (isNativeChrome ? 0 : inset) + spacing.sm }]}>
              <View style={styles.content}>
                <View style={styles.header}>
                  <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: colors.text }, halo]}>
                    {deck.name}
                  </Text>
                  <ManaPips identity={identity} />
                  <Text style={[styles.meta, { color: colors.textMuted }, halo]}>{count} / 100 cards</Text>
                  {price.total > 0 && (
                    <Text style={[styles.meta, { color: colors.textMuted }, halo]}>
                      ≈ {formatPrice(price.total, currency)}
                      {price.unpriced > 0 ? '+' : ''}
                    </Text>
                  )}
                  {!!deck.bracket && <Text style={[styles.meta, { color: colors.textMuted }, halo]}>Bracket {deck.bracket}</Text>}
                  <Text style={[styles.meta, { color: colors.textMuted }, halo]}>Shared by {deck.owner} · read-only</Text>
                  {active && (
                    <Pressable accessibilityRole="button" onPress={() => setFilter(noFilter)} hitSlop={8}>
                      <Text style={[styles.clear, { color: colors.tint }, halo]}>Clear filters</Text>
                    </Pressable>
                  )}
                </View>
                <View style={styles.main} onLayout={(event) => setColumnWidth(event.nativeEvent.layout.width)}>
                  {!wide && !beside && commanderPane}
                  {foldedDuo && (
                    <FoldSection title="Deck stats" large startOpen={false}>
                      {stats(false)}
                    </FoldSection>
                  )}
                  {beside && (
                    <View style={styles.besideRow}>
                      <View style={[styles.besideCommander, { width: commanderWidth }]}>
                        {commanderPane}
                        {!!deck.overview && (
                          <FoldSection title="Overview" compact startOpen={false}>
                            <Text style={[styles.besideOverview, { color: colors.text }]}>{deck.overview}</Text>
                          </FoldSection>
                        )}
                      </View>
                      <View style={styles.besideStats}>{stats(false)}</View>
                    </View>
                  )}
                  {entries.length > 0 && (
                    <ListControls
                      filtering={active}
                      onFilter={() => setFiltering(true)}
                      sort={<SortButton groups={sortGroups} changed={!isDefaultSort(sort)} />}
                      views={cardViews.map((option) => ({ key: option.id, label: `${option.label} view`, Icon: viewIcons[option.id], iconOnly: true }))}
                      view={view}
                      onView={setView}
                    />
                  )}
                  {entries.length === 0 ? (
                    <Card>
                      <Body muted>This deck has no cards yet.</Body>
                    </Card>
                  ) : (
                    <DeckCards view={view} groups={mainCards} onOpen={(entry) => setOpenId(entry.id)} onHover={setHovered} selected={new Set()} selecting={false} onSelect={() => {}} onDragBegin={() => {}} onDragChange={() => {}} />
                  )}
                  {tokens.length > 0 && (
                    <FoldSection title="Tokens" count={tokenCount} large>
                      <DeckCards view={view} groups={tokens} onOpen={(entry) => setOpenId(entry.id)} onHover={setHovered} selected={new Set()} selecting={false} onSelect={() => {}} onDragBegin={() => {}} onDragChange={() => {}} />
                    </FoldSection>
                  )}
                  {!wide && !beside && !isNativeChrome && stats(false)}
                </View>
              </View>
              <BottomInset />
            </ScrollView>
          </View>
          {wide && (
            <View style={[styles.aside, { width: sidebarWidth, borderColor: colors.border }]}>
              <ScrollView style={styles.fill} contentContainerStyle={[styles.asideContent, { paddingTop: inset + spacing.sm }]}>
                {commanderPane}
                {stats(true)}
                <BottomInset />
              </ScrollView>
            </View>
          )}
        </View>
        {preview}
        {filtering && <FilterDialog filter={filter} cards={deckCards} roleLabels={roleLabels} onChange={setFilter} onClose={() => setFiltering(false)} />}
        {opened && (
          <CardDialog
            key={opened.id}
            entry={opened}
            readOnly
            onStep={order.length > 1 ? step : undefined}
            warning={warnings.get(opened.id)}
            onEdit={async () => {}}
            onClose={() => setOpenId(undefined)}
          />
        )}
      </PageSafeArea>
    </CardProblems.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', padding: spacing.md },
  content: { width: '100%', maxWidth: 1800, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm },
  title: { fontSize: 26, fontWeight: '700' },
  meta: { fontSize: 16, fontWeight: '500' },
  clear: { fontSize: 16, fontWeight: '700' },
  row: { flex: 1, flexDirection: 'row' },
  main: { gap: spacing.lg },
  besideRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg },
  besideCommander: { gap: spacing.md },
  besideStats: { flex: 1, minWidth: 0 },
  besideOverview: { fontSize: 13, lineHeight: 18 },
  aside: { flexGrow: 0, flexShrink: 0, borderLeftWidth: StyleSheet.hairlineWidth },
  asideContent: { gap: spacing.lg, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
});
