import {
  type DeckChanges,
  type EntryEdit,
  type MaybeboardCategory,
  addMaybeboardCategory,
  deleteDeck,
  deleteMaybeboardCategory,
  renameMaybeboardCategory,
  getCards,
  saveCards,
  readSetting,
  updateDeck,
  writeSetting,
} from '@cluestone/db';
import { useAppSettings } from '@/components/app-settings';
import { DeckBanner, useBannerTextShadow } from '@/components/deck/deck-banner';
import { type PrintedCard, commanderWarnings, companionCheck, formatPrice, mainCount, totalPrice } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import {
  Archive,
  ArrowDownToLine,
  ChevronLeft,
  CircleCheck,
  EllipsisVertical,
  LayoutGrid,
  List,
  ArrowDownUp,
  ListFilter,
  Plus,
  SquareDashedMousePointer,
  Trash2,
  Wrench,
} from 'lucide-react-native';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, type StyleProp, StyleSheet, Text, View, type ViewStyle, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { type MenuItem, type MenuPoint, useMenu } from '@/components/context-menu';

import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { ConfirmDialog, NoticeDialog, keyboardScroll } from '@/components/dialog';
import { Body, Card } from '@/components/screen';
import { BulkRolesDialog, BulkStatusesDialog, type LabelChange, SelectionBar } from '@/components/deck/bulk-edit';
import { CardDialog } from '@/components/deck/card-dialog';
import { CardLabels } from '@/components/deck/card-labels';
import { useCardPreview } from '@/components/deck/card-preview';
import {
  type CardView,
  CardProblems,
  DeckCards,
  cardElementPrefix,
  cardViews,
  cardNodes,
  cardWidthFor,
  groupEntries,
  tokenGroups,
  highlightTiming,
  toDeckCard,
} from '@/components/deck/deck-cards';
import {
  type CardFilter,
  DeckSettingsDialog,
  FilterDialog,
  MoreMenu,
  isFiltering,
  matchesFilter,
  noFilter,
} from '@/components/deck/deck-dialogs';
import { PrintDialog } from '@/components/deck/print-dialog';
import { ExportDialog, ImportDialog } from '@/components/deck/deck-text-dialogs';
import { ShareDialog } from '@/components/deck/share-dialog';
import { CategoryDialog, type DropTarget, MaybeboardSection, TokensSection, type Moving, MoveToCategoryDialog, maybeboardGroups } from '@/components/deck/maybeboard';
import { CommanderPane, DeckStats } from '@/components/deck/info-pane';
import { FoldSection } from '@/components/fold-section';
import { DeckRevisions } from '@/components/deck/deck-revisions';
import { DeckGames } from '@/components/games/deck-games';
import { useCardRoles } from '@/components/card-roles';
import { useCustomStatuses } from '@/components/custom-statuses';
import { useStatusChoices } from '@/components/deck/filter-choices';
import { canResizeSidebar, SidebarResizer, useSidebarWidth } from '@/components/deck/sidebar-resizer';
import { type ToolbarAction, useToolbarActions, useToolbarBack } from '@/components/toolbar-actions';
import { useToolbarInset } from '@/components/toolbar-inset';
import { ListControls } from '@/components/deck/list-controls';
import { type DeckSort, type SortKey, defaultSort, isDefaultSort, readSort, sortKeys, sortLabels, withPrimary, withSecondary } from '@/components/deck/deck-sort';
import { type SortGroup, SortButton, SortDialog } from '@/components/sort-menu';
import { useSavedChoice } from '@/components/use-saved-choice';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { useCardRoleIndex } from '@/data/card-roles';
import { describeError } from '@/components/error-details';
import { scryfall } from '@/data/scryfall';
import { type ListEntry, addTokens, companionSettingKey, annotateCard, changeDeckList, importCards, loadDeckList, moveToCategory } from '@/data/deck-list';
import { useQuery } from '@/data/use-query';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Editing = 'more' | 'settings' | 'filter' | 'delete' | 'import' | 'export' | 'print' | 'share' | 'statuses' | 'roles' | 'sort';

const viewIcons = { grid: LayoutGrid, list: List };
const viewSymbols = { grid: 'square.grid.2x2', list: 'list.bullet' } as const;
const statusIcons = { ready: CircleCheck, wip: Wrench, archived: Archive };
const statusLabels = {
  ready: 'Ready',
  wip: 'Work in progress',
  archived: 'Archived',
};

/**
 * A deck's page, laid out like the plugin's: the toolbar carries Add card,
 * Filter, the views (Grid, List) and More (Deck settings, Log game,
 * Import, Export). The cards fill the page as big images, grouped by type;
 * the sidebar shows the commanders and the deck stats (on a phone, the
 * commanders come first and the stats last). Tap a card to change it; hold
 * Option or Alt over one to see it larger.
 */
