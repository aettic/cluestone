import { PendingGamesBanner } from '@/components/games/pending-games';
import { type PrintedCard, deckColorCounts, topDeckTags } from '@cluestone/domain';
import {
  type DeckStatus,
  type DeckSummary,
  type GameSummary,
  createDeck,
  deckNameLimit,
  getCards,
  deleteDeck,
  listDecks,
  saveCards,
  listGames,
  updateDeck,
} from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import { ArtImage } from '@/components/art-image';
import { NewTile } from '@/components/new-tile';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import Svg, { Circle, Defs, G, Line, Mask, Rect } from 'react-native-svg';
import { Archive, EllipsisVertical, Search, ChevronDown, ChevronRight, CircleCheck, Image as ImageIcon, Layers, ListFilter, Pin, PinOff, PlayingCards, Plus, Swords, Trash2, Trophy, Users, Wrench, X } from 'lucide-react-native';
import { type ComponentProps, type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { useAppSettings } from '@/components/app-settings';
import { type MenuItem, type MenuPoint, holdOpensMenu, menuTrigger, useMenu } from '@/components/context-menu';
import { fittingTags, gameHeight, pipGap, pipSize, recentGap, statsLayout, tagGap, tagHeight } from '@/components/deck/stats-layout';
import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { ArtworkPicker } from '@/components/deck/artwork-picker';
import { BracketPicker, DeckStatusMenu, readTagList } from '@/components/deck/deck-dialogs';
import { SmoothItem, SmoothItems, SmoothScale, SmoothSize } from '@/components/smooth';
import { ConfirmDialog, Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { GameTile } from '@/components/games/game-tile';
import { CardSearchDialog } from '@/components/deck/card-search-dialog';
import { OptionsDialog, defaultFriendsView, friendsOptions, myDecksOptions, noBracket, optionsMenu, readFriendsView, readGalleryOrder, defaultGalleryOrder, sortDecks } from '@/components/deck/gallery-controls';
import { useSavedChoice } from '@/components/use-saved-choice';
import { Friends } from '@/components/players/friends';
import { Body, Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { isLit, litBar } from '@/components/deck/filter-choices';
import { noHover } from '@/components/hover';
import { type ToolbarAction, saveAction, useToolbarActions, useToolbarBack } from '@/components/toolbar-actions';
import { isIPad, isIPhoneDuo, isNativeChrome, useSmallScreen } from '@/components/use-small-screen';
import { UniversesBeyondToggle, useHideUniversesBeyond } from '@/components/universes-beyond';
import { addCard } from '@/data/deck-list';
import { loadSeatArt, yourOutcome, yourSeat } from '@/data/games';
import { scryfall } from '@/data/scryfall';
import { Hl, TipSequence } from '@/components/tip';
import { IconDemo } from '@/components/tip-demos';
import { readPinnedDecks, togglePinnedDeck } from '@/data/pinned-decks';
import { useSelfProfileId } from '@/data/profile';
import { useQuery } from '@/data/use-query';
import { mixColors, radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

/**
 * The deck library: a collapsible Statistics section, then your decks as a
 * masonry of tiles with their artwork, commander, overview, tags and record,
 * and a New deck tile at the end. Tapping a tag shows only decks with it.
 * Archived decks fold away below. The Friends view holds the other players
 * at your table and their decks.
 */
export default function DecksScreen() {
  const db = useDatabase();
  const router = useRouter();
  const profileId = useSelfProfileId();
  const { width: screenWidth } = useWindowDimensions();
  const { data, error, reload } = useQuery(async () => {
    if (!profileId) return undefined;
    const decks = await listDecks(db, profileId);
    const cards = await getCards(
      db,
      decks.flatMap((deck) => (deck.cover_printing_id ? [deck.cover_printing_id] : [])),
    );
    const art = new Map(decks.map((deck) => [deck.id, cards.get(deck.cover_printing_id ?? '')?.artCrop]));
    // Recent games you played with one of your decks, for the Statistics panel.
    const games = (await listGames(db, { limit: 50 })).filter((game) => yourSeat(game)?.deck_id);
    return { decks, art, games, gameArt: await loadSeatArt(db, games), pinned: await readPinnedDecks(db) };
  }, profileId ?? '');
  const decks = data?.decks;
  /** The New deck form, open with the status of the section it was opened from. */
  const [creating, setCreatingStatus] = useState<DeckStatus | false>(false);
  const setCreating = (open: boolean | DeckStatus) => setCreatingStatus(open === true ? 'ready' : open);
  // Home's Add menu opens the New deck form straight away (/decks?new=1), once.
  const { new: startNew } = useLocalSearchParams<{ new?: string }>();
  useEffect(() => {
    if (!startNew) return;
    // A one-shot route param has to become state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCreating(true);
    router.setParams({ new: undefined });
  }, [startNew, router]);
  const creatingPage = isNativeChrome && creating;
  const [showWip, setShowWip] = useState(true);
  const [showArchived, setShowArchived] = useState(true);
  const { showArchivedDecks } = useAppSettings();
  const [showStats, setShowStats] = useState(screenWidth >= 768);
  // Every filter can hold several choices, and they all apply together: a deck has to match every one.
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [selectedResults, setSelectedResults] = useState<Result[]>([]);
  const [selectedBrackets, setSelectedBrackets] = useState<number[]>([]);
  const [galleryOrder, setGalleryOrder] = useSavedChoice('deckGallerySort', defaultGalleryOrder, readGalleryOrder);
  const [view, setView] = useState<'mine' | 'friends'>('mine');
  // A friend's deck open as a page (iPhone Duo) takes the heading's place.
  const [friendDeckOpen, setFriendDeckOpen] = useState(false);
  /** How many tiles fit side by side; 0 until the page has a width. The Statistics panels keep the width themselves, so a resize redraws them first and leaves the tiles alone. */
  const [columns, setColumns] = useState(0);
  const colors = usePalette();
  const open = (id: string) => router.push(`/decks/${id}`);
  // The two views switch from a pill-shaped toggle on the right of the toolbar. On iPhone Duo the
  // side bar holds New deck (the prominent button) and, under it, the two views.
  const newDeckAction: ToolbarAction = { key: 'new-deck', label: 'New deck', Icon: Plus, sfSymbol: 'plus', primary: true, onPress: () => setCreating('ready') };
  const views: ToolbarAction[] = [
    { key: 'mine', label: 'My decks', Icon: PlayingCards, sfSymbol: 'rectangle.stack', toggle: 'view', selected: view === 'mine', onPress: () => setView('mine') },
    { key: 'friends', label: 'Friends', Icon: Users, sfSymbol: 'person.2', toggle: 'view', selected: view === 'friends', onPress: () => setView('friends') },
  ];
  // Sort and filter are one toolbar button: the system's menu on iPhone and iPad, a dialog elsewhere.
  const [showOptions, setShowOptions] = useState(false);
  const [searching, setSearchingCards] = useState(false);
  const searchAction: ToolbarAction = { key: 'find-card', label: 'Find a card', Icon: Search, sfSymbol: 'magnifyingglass', onPress: () => setSearchingCards(true) };
  const [friendsView, setFriendsView] = useSavedChoice('friendsView', defaultFriendsView, readFriendsView);
  // Nine round buttons don't fit a phone-width bar, so there Find a card moves into the Sort and filter dialog.
  const roomForSearch = screenWidth >= 520 || isNativeChrome;
  const baseOptions =
    view === 'mine'
      ? myDecksOptions({
          colors: selectedColors,
          onColor: (color) => setSelectedColors((current) => toggled(current, color)),
          brackets: selectedBrackets,
          onBracket: (bracket) => setSelectedBrackets((current) => toggled(current, bracket)),
          onClear: () => {
            setSelectedColors([]);
            setSelectedBrackets([]);
          },
          order: galleryOrder,
          onOrder: setGalleryOrder,
        })
      : friendsOptions(friendsView, setFriendsView);
  const options = roomForSearch ? baseOptions : { ...baseOptions, onFindCard: () => setSearchingCards(true) };
  const optionsAction: ToolbarAction[] = [
    {
      key: 'sort-filter',
      label: roomForSearch ? 'Sort and filter' : 'Search, sort and filter',
      // On a narrow bar it's the overflow button, holding Find a card too.
      Icon: roomForSearch ? ListFilter : EllipsisVertical,
      sfSymbol: roomForSearch ? 'line.3.horizontal.decrease' : 'ellipsis',
      selected: options.changed,
      menu: isNativeChrome ? optionsMenu(options) : undefined,
      onPress: () => setShowOptions(true),
    },
  ];
  // The Duo's side strip has room for New deck and one more button, so the views and Sort and filter share one menu
  // (the system's overflow button): the two views, then the sort and filter submenus.
  const duoMenuAction: ToolbarAction = {
    key: 'view-sort-filter',
    label: 'View, sort and filter',
    Icon: EllipsisVertical,
    sfSymbol: 'ellipsis',
    selected: options.changed,
    menu: [
      { label: 'Find a card', sfSymbol: 'magnifyingglass', onPress: () => setSearchingCards(true) },
      {
        label: 'View',
        inline: true,
        submenu: [
          { label: 'My decks', sfSymbol: 'rectangle.stack', on: view === 'mine', onPress: () => setView('mine') },
          { label: 'Friends', sfSymbol: 'person.2', on: view === 'friends', onPress: () => setView('friends') },
        ],
      },
      ...optionsMenu(options),
    ],
    onPress: () => {},
  };
  useToolbarActions(
    // Elsewhere New deck is a teal button at the right end of the toolbar.
    isIPhoneDuo ? [newDeckAction, duoMenuAction] : isNativeChrome ? [newDeckAction, ...views, searchAction, ...optionsAction] : [...views, ...(roomForSearch ? [searchAction] : []), ...optionsAction, newDeckAction],
    `${view} ${roomForSearch} ${galleryOrder.sort}${galleryOrder.descending} ${selectedColors.join('')} ${selectedBrackets.join('')} ${JSON.stringify(friendsView)}`,
  );

  const matching = sortDecks(decks ?? [], galleryOrder).filter(
    (deck) =>
      (selectedBrackets.length === 0 || selectedBrackets.includes(deck.bracket_level ?? noBracket)) &&
      selectedTags.every((tag) => readTagList(deck.tags).includes(tag)) &&
      selectedColors.every((color) => readColorIdentity(deck.color_identity).includes(color)) &&
      selectedResults.every((result) => (result === 'wins' ? deck.wins : result === 'draws' ? deck.draws : deck.losses) > 0),
  );
  const filters = [
    ...selectedTags,
    ...selectedColors.map((color) => colorNames[color]),
    ...selectedBrackets.map((bracket) => (bracket === noBracket ? 'unclassified' : `bracket ${bracket}`)),
    ...selectedResults.map((result) => `has ${result}`),
  ].join(' · ');
  const ready = matching.filter((deck) => deck.status !== 'wip' && deck.status !== 'archived');
  const wip = matching.filter((deck) => deck.status === 'wip');
  const archived = matching.filter((deck) => deck.status === 'archived');
  const { open: showMenu, element: menuElement } = useMenu();
  const [deleting, setDeleting] = useState<DeckSummary>();
  const setStatus = (deck: DeckSummary, status: DeckStatus) => void updateDeck(db, deck.id, { status }).then(reload);
  /** Right click or press and hold on a deck tile. */
  const openDeckMenu = (deck: DeckSummary, point: MenuPoint) => {
    const items: MenuItem[] = [];
    // The iPad's sidebar has a Pinned section (see sidebar-sections.tsx).
    if (isIPad) {
      const pinned = data?.pinned.includes(deck.id);
      items.push({ label: pinned ? 'Unpin from sidebar' : 'Pin to sidebar', Icon: pinned ? PinOff : Pin, onPress: () => void togglePinnedDeck(db, deck.id) });
    }
    if (deck.status !== 'ready') items.push({ label: 'Move to Ready', Icon: CircleCheck, onPress: () => setStatus(deck, 'ready') });
    if (deck.status !== 'wip') items.push({ label: 'Move to Work in progress', Icon: Wrench, onPress: () => setStatus(deck, 'wip') });
    if (deck.status !== 'archived') items.push({ label: 'Archive', Icon: Archive, onPress: () => setStatus(deck, 'archived') });
    items.push({ label: 'Delete', Icon: Trash2, destructive: true, separated: true, onPress: () => setDeleting(deck) });
    showMenu({ title: deck.name, point, items });
  };
  const tile = (deck: DeckSummary) => (
    <DeckTile
      key={deck.id}
      deck={deck}
      art={data?.art.get(deck.id)}
      selectedTags={selectedTags}
      onTag={(chosen) => setSelectedTags(toggled(selectedTags, chosen))}
      onPress={() => open(deck.id)}
      onMenu={(point) => openDeckMenu(deck, point)}
    />
  );

  return (
    <Screen title={creatingPage ? 'New deck' : 'Decks'} showTitle={isNativeChrome && !friendDeckOpen} maxWidth={1500}>
      {!creatingPage && (
        <TipSequence
          id="decks"
          steps={[
            {
              title: 'Your decks',
              text: (
                <>
                  Open a deck to see its cards, games and statistics. Each time you change the list, save a <Hl>revision</Hl> to see what changed and how it played.
                </>
              ),
              demo: <IconDemo Icon={Layers} />,
            },
          ]}
        />
      )}
      {view === 'friends' && !creatingPage && <Friends onPage={setFriendDeckOpen} view={friendsView} />}
      {view === 'mine' && !creatingPage && (
        <View style={styles.gallery} onLayout={(event) => setColumns(Math.max(1, Math.floor((event.nativeEvent.layout.width + tileGap) / (minTileWidth + tileGap))))}>
          <PendingGamesBanner />
          <Disclosure label="Statistics" open={showStats} onToggle={() => setShowStats(!showStats)}>
            <CollectionStats
              decks={decks ?? []}
              games={data?.games ?? []}
              gameArt={data?.gameArt ?? new Map()}
              onOpenGame={(game) => router.push(`/games/${game}`)}
              selectedTags={selectedTags}
              onTag={(chosen) => setSelectedTags(toggled(selectedTags, chosen))}
              selectedColors={selectedColors}
              onColor={(chosen) => setSelectedColors(toggled(selectedColors, chosen))}
              selectedResults={selectedResults}
              onResult={(chosen) => setSelectedResults(toggled(selectedResults, chosen))}
            />
          </Disclosure>
          {error && <Body muted>Couldn’t load your decks: {error}</Body>}
          {decks?.length === 0 && <Body muted>No decks yet. Make your first one to start tracking it.</Body>}
          {filters !== '' && (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSelectedTags([]);
                setSelectedColors([]);
                setSelectedResults([]);
                setSelectedBrackets([]);
              }}
              style={({ pressed }) => [styles.clearTag, { backgroundColor: colors.surfaceRaised }, pressed && styles.pressed]}>
              <X size={14} color={colors.text} />
              <Text style={[styles.clearTagText, { color: colors.text }]}>Clear filter · {filters}</Text>
            </Pressable>
          )}
          {columns > 0 && (
            <Masonry columns={columns}>{[...ready.map(tile), <NewDeckTile key="new" label="New Ready deck" onPress={() => setCreating('ready')} />]}</Masonry>
          )}
          {columns > 0 && wip.length > 0 && (
            <Disclosure label="Work in progress" open={showWip} onToggle={() => setShowWip(!showWip)}>
              <Masonry columns={columns}>{[...wip.map(tile), <NewDeckTile key="new" label="New Work in progress deck" onPress={() => setCreating('wip')} />]}</Masonry>
            </Disclosure>
          )}
          {columns > 0 && showArchivedDecks && archived.length > 0 && (
            <Disclosure label={`Archived (${archived.length})`} open={showArchived} onToggle={() => setShowArchived(!showArchived)}>
              <Masonry columns={columns}>{archived.map(tile)}</Masonry>
            </Disclosure>
          )}
        </View>
      )}
      {menuElement}
      {searching && profileId && <CardSearchDialog profileId={profileId} onClose={() => setSearchingCards(false)} />}
      {showOptions && <OptionsDialog options={options} onClose={() => setShowOptions(false)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          message="This removes the deck, its card list and all its revisions from this device. It can’t be undone."
          detail="To keep it out of the way instead, archive it."
          confirmLabel="Delete"
          onConfirm={() => {
            const deck = deleting;
            setDeleting(undefined);
            void deleteDeck(db, deck.id).then(reload);
          }}
          onClose={() => setDeleting(undefined)}
        />
      )}
      {creating && profileId && (
        <NewDeckDialog
          initialStatus={creating}
          onClose={() => setCreating(false)}
          onCreate={async ({ name, status, overview, bracket, commander, artwork }) => {
            const deck = await createDeck(db, profileId, name, { newId: randomUUID }, { status });
            if (commander) await addCard(db, deck.id, commander, { section: 'main', commander: true });
            if (artwork) await saveCards(db, [artwork]);
            const changes = {
              ...(overview.trim() ? { overview: overview.trim() } : {}),
              ...(bracket !== null ? { bracketLevel: bracket } : {}),
              ...(artwork ? { artwork: artwork.id } : {}),
            };
            if (Object.keys(changes).length > 0) await updateDeck(db, deck.id, changes);
            setCreating(false);
            open(deck.id);
          }}
        />
      )}
    </Screen>
  );
}

/** The line above each bar with its count. */
const barLabel = 22;
/** Bar colors for the Colors across decks chart: soft versions of the five mana colors. */
const barColors = { W: '#f1ecc5', U: '#8fb2e0', B: '#9a8ab0', R: '#d4876a', G: '#8fb584' } as const;

/**
 * Statistics across your decks (docs/stats.md): wins and losses, recent games, top tags and colors.
 * Everything is sized to `width`, the space the section has (see stats-layout.ts).
 */
function CollectionStats(props: Omit<ComponentProps<typeof StatsPanels>, 'width'>) {
  const [width, setWidth] = useState(0);
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && (
        <SmoothItems>
          <StatsPanels width={width} {...props} />
        </SmoothItems>
      )}
    </View>
  );
}