export default function DeckScreen() {
  // `card`: an entry to scroll to and highlight for a moment, as from the home page's Card spotlight.
  // With `open` its card view opens first, as from a card named in a note, and the list shows where it is once that closes.
  const { id, card: spotlit, open: openSpotlit } = useLocalSearchParams<{ id: string; card?: string; open?: string }>();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const halo = useBannerTextShadow();
  const inset = useToolbarInset();
  const { width, height } = useWindowDimensions();
  const wide = width >= 1000;
  const compact = width < 700;
  // Between a phone and the sidebar layout (iPhone Duo open, either way up), the stats sit
  // beside the commanders at the top instead of after the whole list.
  const beside = !wide && width >= 600;
  const [sidebarWidth, setSidebarWidth, saveSidebarWidth] = useSidebarWidth(width);
  const { data, error, reload } = useQuery(() => loadDeckList(db, id), id);
  // Renaming or deleting a custom status changes cards' statuses, so the list reloads.
  const { revision: statusRevision } = useCustomStatuses();
  const firstRevision = useRef(statusRevision);
  useEffect(() => {
    if (statusRevision !== firstRevision.current) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusRevision]);
  const entries = useMemo(() => data?.entries ?? [], [data]);
  const deckCards = useMemo(() => entries.map(toDeckCard), [entries]);
  const count = mainCount(deckCards);
  const { currency, deckBanner } = useAppSettings();
  const price = useMemo(() => totalPrice(entries.filter((entry) => entry.section === 'main'), currency), [entries, currency]);
  const roleIndex = useCardRoleIndex();
  const { define: defineRoles, defineFor, addToDeck, revision: roleRevision } = useCardRoles();
  const roleLabels = useMemo(() => defineFor(id)(deckCards), [defineFor, id, deckCards]);
  const allRoleLabels = useMemo(() => defineRoles(deckCards), [defineRoles, deckCards]);
  const useRole = (roleId: string) => void addToDeck(id, roleId);
  const firstRoleRevision = useRef(roleRevision);
  useEffect(() => {
    if (roleRevision !== firstRoleRevision.current) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleRevision]);
  // Every card in the list, deck and maybeboard, for linking the names in a card's note.
  const noteCards = useMemo(
    () => entries.flatMap((entry) => (entry.card ? [{ key: entry.id, name: entry.card.name, image: entry.card.images[0]?.normal }] : [])),
    [entries],
  );
  const customStatuses = useMemo(() => [...new Set(entries.flatMap((entry) => entry.annotation?.statuses ?? []))], [entries]);
  // The companion is named by a setting (its Oracle ID) and kept in the tokens section, outside the 100 cards.
  const companionKey = companionSettingKey(id);
  const { data: companionOracle } = useQuery(() => readSetting<string | null>(db, companionKey, null), companionKey);
  const companion = companionOracle ? entries.find((entry) => entry.section === 'tokens' && entry.card?.oracleId === companionOracle) : undefined;
  // The primary commander (see below), by Oracle ID, kept as a setting.
  const primaryKey = `deck-primary-commander:${id}`;
  const { data: primaryOracle, reload: reloadPrimary } = useQuery(() => readSetting<string | null>(db, primaryKey, null), primaryKey);
  const companionNote = useMemo(() => {
    if (!companion?.card) return undefined;
    const main = entries.flatMap((entry, index) => (entry.section === 'main' && entry.card ? [{ entry, info: deckCards[index]!.card }] : []));
    return companionCheck(
      deckCards[entries.indexOf(companion)]!.card,
      main.filter(({ entry }) => entry.commander === 1).map(({ info }) => info),
      main.flatMap(({ entry, info }) => Array.from({ length: Math.max(1, entry.quantity) }, () => info)),
    );
  }, [companion, entries, deckCards]);
  const addCommander = () => router.push(`/decks/${id}/add?as=commander`);
  const addCompanion = () => router.push(`/decks/${id}/add?as=companion${companionOracle ? `&previous=${companionOracle}` : ''}`);
  const warnings = useMemo(() => {
    const primaryIndex = entries.findIndex((entry) => entry.commander === 1 && entry.section === 'main' && entry.card?.oracleId === primaryOracle);
    const found = commanderWarnings(deckCards, primaryIndex >= 0 ? deckCards[primaryIndex] : undefined);
    const map = new Map(entries.map((entry, index) => [entry.id, found.get(deckCards[index]!)]));
    if (companion && companionNote?.problems.length) map.set(companion.id, companionNote.problems.join(' · '));
    return map;
  }, [entries, deckCards, companion, companionNote, primaryOracle]);
  const identity = useMemo(() => readColorIdentity(data?.deck?.color_identity ?? null), [data]);
  const commanders = entries.filter((entry) => entry.commander === 1 && entry.section === 'main');
  // The banner's art: the deck's chosen artwork, else its first commander's.
  const coverId = data?.deck?.artwork ?? undefined;
  const { data: coverArt } = useQuery(async () => (coverId ? (await getCards(db, [coverId])).get(coverId)?.artCrop : undefined), coverId ?? '');
  // Custom art: chosen artwork that isn't just a commander's own (Use Commander artwork with two commanders keeps that
  // commander's printing). A different printing of the same commander counts as custom.
  const customArt =
    !!coverId && !!coverArt && !commanders.some((entry) => entry.printing_id === coverId || entry.card?.artCrop === coverArt);
  const bannerArt =
    deckBanner === 'off' || (deckBanner === 'custom' && !customArt) ? undefined : (coverArt ?? commanders[0]?.card?.artCrop);
  // Shorter where height is tight (a phone held sideways).
  // Otherwise it scales with the page's width (the art takes about 70% of it), up to 1000, and not under 220.
  const paneWidth = width - (wide ? sidebarWidth : 0);
  const bannerHeight = height < 500 ? 130 : Math.min(1000, Math.max(220, Math.round((paneWidth * 0.7) / 1.37)));
  // With two commanders, the primary one (by Oracle ID, so it holds across printings and
  // revisions) shows in front. It's kept as a setting, so it syncs without a new column.
  const primaryId = commanders.find((entry) => entry.card?.oracleId === primaryOracle)?.id;

  const scrollRef = useRef<{ scrollTo(options: { y: number; animated: boolean }): void; getInnerViewRef(): unknown }>(null);
  const viewportHeight = useRef(0);
  const [fadedFor, setFadedFor] = useState<string>();
  /**
   * The card open in the card dialog. Saving a card in a list that has been played copies the list into
   * a new version with new entry ids, so the card is also found again by its Oracle card and section.
   */
  const [openCard, setOpenCard] = useState<{ id: string; oracleId?: string; section: string }>();
  const setOpenEntry = (entryId: string | undefined) => {
    const entry = entryId === undefined ? undefined : entries.find((candidate) => candidate.id === entryId);
    setOpenCard(entry && { id: entry.id, oracleId: entry.card?.oracleId, section: entry.section });
  };
  const [linkOpened, setLinkOpened] = useState<string>();
  const linkWaiting = !!openSpotlit && linkOpened !== spotlit;
  const highlighted = spotlit && spotlit !== fadedFor && !linkWaiting && !openCard ? spotlit : undefined;
  if (linkWaiting && entries.some((entry) => entry.id === spotlit)) {
    setLinkOpened(spotlit);
    setOpenEntry(spotlit);
  }
  const highlightFound = highlighted !== undefined && entries.some((entry) => entry.id === highlighted);
  useEffect(() => {
    if (!highlightFound || !highlighted) return;
    // Once the cards are laid out, bring the card into the middle of the page (web).
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const scrollNative = () => {
      const view = cardNodes.get(highlighted);
      const inner = scrollRef.current?.getInnerViewRef();
      if (!view || !inner) {
        // The cards appear once the page has measured its width; ask again for a moment.
        if (++attempts < 10) retry = setTimeout(scrollNative, 300);
        return;
      }
      view.measureLayout(
        inner,
        (_x, y, _width, height) => scrollRef.current?.scrollTo({ y: Math.max(0, y - (viewportHeight.current - height) / 2), animated: true }),
        () => {},
      );
    };
    const scroll = setTimeout(() => {
      if (typeof document === 'undefined') scrollNative();
      else document.getElementById(cardElementPrefix + highlighted)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, Platform.OS === 'web' ? 150 : 400);
    // The highlight fades in once the scroll is under way, stays, then fades out (highlightTiming); then it's taken away.
    const { delay, fadeIn, hold, fadeOut } = highlightTiming;
    const fade = setTimeout(() => setFadedFor(highlighted), delay + fadeIn + hold + fadeOut + 100);
    return () => {
      clearTimeout(scroll);
      clearTimeout(retry);
      clearTimeout(fade);
    };
  }, [highlightFound, highlighted]);

  const [view, setView] = useState<CardView>('grid');
  const [filter, setFilter] = useState<CardFilter>(noFilter);
  const filtering = isFiltering(filter);
  // How the cards are grouped and ordered, kept between visits.
  const [sort, setSort] = useSavedChoice<DeckSort>('deckSort', defaultSort, readSort);
  const sortChoices = (keys: readonly SortKey[]) => keys.map((key) => ({ value: key, label: sortLabels[key] }));
  const sortGroups: SortGroup[] = [
    { title: 'Group by', options: sortChoices(sortKeys), value: sort.primary, onChange: (value) => setSort(withPrimary(sort, value as SortKey)),
      descending: sort.primaryDescending,
      onDirection: (primaryDescending) => setSort({ ...sort, primaryDescending }),
    },
    {
      title: 'Then by',
      options: sortChoices(sortKeys.filter((key) => key !== sort.primary)),
      value: sort.secondary,
      onChange: (value) => setSort(withSecondary(sort, value as SortKey)),
      descending: sort.secondaryDescending,
      onDirection: (secondaryDescending) => setSort({ ...sort, secondaryDescending }),
    },
  ];
  const sorted = !isDefaultSort(sort);
  const shown = filtering ? entries.filter((entry, index) => matchesFilter(deckCards[index]!, filter, roleIndex, identity)) : entries;
  // The filters narrow the deck; the maybeboard always shows in full, by category, as in the plugin.
  const mainShown = shown.filter((entry) => entry.section !== 'maybeboard');
  const categories = useMemo(() => data?.categories ?? [], [data]);
  const maybeboard = useMemo(() => maybeboardGroups(entries, categories), [entries, categories]);
  const tokens = useMemo(() => tokenGroups(mainShown.filter((entry) => entry !== companion)), [mainShown, companion]);
  const tokenCount = tokens.reduce((total, group) => total + group.entries.reduce((sum, entry) => sum + entry.quantity, 0), 0);
  const maybeboardCount = maybeboard.reduce((total, group) => total + group.entries.reduce((sum, entry) => sum + entry.quantity, 0), 0);
  /** Maybeboard cards to move to a category, by entry id, while that dialog is open. */
  const [moveTargets, setMoveTargets] = useState<string[]>();
  const [editingCategory, setEditingCategory] = useState<MaybeboardCategory>();
  const opened: ListEntry | undefined = openCard
    ? (entries.find((entry) => entry.id === openCard.id) ??
      (openCard.oracleId
        ? entries.find((entry) => entry.card?.oracleId === openCard.oracleId && entry.section === openCard.section)
        : undefined))
    : undefined;
  // The order card view steps through. The deck: the commander(s), then the cards as listed (with any
  // filters), round again to the commander, so the commander is the anchor between the end and the
  // start. The maybeboard's cards go round among themselves, in their categories' order, as do the tokens.
  const cardOrder =
    opened?.section === 'maybeboard'
      ? maybeboard.flatMap((group) => group.entries)
      : opened?.section === 'tokens'
        ? tokens.flatMap((group) => group.entries)
        : [
            ...[...commanders].sort((a, b) => Number(b.id === primaryId) - Number(a.id === primaryId)),
            ...groupEntries(mainShown, sort).flatMap((group) => group.entries.filter((entry) => !(entry.commander === 1 && entry.section === 'main'))),
          ];
  const stepCard = (delta: 1 | -1) => {
    if (!opened || cardOrder.length < 2) return;
    const index = cardOrder.findIndex((entry) => entry.id === opened.id);
    const next = cardOrder[(Math.max(index, 0) + delta + cardOrder.length) % cardOrder.length];
    if (next) setOpenEntry(next.id);
  };
  const [editing, setEditing] = useState<Editing>();
  const close = () => setEditing(undefined);
  const { setHovered, preview } = useCardPreview();

  // Choosing several cards to change at once. Selecting turns on with the
  // toolbar button, a long press, a Command/Control/Shift-click or a drag.
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  // Commanders and the companion can be selected (for statuses, roles and removing), but never move to the maybeboard.
  const isCommanderEntry = (entry: ListEntry) => (entry.commander === 1 && entry.section === 'main') || entry === companion;
  const selection = entries.filter((entry) => selectedIds.has(entry.id));
  const movableSelection = selection.filter((entry) => !isCommanderEntry(entry));
  const choosing = selecting || selection.length > 0;
  const dragBase = useRef<ReadonlySet<string>>(new Set());
  const stopSelecting = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };
  const toggleSelected = (entry: ListEntry) => {
    const next = new Set(selectedIds);
    if (next.has(entry.id)) next.delete(entry.id);
    else next.add(entry.id);
    setSelectedIds(next);
  };
  // Escape stops selecting (web), unless a dialog is open to close first. On iOS and
  // Android `window` exists but has no addEventListener, so this checks the platform.
  useEffect(() => {
    if (Platform.OS !== 'web' || !choosing || editing || openCard) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSelecting(false);
      setSelectedIds(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choosing, editing, openCard]);
  const relabel = async (changes: LabelChange[]) => {
    for (const change of changes) await annotateCard(db, id, change.oracleId, change.changes);
    reload();
  };
  const allInMaybeboard = movableSelection.length > 0 && movableSelection.every((entry) => entry.section === 'maybeboard');
  const editList = async (edits: EntryEdit[], printing?: PrintedCard) => {
    if (printing) await saveCards(db, [printing]);
    await changeDeckList(db, id, edits);
    reload();
  };
  const change = async (changes: DeckChanges) => {
    await updateDeck(db, id, changes);
    reload();
  };
  const moveCards = async (entryIds: readonly string[], target: DropTarget) => {
    const cards = entries.filter((entry) => entryIds.includes(entry.id) && (entry.section === 'main' || entry.section === 'maybeboard'));
    if (target.kind === 'deck') {
      await editList(cards.filter((entry) => entry.section !== 'main').map((entry) => ({ kind: 'update', entryId: entry.id, changes: { section: 'main' } })));
      return;
    }
    // Into the maybeboard first, if they're in the deck, then into the category.
    const fromDeck = cards.filter((entry) => entry.section === 'main');
    if (fromDeck.length > 0)
      await changeDeckList(
        db,
        id,
        fromDeck.map((entry) => ({ kind: 'update', entryId: entry.id, changes: { section: 'maybeboard', commander: false } })),
      );
    await moveToCategory(db, id, cards, target.id);
    reload();
  };
  const [identifying, setIdentifying] = useState(false);
  const [identified, setIdentified] = useState<string>();
  // Finds the tokens and game aids the deck's cards make (Scryfall's linked parts) and adds one of each that isn't here yet.
  const identifyTokens = async () => {
    setIdentifying(true);
    try {
      const sources = [...new Set(entries.filter((entry) => entry.section !== 'tokens').map((entry) => entry.printing_id))];
      const found = await scryfall.relatedTokens(sources);
      const added = await addTokens(db, id, found);
      if (added > 0) reload();
      setIdentified(
        added > 0
          ? `Added ${added} ${added === 1 ? 'token' : 'tokens'}.`
          : found.length > 0
            ? 'The deck already has every token its cards make.'
            : 'Scryfall lists no tokens for these cards.',
      );
    } catch (reason) {
      setIdentified(describeError(reason));
    } finally {
      setIdentifying(false);
    }
  };
  const moving: Moving = {
    onChoose: (entry) => setMoveTargets([entry.id, ...(selectedIds.has(entry.id) ? movableSelection.filter((other) => other.section === 'maybeboard' && other.id !== entry.id).map((other) => other.id) : [])]),
    onDrop: (entryIds, target) => void moveCards(entryIds, target),
    // A selected card carries the rest of the selection with it; any other card goes alone.
    dragIds: (entry) => (selectedIds.has(entry.id) ? movableSelection.map((other) => other.id) : [entry.id]),
    onEditCategory: setEditingCategory,
  };
  const movingEntries = entries.filter((entry) => moveTargets?.includes(entry.id));
  const moveSelection = () =>
    void editList(
      movableSelection.map((entry) => ({
        kind: 'update',
        entryId: entry.id,
        changes: allInMaybeboard ? { section: 'main' } : { section: 'maybeboard', commander: false },
      })),
    );

  // Shortcuts and the right click / press and hold menu act on the card they're on, or on the whole
  // selection when that card is part of it.
  const statusChoicesFor = useStatusChoices();
  const { open: showMenu, element: menuElement } = useMenu();
  const [removeIds, setRemoveIds] = useState<string[]>();
  const hoveredEntry = useRef<string | undefined>(undefined);
  const targetsOf = (entry: ListEntry) => (selectedIds.has(entry.id) ? selection : [entry]);
  const changeQuantity = (targets: readonly ListEntry[], delta: number) =>
    editList(
      targets.map((entry): EntryEdit =>
        entry.quantity + delta < 1 ? { kind: 'remove', entryId: entry.id } : { kind: 'update', entryId: entry.id, changes: { quantity: entry.quantity + delta } },
      ),
    );
  const moveToSection = (targets: readonly ListEntry[], section: 'main' | 'maybeboard') =>
    editList(
      targets
        .filter((entry) => !isCommanderEntry(entry) && entry.section !== section && (entry.section === 'main' || entry.section === 'maybeboard'))
        .map((entry): EntryEdit => ({ kind: 'update', entryId: entry.id, changes: section === 'main' ? { section } : { section, commander: false } })),
    );
  const toggleStatus = (targets: readonly ListEntry[], status: string) => {
    const withOracle = targets.filter((entry) => entry.card);
    const all = withOracle.every((entry) => entry.annotation?.statuses.includes(status));
    const seen = new Set<string>();
    void relabel(
      withOracle.flatMap((entry) => {
        const oracleId = entry.card!.oracleId;
        if (seen.has(oracleId)) return [];
        seen.add(oracleId);
        const current = entry.annotation?.statuses ?? [];
        return [{ oracleId, changes: { statuses: all ? current.filter((value) => value !== status) : [...new Set([...current, status])] } }];
      }),
    );
  };
  const openCardMenu = (entry: ListEntry, point: MenuPoint) => {
    const targets = targetsOf(entry);
    const inDeck = targets.some((target) => target.section === 'main' && !isCommanderEntry(target));
    const inMaybeboard = targets.some((target) => target.section === 'maybeboard');
    const items: MenuItem[] = [];
    if (inMaybeboard) items.push({ label: 'Move to Deck', Icon: ArrowDownToLine, onPress: () => void moveToSection(targets, 'main') });
    if (inDeck) items.push({ label: 'Move to Maybeboard', Icon: Archive, onPress: () => void moveToSection(targets, 'maybeboard') });
    for (const status of statusChoicesFor([]).filter((choice) => choice.id !== 'game-changer'))
      items.push({
        label: status.label,
        color: status.color,
        checked: targets.every((target) => target.annotation?.statuses.includes(status.id)),
        separated: items.length > 0 && !items.some((item) => item.color),
        onPress: () => toggleStatus(targets, status.id),
      });
    items.push({
      label: selectedIds.has(entry.id) ? 'Deselect' : 'Select',
      Icon: SquareDashedMousePointer,
      separated: true,
      onPress: () => toggleSelected(entry),
    });
    items.push({ label: 'Delete', Icon: Trash2, destructive: true, onPress: () => setRemoveIds(targets.map((target) => target.id)) });
    showMenu({ title: targets.length > 1 ? `${targets.length} cards` : (entry.card?.name ?? 'Card'), point, items });
  };
  // Keyboard shortcuts while the pointer is over a card (web): - and + change the quantity; D and M move it to the Deck or Maybeboard.
  const shortcut = useRef<(key: string) => boolean>(() => false);
  useEffect(() => {
    shortcut.current = (key) => {
      const entry = entries.find((candidate) => candidate.id === hoveredEntry.current);
      if (!entry || (entry.commander === 1 && entry.section === 'main')) return false;
      const targets = targetsOf(entry);
      if (key === '-') void changeQuantity(targets, -1);
      else if (key === '+' || key === '=') void changeQuantity(targets, 1);
      else if (key === 'd') void moveToSection(targets, 'main');
      else if (key === 'm') void moveToSection(targets, 'maybeboard');
      else return false;
      return true;
    };
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || editing || openCard || removeIds) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (shortcut.current(event.key.toLowerCase())) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, openCard, removeIds]);

  const add: ToolbarAction = {
    key: 'add',
    label: 'Add card',
    Icon: Plus,
    sfSymbol: 'plus',
    primary: true,
    onPress: () => router.push(`/decks/${id}/add`),
  };
  const more: ToolbarAction = {
    key: 'more',
    label: 'More',
    Icon: EllipsisVertical,
    sfSymbol: 'ellipsis',
    onPress: () => setEditing('more'),
    // On iPhone Duo this is the system's overflow menu.
    menu: [
      { label: 'Deck settings', sfSymbol: 'gearshape', onPress: () => setEditing('settings') },
      { label: 'Log game', sfSymbol: 'square.and.pencil', onPress: () => logGame() },
      { label: 'Analysis', sfSymbol: 'chart.xyaxis.line', onPress: () => router.push(`/games?deck=${id}`) },
      { label: 'Import', sfSymbol: 'square.and.arrow.down', onPress: () => setEditing('import') },
      { label: 'Export', sfSymbol: 'square.and.arrow.up', onPress: () => setEditing('export') },
      { label: 'Print', sfSymbol: 'printer', onPress: () => setEditing('print') },
      { label: 'Share link', sfSymbol: 'link', onPress: () => setEditing('share') },
      { label: 'Delete deck', sfSymbol: 'trash', destructive: true, onPress: () => setEditing('delete') },
    ],
  };
  const actions: ToolbarAction[] = isNativeChrome
    ? // On iPhone Duo the side bar has Add card and More; Filter, the views and Select sit above the card list.
      [add, more]
    : [
        add,
        {
          key: 'filter',
          label: 'Filter cards',
          Icon: ListFilter,
          sfSymbol: 'line.3.horizontal.decrease',
          selected: filtering,
          onPress: () => setEditing('filter'),
        },
        {
          key: 'sort',
          label: 'Sort cards',
          Icon: ArrowDownUp,
          sfSymbol: 'arrow.up.arrow.down',
          selected: sorted,
          onPress: () => setEditing('sort'),
        },
        ...(compact
          ? []
          : cardViews.map((option) => ({
              key: option.id,
              label: `${option.label} view`,
              Icon: viewIcons[option.id],
              sfSymbol: viewSymbols[option.id],
              selected: view === option.id,
              onPress: () => setView(option.id),
            }))),
        {
          key: 'select',
          label: choosing ? 'Stop selecting' : 'Select cards',
          Icon: SquareDashedMousePointer,
          sfSymbol: 'checkmark.circle',
          selected: choosing,
          onPress: () => (choosing ? stopSelecting() : setSelecting(true)),
        },
        more,
      ];
  useToolbarActions(actions, `${id} ${view} ${filtering} ${sorted} ${compact} ${choosing}`);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/decks'));
  // On iPhone Duo Back is the first button in the side bar, so the page doesn't draw its own.
  useToolbarBack(isNativeChrome ? { label: 'Back to decks', onPress: back } : undefined);
  const logGame = () => router.push(`/games/log?deck=${id}`);

  // What the deck's cards and the maybeboard's share.
  const cardProps = {
    onOpen: (entry: ListEntry) => setOpenEntry(entry.id),
    onHover: setHovered,
    selected: selectedIds,
    highlighted,
    selecting: choosing,
    onSelect: toggleSelected,
    moving,
    onMenu: openCardMenu,
    onHoverEntry: (entryId: string | undefined) => {
      hoveredEntry.current = entryId;
    },
    onDragBegin: (additive: boolean) => {
      dragBase.current = additive ? selectedIds : new Set<string>();
    },
    onDragChange: (ids: string[]) => setSelectedIds(new Set([...dragBase.current, ...ids])),
  };

  const [columnWidth, setColumnWidth] = useState(0);
  const deck = data?.deck;
  const status = deck?.status as keyof typeof statusIcons | undefined;
  const StatusIcon = status ? statusIcons[status] : undefined;
  // The page's own width less its padding, for sizing commanders on a phone.
  const pageWidth = Math.min(width, 1800) - spacing.md * 2;
  // Beside the stats the commander is a little smaller, so more of the stats fit beside it.
  // Folded on iPhone Duo the commander fills the column (whose own width excludes the side bar).
  const foldedDuo = isNativeChrome && !wide && !beside;
  const commanderWidth = beside
    ? Math.min(250, Math.floor(pageWidth * 0.3))
    : foldedDuo && columnWidth > 0
      ? Math.floor(columnWidth)
      : Math.min(320, cardWidthFor(pageWidth));
  const commanderPane = deck && (
    <CommanderPane commanders={commanders} primaryId={primaryId} companion={companion} onAddCommander={addCommander} onAddCompanion={addCompanion} picking={{ selected: selectedIds, selecting: choosing, onSelect: toggleSelected, onMenu: openCardMenu }} width={commanderWidth} compact={beside} onOpen={(entry) => setOpenEntry(entry.id)} />
  );
  // Beside the commander, the stats are compact and the overview moves under the commander.
  const deckStats = deck && (
    <DeckStats
      cards={deckCards}
      identity={identity}
      roleIndex={roleIndex}
      roleLabels={roleLabels}
      overview={beside ? null : deck.overview}
      filter={filter}
      onFilter={setFilter}
      compact={beside}
      games={
        <>
          <DeckGames deckId={id} compact={beside} onLogGame={logGame} />
          <DeckRevisions deckId={id} compact={beside} />
        </>
      }
    />
  );

  return (
    <CardProblems.Provider value={warnings}>
    <PageSafeArea edges={pageEdges()} style={[styles.fill, { backgroundColor: colors.background }]}>
      <View style={styles.row}>
        <View style={styles.fill}>
        {/* Fixed behind the scrolling cards, not part of the scrolled content. */}
        {deck && bannerArt && <DeckBanner art={bannerArt} height={bannerHeight} bleedRight={!wide} />}
        <ScrollView
          ref={scrollRef as never}
          onLayout={(event) => {
            viewportHeight.current = event.nativeEvent.layout.height;
          }}
          style={styles.fill}
          {...keyboardScroll}
          contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined}
          contentContainerStyle={[styles.scroll, { paddingTop: (isNativeChrome ? 0 : inset) + spacing.sm, paddingBottom: choosing ? 120 : spacing.md }]}>
          <View style={styles.content}>
            <View style={styles.header}>
              {!isNativeChrome && (
                <Pressable accessibilityRole="button" accessibilityLabel="Back to decks" onPress={back} style={styles.iconButton} hitSlop={8}>
                  <ChevronLeft size={26} color={colors.text} />
                </Pressable>
              )}
              {deck && (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${deck.name}. Deck settings`}
                    onPress={() => setEditing('settings')}>
                    <Text numberOfLines={1} style={[styles.title, { color: colors.text }, halo]}>
                      {deck.name}
                    </Text>
                  </Pressable>
                  {StatusIcon && status && (
                    <Tooltip label={statusLabels[status]}>
                      <StatusIcon size={20} color={colors.textMuted} />
                    </Tooltip>
                  )}
                  <ManaPips identity={identity} />
                  <Text style={[styles.meta, { color: colors.textMuted }, halo]}>{count} / 100 cards</Text>
                  {price.total > 0 && (
                    <Text
                      accessibilityLabel={`Price estimate ${formatPrice(price.total, currency)}${price.unpriced ? `, not counting ${price.unpriced} cards without a price` : ''}`}
                      style={[styles.meta, { color: colors.textMuted }, halo]}>
                      ≈ {formatPrice(price.total, currency)}
                      {price.unpriced > 0 ? '+' : ''}
                    </Text>
                  )}
                  {!!deck.bracket_level && <Text style={[styles.meta, { color: colors.textMuted }, halo]}>Bracket {deck.bracket_level}</Text>}
                  {filtering && (
                    <Text style={[styles.meta, { color: colors.textMuted }, halo]}>
                      Showing{' '}
                      {mainShown
                        .filter((entry) => !(entry.commander === 1 && entry.section === 'main'))
                        .reduce((total, entry) => total + entry.quantity, 0)}
                    </Text>
                  )}
                  {filtering && (
                    <Pressable accessibilityRole="button" onPress={() => setFilter(noFilter)} hitSlop={8}>
                      <Text style={[styles.clear, { color: colors.tint }, halo]}>Clear filters</Text>
                    </Pressable>
                  )}
                </>
              )}
            </View>

            {error && <Body muted>Couldn’t load this deck: {error}</Body>}
            {data === null && <Body muted>This deck doesn’t exist anymore.</Body>}

            {deck && (
              <View style={styles.main} onLayout={(event) => setColumnWidth(event.nativeEvent.layout.width)}>
                {!wide && !beside && commanderPane}
                {foldedDuo && (
                  // Folded on Duo the stats sit under the commander, folded away until wanted.
                  <FoldSection title="Deck stats" large startOpen={false}>
                    {deckStats}
                  </FoldSection>
                )}
                {beside && (
                  <View style={styles.besideRow}>
                    <View style={[styles.besideCommander, { width: commanderWidth }]}>
                      {commanderPane}
                      {/* Folded at first here, so the stats and cards come first. */}
                      {!!deck.overview && (
                        <FoldSection title="Overview" compact startOpen={false}>
                          <Text style={[styles.besideOverview, { color: colors.text }]}>{deck.overview}</Text>
                        </FoldSection>
                      )}
                    </View>
                    <View style={styles.besideStats}>{deckStats}</View>
                  </View>
                )}
                {isNativeChrome && entries.length > 0 && (
                  <ListControls
                    filtering={filtering}
                    onFilter={() => setEditing('filter')}
                    sort={<SortButton groups={sortGroups} changed={sorted} />}
                    views={cardViews.map((option) => ({ key: option.id, label: `${option.label} view`, Icon: viewIcons[option.id], iconOnly: true }))}
                    view={view}
                    onView={setView}
                    choosing={choosing}
                    onChoose={() => (choosing ? stopSelecting() : setSelecting(true))}
                  />
                )}
                {entries.length === 0 ? (
                  <Card>
                    <Body>No cards yet.</Body>
                    <Body muted>
                      Tap Add card to search Scryfall for your commander and the rest of the deck, or Import in the ⋮ menu to paste a list.
                    </Body>
                  </Card>
                ) : (
                  <DeckCards view={view} groups={groupEntries(mainShown, sort)} {...cardProps} />
                )}
                {entries.length > 0 && (
                  <MaybeboardSection
                    count={maybeboardCount}
                    onAdd={() => router.push(`/decks/${id}/add?to=maybeboard`)}
                    onAddCategory={async (name) => {
                      await addMaybeboardCategory(db, id, name, randomUUID);
                      reload();
                    }}>
                    <DeckCards view={view} groups={maybeboard} {...cardProps} />
                  </MaybeboardSection>
                )}
                {entries.length > 0 && (
                  <TokensSection count={tokenCount} onAdd={() => router.push(`/decks/${id}/add?kind=tokens`)} onIdentify={() => void identifyTokens()} identifying={identifying}>
                    {tokens.length > 0 && <DeckCards view={view} groups={tokens} {...cardProps} moving={undefined} />}
                  </TokensSection>
                )}
                {!wide && !beside && !isNativeChrome && deckStats}
              </View>
            )}
          </View>
          <BottomInset />
        </ScrollView>
        </View>
        {deck && wide && (
          // The sidebar scrolls on its own, so the commanders and stats stay in reach while the cards scroll.
          <View style={[styles.aside, { width: sidebarWidth, borderColor: colors.border }]}>
          <ScrollView
            style={styles.fill}
            contentInsetAdjustmentBehavior={isNativeChrome ? 'automatic' : undefined}
            contentContainerStyle={[styles.asideContent, { paddingTop: (isNativeChrome ? 0 : inset) + spacing.sm }]}>
            <CommanderPane commanders={commanders} primaryId={primaryId} companion={companion} onAddCommander={addCommander} onAddCompanion={addCompanion} picking={{ selected: selectedIds, selecting: choosing, onSelect: toggleSelected, onMenu: openCardMenu }} width={Math.min(sidebarWidth - spacing.lg * 2, 360)} onOpen={(entry) => setOpenEntry(entry.id)} />
            <DeckStats
              cards={deckCards}
              identity={identity}
              roleIndex={roleIndex}
              roleLabels={roleLabels}
              overview={deck.overview}
              filter={filter}
              onFilter={setFilter}
              games={
                <>
                  <DeckGames deckId={id} onLogGame={logGame} />
                  <DeckRevisions deckId={id} />
                </>
              }
            />
            <BottomInset />
          </ScrollView>
          {canResizeSidebar ? <SidebarResizer width={sidebarWidth} onResize={setSidebarWidth} onResizeEnd={saveSidebarWidth} /> : null}
          </View>
        )}
      </View>
      {preview}
      {deck && choosing && (
        <SelectionBarArea style={[styles.selectionBar, wide && { right: sidebarWidth }]}>
          <SelectionBar
            count={selection.length}
            allInMaybeboard={allInMaybeboard}
            onStatuses={() => setEditing('statuses')}
            onRoles={() => setEditing('roles')}
            onMove={moveSelection}
            cannotMove={movableSelection.length === 0}
            onCategory={allInMaybeboard ? () => setMoveTargets(movableSelection.map((entry) => entry.id)) : undefined}
            onRemove={() => setRemoveIds(selection.map((entry) => entry.id))}
            onSelectAll={() =>
              setSelectedIds(
                new Set(shown.filter((entry) => !(entry.commander === 1 && entry.section === 'main')).map((entry) => entry.id)),
              )
            }
            onDone={stopSelecting}
          />
        </SelectionBarArea>
      )}
      {editing === 'statuses' && (
        <BulkStatusesDialog
          entries={selection}
          customStatuses={customStatuses}
          onChange={(changes) => void relabel(changes)}
          onClose={close}
        />
      )}
      {editing === 'roles' && (
        <BulkRolesDialog
          entries={selection}
          roleIndex={roleIndex}
          roleLabels={roleLabels}
          allRoleLabels={allRoleLabels}
          onUseRole={useRole}
          onChange={(changes) => void relabel(changes)}
          onClose={close}
        />
      )}
      {removeIds && (
        <ConfirmDialog
          title={`Remove ${removeIds.length} ${removeIds.length === 1 ? 'card' : 'cards'}?`}
          message="They come out of the deck. You can add them again later."
          confirmLabel="Remove"
          onConfirm={() =>
            void editList(removeIds.map((entryId) => ({ kind: 'remove', entryId }))).then(() => {
              setRemoveIds(undefined);
              stopSelecting();
            })
          }
          onClose={() => setRemoveIds(undefined)}
        />
      )}
      {menuElement}

      {opened && (
        <CardDialog
          // A fresh dialog for each card, so following a link in a note starts that card's own note.
          // Keyed by card rather than entry, so the dialog stays open when a save moves the card to a new list version.
          key={`${opened.section}:${opened.card?.oracleId ?? opened.id}`}
          entry={opened}
          deckId={id}
          onStep={cardOrder.length > 1 ? stepCard : undefined}
          warning={warnings.get(opened.id)}
          labels={
            opened.card
              ? (show) => (
                  <CardLabels
                    show={show}
                    name={opened.card!.name}
                    annotation={
                      opened.annotation ?? {
                        statuses: [],
                        addedRoles: [],
                        removedRoles: [],
                      }
                    }
                    roleIndex={roleIndex}
                    roleLabels={roleLabels}
                    allRoleLabels={allRoleLabels}
                    onUseRole={useRole}
                    customStatuses={customStatuses}
                    noteCards={noteCards.filter((card) => card.key !== opened.id)}
                    onOpenCard={setOpenEntry}
                    onChange={async (changes) => {
                      if (!opened.card) return;
                      await annotateCard(db, id, opened.card.oracleId, changes);
                      reload();
                    }}
                  />
                )
              : undefined
          }
          onEdit={editList}
          primary={
            commanders.length === 2 && commanders.includes(opened) && opened.card
              ? {
                  value: opened.id === (primaryId ?? commanders[0]!.id),
                  onChange: async (on) => {
                    const other = commanders.find((entry) => entry !== opened);
                    await writeSetting(db, primaryKey, on ? opened.card!.oracleId : (other?.card?.oracleId ?? null));
                    reloadPrimary();
                  },
                }
              : undefined
          }
          onChooseCategory={() => {
            setMoveTargets([opened.id]);
            setOpenEntry(undefined);
          }}
          onClose={() => setOpenEntry(undefined)}
        />
      )}
      {moveTargets && (
        <MoveToCategoryDialog
          entries={movingEntries}
          categories={categories}
          onMove={(category) => {
            setMoveTargets(undefined);
            void moveCards(moveTargets, { kind: 'category', id: category });
          }}
          onClose={() => setMoveTargets(undefined)}
        />
      )}
      {editingCategory && (
        <CategoryDialog
          category={editingCategory}
          onRename={async (name) => {
            await renameMaybeboardCategory(db, id, editingCategory.id, name);
            reload();
          }}
          onDelete={() => {
            setEditingCategory(undefined);
            void deleteMaybeboardCategory(db, id, editingCategory.id).then(reload);
          }}
          onClose={() => setEditingCategory(undefined)}
        />
      )}
      {editing === 'more' && (
        <MoreMenu
          views={
            compact && !isNativeChrome
              ? cardViews.map((option) => ({
                  label: option.label,
                  selected: view === option.id,
                  onPress: () => {
                    setView(option.id);
                    close();
                  },
                }))
              : undefined
          }
          onChoose={(action) => {
            if (action === 'log') {
              close();
              logGame();
            } else if (action === 'analysis') {
              close();
              router.push(`/games?deck=${id}`);
            } else setEditing(action);
          }}
          onClose={close}
        />
      )}
      {identified !== undefined && (
        <NoticeDialog title="Identify tokens" message={identified} onClose={() => setIdentified(undefined)} />
      )}
      {editing === 'sort' && <SortDialog title="Sort cards" groups={sortGroups} onClose={close} />}
      {editing === 'filter' && <FilterDialog filter={filter} cards={deckCards} roleLabels={roleLabels} onChange={setFilter} onClose={close} />}
      {deck && editing === 'settings' && (
        <DeckSettingsDialog
          deck={deck}
          commanders={commanders}
          companion={companion}
          problems={warnings}
          companionUnchecked={companionNote?.unchecked}
          onAddCommander={addCommander}
          onAddCompanion={addCompanion}
          customStatuses={customStatuses}
          onChange={change} onDelete={() => setEditing('delete')} onClose={close} />
      )}
      {deck && editing === 'import' && (
        <ImportDialog
          hasCards={entries.length > 0}
          onImport={async (cards, replace) => {
            await importCards(db, id, cards, replace);
            reload();
          }}
          onClose={close}
        />
      )}
      {deck && editing === 'export' && <ExportDialog deckName={deck.name} entries={entries} onClose={close} />}
      {deck && editing === 'print' && <PrintDialog deckName={deck.name} entries={entries} onClose={close} />}
      {deck && editing === 'share' && <ShareDialog deckId={id} deckName={deck.name} onClose={close} />}
      {deck && editing === 'delete' && (
        <ConfirmDialog
          title={`Delete ${deck.name}?`}
          message="This removes the deck, its card list and all its revisions from this device. It can’t be undone."
          detail="To keep it out of the way instead, set its status to Archived in Deck settings."
          confirmLabel="Delete"
          onConfirm={async () => {
            await deleteDeck(db, id);
            close();
            back();
          }}
          onClose={close}
        />
      )}
    </PageSafeArea>
    </CardProblems.Provider>
  );
}

/** Shows a small label under its child while the pointer is over it (web). */
function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const colors = usePalette();
  const [shown, setShown] = useState(false);
  return (
    <Pressable
      accessible
      accessibilityLabel={label}
      onHoverIn={() => setShown(true)}
      onHoverOut={() => setShown(false)}
      onPress={() => setShown(!shown)}
      style={styles.tooltipAnchor}>
      {children}
      {shown && (
        <View pointerEvents="none" style={[styles.tooltip, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          <Text numberOfLines={1} style={[styles.tooltipText, { color: colors.text }]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/**
 * Holds the Select cards bar above the page. On iPhone Duo the side strip sits over the page's
 * right edge, so the bar keeps clear of the strip's inset instead of sliding under it.
 */
function SelectionBarArea({ style, children }: { style: StyleProp<ViewStyle>; children: ReactNode }) {
  const { left, right } = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[style, isNativeChrome && { paddingLeft: spacing.md + left, paddingRight: spacing.md + right }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Floats over the bottom of the cards, centered in their column.
  selectionBar: { position: 'absolute', left: 0, right: 0, bottom: spacing.lg, alignItems: 'center', paddingHorizontal: spacing.md },
  scroll: { flexGrow: 1, alignItems: 'center', padding: spacing.md },
  content: { width: '100%', maxWidth: 1800, gap: spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: spacing.lg,
    rowGap: spacing.sm,
  },
  iconButton: { padding: 2 },
  title: { fontSize: 26, fontWeight: '700' },
  tooltipAnchor: { zIndex: 10 },
  tooltip: {
    position: 'absolute',
    top: '100%',
    left: '50%',
    marginTop: 6,
    transform: [{ translateX: '-50%' }],
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.4)',
  },
  tooltipText: { fontSize: 13, fontWeight: '600', whiteSpace: 'nowrap' } as object,
  meta: { fontSize: 16, fontWeight: '500' },
  clear: { fontSize: 16, fontWeight: '700' },
  row: { flex: 1, flexDirection: 'row' },
  main: { gap: spacing.lg },
  besideRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg },
  besideCommander: { gap: spacing.md },
  besideStats: { flex: 1, minWidth: 0 },
  besideOverview: { fontSize: 13, lineHeight: 18 },
  aside: {
    flexGrow: 0,
    flexShrink: 0,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  asideContent: {
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
});