/** The panels glide to their new places and sizes when the width changes, as when the iPad's sidebar opens. */
function StatsPanels({
  width,
  decks,
  games,
  gameArt,
  onOpenGame,
  selectedTags,
  onTag,
  selectedColors,
  onColor,
  selectedResults,
  onResult,
}: {
  width: number;
  decks: DeckSummary[];
  games: GameSummary[];
  gameArt: ReadonlyMap<string, string>;
  onOpenGame: (id: string) => void;
  selectedTags: string[];
  onTag: (tag: string) => void;
  selectedColors: string[];
  onColor: (color: string) => void;
  selectedResults: Result[];
  onResult: (result: Result) => void;
}) {
  const colors = usePalette();
  const layout = statsLayout(width, useSmallScreen());
  const { small, height } = layout;
  // On two rows, panels between sizes could wrap onto a third.
  const instant = !layout.oneRow;
  const summaries = decks.map((deck) => ({
    status: deck.status,
    colorIdentity: readColorIdentity(deck.color_identity),
    tags: readTagList(deck.tags),
  }));
  const counts = deckColorCounts(summaries);
  const barHeight = height - barLabel;
  // The most used tags come first, as many as fit beside the charts. A tag's width is known once it
  // has been drawn; until then it is a guess from its letters.
  const [tagWidths, setTagWidths] = useState<ReadonlyMap<string, number>>(new Map());
  const tagKey = (label: string, count: number) => `${small} ${label} ${count}`;
  const tags = fittingTags(topDeckTags(summaries), selectedTags, layout.tagsWidth, layout.tagRows, ({ label, count }) =>
    tagWidths.get(tagKey(label, count)) ?? label.length * (small ? 7 : 7.5) + (small ? 41 : 54),
  );
  const mostDecks = Math.max(1, ...Object.values(counts));
  const wins = decks.reduce((total, deck) => total + deck.wins, 0);
  const losses = decks.reduce((total, deck) => total + deck.losses, 0);
  const draws = decks.reduce((total, deck) => total + deck.draws, 0);
  // Tapping wins or losses on the ring narrows this list too, as in the plugin.
  const recent = games
    .filter((game) => {
      if (selectedResults.length === 0) return true;
      const outcome = yourOutcome(game);
      return selectedResults.some((result) =>
        result === 'wins' ? outcome === 'win' : result === 'losses' ? outcome === 'loss' : game.status === 'drawn',
      );
    })
    .slice(0, layout.games);
  return (
    <SmoothSize sizes={{ gap: layout.gap, paddingLeft: layout.padding, paddingRight: layout.padding }} instant={instant} style={[styles.stats, layout.oneRow && styles.oneRow]}>
      <SmoothSize sizes={{ width: layout.ringWidth }} instant={instant} style={styles.statPanel}>
        <Text style={[styles.statTitle, { fontSize: layout.titleSize, color: colors.text }]}>Wins and losses</Text>
        <WinDonut size={height} instant={instant} small={small} wins={wins} draws={draws} losses={losses} selected={selectedResults} onSelect={onResult} />
      </SmoothSize>
      <SmoothSize sizes={{ width: layout.gamesWidth }} instant={instant} style={styles.statPanel}>
        <Text style={[styles.statTitle, { fontSize: layout.titleSize, color: colors.text }]}>
          {selectedResults.length === 1 ? ({ wins: 'Recent wins', draws: 'Recent draws', losses: 'Recent losses' } as const)[selectedResults[0]!] : 'Recent games'}
        </Text>
        {recent.length === 0 ? (
          <Body muted>Games you play with your decks will show here.</Body>
        ) : (
          <SmoothSize sizes={{ height }} instant={instant} style={styles.recent}>
            {recent.map((game) => (
              <SmoothItem key={game.id}>
                <GameTile game={game} art={gameArt} compact minHeight={gameHeight} brief={layout.gamesWidth < 300} onPress={() => onOpenGame(game.id)} />
              </SmoothItem>
            ))}
          </SmoothSize>
        )}
      </SmoothSize>
      <SmoothSize sizes={{ width: layout.tagsWidth }} instant={instant} style={styles.statPanel}>
        <Text style={[styles.statTitle, { fontSize: layout.titleSize, color: colors.text }]}>Top deck tags</Text>
        {tags.length === 0 ? (
          <Body muted>Tag your decks to see the ones you use most.</Body>
        ) : (
          <SmoothSize sizes={{ height: height + pipGap + pipSize(small) }} instant={instant} style={styles.tags}>
            {tags.map(({ label, count }) => {
              const selected = selectedTags.includes(label);
              return (
                <SmoothItem key={label} style={styles.statTagSpace}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Show decks tagged ${label}, ${count}`}
                    accessibilityState={{ selected }}
                    onPress={() => onTag(label)}
                    onLayout={(event) => {
                      const measured = Math.ceil(event.nativeEvent.layout.width);
                      const key = tagKey(label, count);
                      setTagWidths((current) => (current.get(key) === measured ? current : new Map(current).set(key, measured)));
                    }}
                    style={({ pressed }) => [
                      styles.statTag,
                      small && styles.smallStatTag,
                      { minHeight: tagHeight(small) },
                      { backgroundColor: selected ? colors.tint : mixColors(colors.surfaceRaised, colors.background, 0.3) },
                      pressed && styles.pressed,
                    ]}>
                    <Text numberOfLines={1} style={[styles.tagText, styles.statTagText, small && styles.smallTagText, { color: selected ? '#fff' : colors.text }]}>{label}</Text>
                    <View style={[styles.statTagCount, small && styles.smallStatTagCount, { backgroundColor: selected ? 'rgba(255,255,255,0.25)' : mixColors(colors.border, colors.background, 0.3) }]}>
                      <Text style={[styles.statTagCountText, { color: selected ? '#fff' : colors.text }]}>{count}</Text>
                    </View>
                  </Pressable>
                </SmoothItem>
              );
            })}
          </SmoothSize>
        )}
      </SmoothSize>
      <SmoothSize sizes={{ width: layout.barsWidth }} instant={instant} style={styles.statPanel}>
        <Text style={[styles.statTitle, { fontSize: layout.titleSize, color: colors.text }]}>Colors across decks</Text>
        <SmoothSize sizes={{ gap: layout.barGap }} instant={instant} style={styles.bars}>
          {(['W', 'U', 'B', 'R', 'G'] as const).map((color) => {
            const selected = selectedColors.includes(color);
            const dimmed = selectedColors.length > 0 && !selected;
            return (
              <SmoothSize key={color} sizes={{ width: layout.barWidth }} instant={instant}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Show decks using ${colorNames[color]}, ${counts[color]}`}
                  accessibilityState={{ selected }}
                  onPress={() => onColor(color)}
                  {...noHover}
                  style={styles.barColumn}>
                  {(state) => (
                    <>
                      <SmoothSize sizes={{ height }} instant={instant} style={styles.barTrack}>
                        <Text style={[styles.barCount, { color: selected ? colors.text : colors.textMuted }]}>{counts[color]}</Text>
                        {/* Only the bar brightens under the pointer, not the whole column. */}
                        <SmoothSize
                          sizes={{ height: (counts[color] / mostDecks) * barHeight }}
                          instant={instant}
                          style={[
                            styles.bar,
                            {
                              backgroundColor: dimmed ? colors.surfaceRaised : barColors[color],
                              borderColor: selected ? '#e6e6e6' : 'transparent',
                            },
                            isLit(state) && litBar,
                          ]}
                        />
                      </SmoothSize>
                      <View style={{ opacity: dimmed ? 0.4 : 1 }}>
                        <ManaPips identity={[color]} size={pipSize(small)} />
                      </View>
                    </>
                  )}
                </Pressable>
              </SmoothSize>
            );
          })}
        </SmoothSize>
      </SmoothSize>
    </SmoothSize>
  );
}

/** The size the ring is drawn at: its largest. */
const ringSize = 272;

/** A ring split between wins and losses, with the win rate in the middle (wins / (wins + losses), docs/stats.md). */
function WinDonut({
  wins,
  draws,
  losses,
  selected,
  onSelect,
  size: shownSize,
  instant,
  small,
}: {
  wins: number;
  draws: number;
  losses: number;
  selected: Result[];
  onSelect: (result: Result) => void;
  /** The ring's width and height. */
  size: number;
  /** Take a new size at once. */
  instant: boolean;
  /** A small phone: the legend's dots and words shrink with the ring. */
  small?: boolean;
}) {
  const colors = usePalette();
  /** Everything below is drawn at one size and scaled to the size shown. */
  const size = ringSize;
  const decided = wins + losses;
  const total = wins + draws + losses;
  const stroke = Math.round(size * 0.15);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  // Clockwise from the top: wins, then draws, then losses. Empty ones are left out.
  const segments = (
    [
      ['wins', wins, winColor],
      ['draws', draws, drawColor],
      ['losses', losses, lossColor],
    ] as const
  ).filter(([, count]) => count > 0);
  let start = 0;
  const arcs = segments.map(([result, count, color]) => {
    const arc = { result, color, start, length: (count / total) * circumference };
    start += arc.length;
    return arc;
  });
  // The ring's segments are buttons too: the one under the pointer brightens, and a tap filters by it.
  const [hovered, setHovered] = useState<Result>();
  const ring = useRef<ComponentRef<typeof Pressable>>(null);
  /** Which segment is at a point in the ring's box, measured clockwise from the top (the ring is turned a quarter). */
  const segmentAt = (x: number, y: number): Result | undefined => {
    const dx = x - center;
    const dy = y - center;
    const distance = Math.hypot(dx, dy);
    if (total === 0 || distance < radius - stroke / 2 - 4 || distance > radius + stroke / 2 + 4) return undefined;
    const along = (((Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * circumference;
    return arcs.find((arc) => along >= arc.start && along < arc.start + arc.length)?.result ?? arcs.at(-1)?.result;
  };
  const segmentFromEvent = (event: { nativeEvent: unknown }): Result | undefined => {
    const native = event.nativeEvent as { clientX?: number; clientY?: number; locationX?: number; locationY?: number };
    const node = ring.current as unknown as { getBoundingClientRect?: () => DOMRect } | null;
    if (Platform.OS === 'web' && native.clientX !== undefined && node?.getBoundingClientRect) {
      const box = node.getBoundingClientRect();
      const scale = size / box.width;
      return segmentAt((native.clientX - box.left) * scale, ((native.clientY ?? 0) - box.top) * scale);
    }
    return native.locationX !== undefined ? segmentAt(native.locationX, native.locationY ?? 0) : undefined;
  };
  const strokeFor = (result: Result, color: string) => {
    const base = selected.length > 0 && !selected.includes(result) ? dimColor : color;
    return hovered === result ? mixColors(base, '#ffffff', 0.25) : base;
  };
  // Where segments meet, a gap of even width is cut through the ring (a mask, so the panel shows through).
  const gap = 8 * (size / shownSize);
  const cut = (along: number) => {
    const angle = (along / circumference) * 2 * Math.PI;
    return (
      <Line
        key={along}
        x1={center}
        y1={center}
        x2={center + Math.cos(angle) * size}
        y2={center + Math.sin(angle) * size}
        stroke="black"
        strokeWidth={gap}
      />
    );
  };
  const label = `${wins} wins, ${draws > 0 ? `${draws} ${draws === 1 ? 'draw' : 'draws'}, ` : ''}${losses} losses`;
  return (
    <View style={styles.donutBox}>
      <SmoothScale size={shownSize} drawnSize={size} instant={instant}>
        <Pressable
          ref={ring}
          accessible
          accessibilityLabel={label}
          {...noHover}
          onPointerMove={(event) => setHovered(segmentFromEvent(event))}
          onHoverOut={() => setHovered(undefined)}
          onPress={(event) => {
            const segment = segmentFromEvent(event);
            if (segment) onSelect(segment);
          }}
          style={{ width: size, height: size, cursor: hovered ? 'pointer' : 'auto' }}>
          <Svg width={size} height={size} style={styles.donut}>
            <Defs>
              <Mask id="win-loss-gaps" x={0} y={0} width={size} height={size} maskUnits="userSpaceOnUse">
                <Rect x={0} y={0} width={size} height={size} fill="white" />
                {arcs.length > 1 && arcs.map((arc) => cut(arc.start))}
              </Mask>
            </Defs>
            {total === 0 ? (
              <Circle cx={center} cy={center} r={radius} stroke={colors.surfaceRaised} strokeWidth={stroke} fill="none" />
            ) : (
              <G mask="url(#win-loss-gaps)">
                {arcs.map((arc) => (
                  <Circle
                    key={arc.result}
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={strokeFor(arc.result, arc.color)}
                    strokeWidth={stroke}
                    fill="none"
                    strokeDasharray={arcs.length > 1 ? `${arc.length} ${circumference}` : undefined}
                    strokeDashoffset={arcs.length > 1 ? -arc.start : undefined}
                  />
                ))}
              </G>
            )}
          </Svg>
          <View style={styles.donutCenter} pointerEvents="none">
            {/* Draws don't count toward the win rate (docs/stats.md). */}
            <Text style={[styles.donutText, { color: colors.text, fontSize: Math.round(size * 0.16) }]}>{decided ? `${Math.round((wins / decided) * 100)}%` : '–'}</Text>
          </View>
        </Pressable>
      </SmoothScale>
      <View style={[styles.donutLegend, { maxWidth: Math.max(shownSize, 160) }]}>
        {(
          [
            ['wins', `${wins} wins`, winColor],
            ...(draws > 0 ? ([['draws', `${draws} ${draws === 1 ? 'draw' : 'draws'}`, drawColor]] as const) : []),
            ['losses', `${losses} losses`, lossColor],
          ] as const
        ).map(([result, text, color]) => {
          const active = selected.includes(result);
          const dimmed = selected.length > 0 && !active;
          return (
            <Pressable
              key={result}
              accessibilityRole="button"
              accessibilityLabel={`Show decks with ${result}`}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(result)}
              style={({ pressed }) => [
                styles.legendItem,
                { borderColor: active ? colors.tint : 'transparent' },
                pressed && styles.pressed,
              ]}>
              <View style={[styles.legendDot, { backgroundColor: dimmed ? dimColor : color }]} />
              <Text style={[styles.legendText, small && styles.smallLegendText, { color: dimmed ? colors.textMuted : colors.text }]}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

type Result = 'wins' | 'draws' | 'losses';

/** The list with the value added, or taken out if it was already there. */
function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

const minTileWidth = 300;
const tileGap = 16;
/** The space inside a deck tile, at its sides and between its parts. */
const tilePadding = 14;
const statusIcons = { ready: CircleCheck, wip: Wrench, archived: Archive } as const;
const statusLabels = { ready: 'Ready', wip: 'Work in progress', archived: 'Archived' } as const;
const winColor = '#5cc96b';
/** What the unselected part of a filtered chart turns to. */
const dimColor = '#666';
const colorNames: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const lossColor = '#e5534b';
/** Draws on the ring: amber, between the win green and the loss red, and unlike the grey of an unchosen segment. */
const drawColor = '#e0b33a';

/**
 * Tiles in columns, each column stacking its own tiles so taller tiles don't
 * leave gaps. Tiles go round the columns in order, so they read left to right.
 */
function Masonry({ columns, children }: { columns: number; children: ReactNode[] }) {
  const stacks = Array.from({ length: columns }, (_, column) => children.filter((_, index) => index % columns === column));
  return (
    <View style={styles.masonry}>
      {stacks.map((stack, column) => (
        <View key={column} style={styles.stack}>
          {stack}
        </View>
      ))}
    </View>
  );
}

function Disclosure({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const colors = usePalette();
  return (
    <View style={styles.disclosure}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.disclosureHeader}>
        {open ? <ChevronDown size={20} color={colors.text} /> : <ChevronRight size={20} color={colors.text} />}
        <Text style={[styles.disclosureTitle, { color: colors.text }]}>{label}</Text>
      </Pressable>
      {open && children}
    </View>
  );
}

/** The New deck tile, square like a deck's tile. */
function NewDeckTile({ label, onPress }: { label: string; onPress: () => void }) {
  return <NewTile label={label} text="New deck" onPress={onPress} style={styles.newTile} />;
}

function DeckTile({
  deck,
  art,
  selectedTags,
  onTag,
  onPress,
  onMenu,
}: {
  deck: DeckSummary;
  art?: string;
  selectedTags: string[];
  onTag: (tag: string) => void;
  onPress: () => void;
  /** Right click or press and hold: show the tile's menu at this point. */
  onMenu: (point: { x: number; y: number }) => void;
}) {
  const colors = usePalette();
  const StatusIcon = statusIcons[deck.status as keyof typeof statusIcons] ?? Wrench;
  const [hovered, setHovered] = useState(false);
  const tags = readTagList(deck.tags);
  // The whole tile opens the deck, but its tags are buttons of their own, and a
  // button can't hold buttons. So the tile's button lies behind its content,
  // which lets taps through everywhere except on the tags.
  return (
    <View
      style={[
        styles.tile,
        { backgroundColor: colors.surface, borderColor: hovered ? colors.tint : colors.border },
        hovered && { boxShadow: `0 0 0 1px ${colors.tint}` },
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${deck.name}`}
        onPress={onPress}
        onLongPress={holdOpensMenu ? () => onMenu({ x: 0, y: 0 }) : undefined}
        {...menuTrigger(onMenu)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={({ pressed }) => [StyleSheet.absoluteFill, pressed && { backgroundColor: 'rgba(255,255,255,0.04)' }]}
      />
      <View pointerEvents="box-none">
        {art ? (
          <View pointerEvents="none">
            <ArtImage source={{ uri: art }} style={styles.art} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
          </View>
        ) : (
          <View pointerEvents="none" style={[styles.art, styles.artPlaceholder, { backgroundColor: colors.surfaceRaised }]}>
            <Layers size={32} color={colors.textMuted} />
          </View>
        )}
      </View>
      <View style={styles.details} pointerEvents="box-none">
        <View pointerEvents="none" style={styles.detailsTop}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: colors.text }]}>{deck.name}</Text>
            <ManaPips identity={readColorIdentity(deck.color_identity)} size={20} />
          </View>
          <View style={styles.commanderRow} accessible accessibilityLabel={statusLabels[deck.status as keyof typeof statusLabels]}>
            <StatusIcon size={16} color={colors.textMuted} />
            <Text numberOfLines={1} style={[styles.commander, { color: colors.textMuted }]}>
              {deck.commander_names ?? 'No commander yet'}
            </Text>
          </View>
          {!!deck.overview && <Text style={[styles.overview, { color: colors.text }]}>{deck.overview}</Text>}
        </View>
        {tags.length > 0 && (
          // Every tag on one line, which scrolls sideways when they don't fit.
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tagLine} contentContainerStyle={styles.tileTags}>
            {tags.map((tag) => {
              const selected = selectedTags.includes(tag);
              return (
                <Pressable
                  key={tag}
                  accessibilityRole="button"
                  accessibilityLabel={`Show decks tagged ${tag}`}
                  accessibilityState={{ selected }}
                  onPress={() => onTag(tag)}
                  style={({ pressed }) => [
                    styles.tag,
                    { backgroundColor: selected ? colors.tint : colors.surfaceRaised },
                    pressed && styles.pressed,
                  ]}>
                  <Text style={[styles.tagText, { color: selected ? '#fff' : colors.text }]}>{tag}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
      <View pointerEvents="none" style={[styles.record, { borderTopColor: colors.border }]}>
        <View style={styles.tally} accessible accessibilityLabel={`${deck.wins} wins, ${deck.losses} losses`}>
          <Trophy size={16} color={winColor} />
          <Text style={[styles.tallyText, { color: winColor }]}>{deck.wins}</Text>
          <Swords size={16} color={lossColor} style={styles.lossIcon} />
          <Text style={[styles.tallyText, { color: lossColor }]}>{deck.losses}</Text>
        </View>
        <Text style={[styles.games, { color: colors.textMuted }]}>
          {deck.bracket_level ? `Bracket ${deck.bracket_level}` : 'Unclassified'}
        </Text>
      </View>
    </View>
  );
}

export interface NewDeck {
  name: string;
  status: DeckStatus;
  overview: string;
  bracket: number | null;
  commander?: PrintedCard;
  artwork?: PrintedCard;
}

/**
 * The New deck form: a name, then optionally the commander (a Scryfall search),
 * the art for the tile, an overview, the status (Ready or Work in progress,
 * starting on the section it was opened from) and the bracket.
 */
function NewDeckDialog({
  initialStatus,
  onClose,
  onCreate,
}: {
  initialStatus: DeckStatus;
  onClose: () => void;
  onCreate: (deck: NewDeck) => Promise<void>;
}) {
  const colors = usePalette();
  const [name, setName] = useState('');
  const [overview, setOverview] = useState('');
  const [status, setStatus] = useState<DeckStatus>(initialStatus);
  const [bracket, setBracket] = useState<number | null>(null);
  const [commander, setCommander] = useState<PrintedCard>();
  const [artwork, setArtwork] = useState<PrintedCard>();
  const [choosingArt, setChoosingArt] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<PrintedCard[]>();
  const [searching, setSearching] = useState(false);
  const [hideUniversesBeyond, setHideUniversesBeyond] = useHideUniversesBeyond();
  const [error, setError] = useState<string>();
  // A commander alone is enough: the deck takes its name.
  const deckName = name.trim() || commander?.name || '';
  const create = () =>
    onCreate({ name: deckName, status, overview, bracket, commander, artwork }).catch((reason: unknown) => setError(describeError(reason)));
  const find = async (hide = hideUniversesBeyond) => {
    if (!search.trim()) return;
    setSearching(true);
    setError(undefined);
    try {
      const page = await scryfall.search(`${search} is:commander`, { hideUniversesBeyond: hide });
      setResults(page.cards.slice(0, 8));
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setSearching(false);
    }
  };
  // On iPhone Duo the form is a page of its own: Cancel and a Create checkmark sit in the side bar.
  useToolbarBack(isNativeChrome ? { label: 'Cancel', sfSymbol: 'xmark', onPress: onClose } : undefined);
  useToolbarActions(isNativeChrome ? [saveAction(create, !deckName, 'Create')] : [], `new-deck-${deckName ? 'ok' : 'empty'} ${status} ${bracket} ${commander?.id} ${artwork?.id}`);
  const art = (artwork ?? commander)?.artCrop;
  const form = (
    <>
      {choosingArt && (
        <ArtworkPicker
          commanders={commander ? [{ id: commander.id, card: commander, printing_id: commander.id }] : []}
          onChoose={async (printing) => setArtwork(printing)}
          onUseCommander={async () => setArtwork(undefined)}
          onClose={() => setChoosingArt(false)}
        />
      )}
      <TextField
        label="Name"
        value={name}
        onChangeText={(text) => {
          setName(text);
          setError(undefined);
        }}
        maxLength={deckNameLimit}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={create}
        placeholder={commander?.name ?? 'Goblin Party'}
        error={error}
      />
      <DialogText muted>Commander (optional)</DialogText>
      {commander && (
        <View style={styles.chosen}>
          {commander.artCrop && <ArtImage source={{ uri: commander.artCrop }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />}
          <Text style={[styles.resultName, { color: colors.text }]}>{commander.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Remove the commander" onPress={() => setCommander(undefined)} hitSlop={8}>
            <X size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      )}
      <TextField
        label="Find a commander"
        clearable
        value={search}
        onChangeText={(text) => {
          setSearch(text);
          if (!text) setResults(undefined);
        }}
        onSubmitEditing={() => void find()}
        returnKeyType="search"
        autoCorrect={false}
        placeholder="Card name"
      />
      <UniversesBeyondToggle
        value={hideUniversesBeyond}
        onChange={(hide) => {
          setHideUniversesBeyond(hide);
          if (results) void find(hide);
        }}
      />
      {searching && <ActivityIndicator />}
      {results?.length === 0 && <DialogText muted>No commanders found.</DialogText>}
      {results?.map((card) => (
        <Pressable
          key={card.id}
          accessibilityRole="button"
          accessibilityLabel={`Choose ${card.name}`}
          onPress={() => {
            setCommander(card);
            setResults(undefined);
            setSearch('');
          }}
          style={({ pressed }) => [styles.result, { borderColor: colors.border }, pressed && styles.pressed]}>
          {card.artCrop && <ArtImage source={{ uri: card.artCrop }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />}
          <Text style={[styles.resultName, { color: colors.text }]}>{card.name}</Text>
        </Pressable>
      ))}
      <DialogText muted>Deck artwork (optional)</DialogText>
      <View style={styles.chosen}>
        {art ? (
          <ArtImage source={{ uri: art }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />
        ) : (
          <View style={[styles.thumb, { backgroundColor: colors.surfaceRaised }]} />
        )}
        <Text style={[styles.resultName, { color: colors.textMuted }]}>
          {artwork ? artwork.name : commander ? 'The commander’s art' : 'None yet'}
        </Text>
        <DialogButton fit label="Browse art" icon={ImageIcon} onPress={() => setChoosingArt(true)} />
      </View>
      <TextField
        label="Overview (optional)"
        value={overview}
        onChangeText={setOverview}
        multiline
        placeholder="What the deck does and how it wins."
        style={styles.overviewField}
      />
      <DialogText muted>Status</DialogText>
      <DeckStatusMenu status={status} onChange={setStatus} exclude={['archived']} />
      <BracketPicker value={bracket} onChange={setBracket} />
      {!isNativeChrome && (
        <DialogActions>
          <DialogButton label="Cancel" onPress={onClose} />
          <DialogButton label="Create" kind="primary" disabled={!deckName} onPress={create} />
        </DialogActions>
      )}
    </>
  );
  if (isNativeChrome) return <View style={styles.newDeckPage}>{form}</View>;
  return (
    <Dialog title="New deck" onClose={onClose}>
      {form}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  gallery: { gap: spacing.md },
  newDeckPage: { gap: spacing.md },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 6, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 64, height: 46, borderRadius: 4 },
  resultName: { fontSize: 15, fontWeight: '600', flexShrink: 1, flex: 1 },
  disclosure: { gap: spacing.md },
  disclosureHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' },
  disclosureTitle: { fontSize: 22, fontWeight: '700' },
  clearTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  clearTagText: { fontSize: 14, fontWeight: '600' },
  masonry: { flexDirection: 'row', alignItems: 'flex-start', gap: tileGap },
  stack: { flex: 1, minWidth: 0, gap: tileGap },
  tile: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    // The hover outline (border plus a 1px ring, 2px in all) fades in and out.
    ...Platform.select({
      web: { transitionProperty: 'border-color, box-shadow', transitionDuration: '180ms', transitionTimingFunction: 'ease' } as object,
      default: {},
    }),
  },
  // The plugin's cover shape: shorter than Scryfall's art crop, which trims the legend crown off borderless art.
  art: { width: '100%', aspectRatio: 32 / 19 },
  artPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  // One spacing, the tile's side padding, sets every gap: above the name, below the commander, overview and tags, and around the record row.
  details: { padding: tilePadding, gap: tilePadding },
  detailsTop: { gap: tilePadding },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1, fontSize: 22, fontWeight: '700' },
  commanderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 - tilePadding },
  commander: { flex: 1, fontSize: 14 },
  overview: { fontSize: 15, lineHeight: 21 },
  // The tags run to the tile's edges, so they scroll out of sight under its border instead of stopping short.
  tagLine: { marginHorizontal: -tilePadding, flexGrow: 0 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: tagGap },
  tileTags: { flexDirection: 'row', gap: 6, paddingHorizontal: tilePadding },
  tag: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 20, alignItems: 'flex-start', marginBottom: 16 },
  // Until the panels have their new sizes, the last one runs past the edge instead of dropping to a second row.
  oneRow: { flexWrap: 'nowrap' },
  statPanel: { gap: 14, flexShrink: 0 },
  recent: { gap: recentGap },
  statTitle: { fontWeight: '700' },
  statTagSpace: { maxWidth: '100%' },
  statTag: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: 14, paddingRight: 8, borderRadius: 999 },
  statTagCount: { minWidth: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  statTagCountText: { fontSize: 13, fontWeight: '700' },
  statTagText: { flexShrink: 1 },
  smallStatTag: { gap: 6, paddingVertical: 4, paddingLeft: 10, paddingRight: 5 },
  smallStatTagCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5 },
  smallTagText: { fontSize: 13 },
  smallLegendText: { fontSize: 13 },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  barColumn: { alignItems: 'center', gap: pipGap },
  barTrack: { width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '100%', borderRadius: 6, borderWidth: 2, minHeight: 2 },
  barCount: { fontSize: 14, marginBottom: 2, fontVariant: ['tabular-nums'] },
  donutBox: { gap: 10, alignItems: 'center' },
  donut: { transform: [{ rotate: '-90deg' }] },
  donutCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  donutText: { fontSize: 39, fontWeight: '600' },
  donutLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, justifyContent: 'center' },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 7,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 14 },
  tagText: { fontSize: 14, fontWeight: '500' },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: tilePadding,
    paddingHorizontal: tilePadding,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tallyText: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  lossIcon: { marginLeft: 8 },
  games: { fontSize: 14 },
  newTile: { aspectRatio: 1 },
  fade: Platform.select({
    web: {
      transitionProperty: 'opacity, background-color, color',
      transitionDuration: '200ms',
      transitionTimingFunction: 'ease',
    } as object,
    default: {},
  }),
  overviewField: { minHeight: 80, textAlignVertical: 'top' },
  pressed: { opacity: 0.7 },
});
