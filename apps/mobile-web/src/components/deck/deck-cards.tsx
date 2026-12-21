import { type DeckCard, type DeckSection, commanderWarnings, primaryCardType } from '@cluestone/domain';
import { Image } from 'expo-image';
import { AlertTriangle, Check, Pencil } from 'lucide-react-native';
import { createContext, useContext, useEffect, useState } from 'react';
import { Animated, Easing, type GestureResponderEvent, PixelRatio, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { type Hovered, hoveredRect } from '@/components/deck/card-preview';
import { type CardTurn, CardWithButtons } from '@/components/deck/card-flip';
import { FoilShine } from '@/components/deck/foil-shine';
import { DragBand, useDragSelect } from '@/components/deck/drag-select';
import { StatusIcon, useStatusChoices } from '@/components/deck/filter-choices';
import { type DropTarget, DropZone, MoveHandle, type Moving, endCardDrag, moveCardData, startCardDrag } from '@/components/deck/maybeboard';
import { type MenuPoint, holdOpensMenu, menuTrigger } from '@/components/context-menu';

import type { ListEntry } from '@/data/deck-list';
import { mixColors, radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Why a card breaks Commander rules (illegal, too many copies, wrong commander), by entry id. Those cards get a red border. */
const problemColor = '#ff2d2d';
export const CardProblems = createContext<ReadonlyMap<string, string | undefined>>(new Map());

/** Card types in the order the Deck List wireframe shows them. */
const typeOrder = ['Creature', 'Planeswalker', 'Battle', 'Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Land'];
const plural: Record<string, string> = {
  Creature: 'Creatures',
  Planeswalker: 'Planeswalkers',
  Battle: 'Battles',
  Artifact: 'Artifacts',
  Enchantment: 'Enchantments',
  Instant: 'Instants',
  Sorcery: 'Sorceries',
  Land: 'Lands',
};

export function toDeckCard(entry: ListEntry): DeckCard {
  const card = entry.card;
  return {
    card: {
      name: card?.name ?? 'Unknown card',
      oracleId: card?.oracleId,
      typeLine: card?.typeLine,
      manaCost: card?.manaCost,
      manaValue: card?.manaValue,
      oracleText: card?.oracleText,
      colorIdentity: card?.colorIdentity,
      commanderLegality: card?.commanderLegality,
      gameChanger: card?.gameChanger,
    },
    quantity: entry.quantity,
    section: entry.section as DeckSection,
    commander: entry.commander === 1,
    statuses: entry.annotation?.statuses,
    addedRoles: entry.annotation?.addedRoles,
    removedRoles: entry.annotation?.removedRoles,
  };
}

export interface Group {
  key: string;
  title: string;
  entries: ListEntry[];
  /** For a maybeboard group: its category's id, or null for Uncategorized. */
  category?: string | null;
  /** Lands: how many modal double-faced cards in the list have a land on the back, counted after the land count. */
  mdfcLands?: number;
}

/** Commanders first (if given), then the main deck by card type. The maybeboard and tokens have their own sections (maybeboardGroups, tokenGroups). */
export function groupEntries(entries: readonly ListEntry[]): Group[] {
  const byName = (a: ListEntry, b: ListEntry) => (a.card?.name ?? '').localeCompare(b.card?.name ?? '');
  const main = entries.filter((entry) => entry.section === 'main');
  const groups: Group[] = [
    {
      key: 'Commander',
      title: 'Commander',
      entries: main.filter((entry) => entry.commander === 1).sort(byName),
    },
  ];
  const rest = main.filter((entry) => entry.commander === 0);
  const typeOf = (entry: ListEntry) => (entry.card ? primaryCardType(entry.card.typeLine) : 'Loading');
  const types = [...new Set(rest.map(typeOf))].sort((a, b) => {
    const rank = (type: string) => (typeOrder.includes(type) ? typeOrder.indexOf(type) : typeOrder.length);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  // Spells with a land on the back (like Shatterskull Smashing) count as lands in brackets.
  const backLand = (entry: ListEntry) => /\bLand\b/.test(entry.card?.typeLine?.split('//')[1] ?? '');
  const mdfcLands = rest.filter((entry) => typeOf(entry) !== 'Land' && backLand(entry)).reduce((total, entry) => total + entry.quantity, 0);
  for (const type of types)
    groups.push({
      key: type,
      title: plural[type] ?? type,
      entries: rest.filter((entry) => typeOf(entry) === type).sort(byName),
      mdfcLands: type === 'Land' && mdfcLands > 0 ? mdfcLands : undefined,
    });
  return groups.filter((group) => group.entries.length > 0);
}

/** The deck's tokens and game aids, for their own foldable section at the bottom of the page. */
export function tokenGroups(entries: readonly ListEntry[]): Group[] {
  const tokens = entries
    .filter((entry) => entry.section === 'tokens')
    .sort((a, b) => (a.card?.name ?? '').localeCompare(b.card?.name ?? ''));
  return tokens.length > 0 ? [{ key: 'Tokens', title: 'Tokens', entries: tokens }] : [];
}

export const cardViews = [
  { id: 'grid', label: 'Grid' },
  { id: 'list', label: 'List' },
] as const;
export type CardView = (typeof cardViews)[number]['id'];

interface ViewProps {
  groups: readonly Group[];
  /** How wide each card image is, from the space available. */
  cardWidth: number;
  /** Opens a card's dialog. */
  onOpen: (entry: ListEntry) => void;
  /** Remembers the hovered card, for the Option/Alt preview (web). */
  onHover: (hovered: Hovered | undefined) => void;
  /** The cards chosen for a change to several at once, by entry id. */
  selected: ReadonlySet<string>;
  /** On while choosing cards: a tap selects a card instead of opening it. */
  selecting: boolean;
  /** Adds a card to the selection, or takes it out. */
  onSelect: (entry: ListEntry) => void;
  /** A card to point out for a moment, by entry id, as from the Card spotlight. */
  highlighted?: string;
  /** Cards can be dragged to the deck or a maybeboard category, and categories are drop targets. */
  moving?: Moving;
  /** Right click or press and hold on a card: show its menu. */
  onMenu?: (entry: ListEntry, point: MenuPoint) => void;
  /** The card the pointer is over (web), for the keyboard shortcuts. */
  onHoverEntry?: (entryId: string | undefined) => void;
}

/** Where dropping on a group puts cards: the deck for a type group, a category for a maybeboard group. */
function targetOf(group: Group): DropTarget {
  return group.category === undefined ? { kind: 'deck' } : { kind: 'category', id: group.category };
}

/** The elements of cards a drag can pick up, in the deck and the maybeboard. */
const draggable = (entry: ListEntry) => entry.section === 'main' || entry.section === 'maybeboard';

/** Where drag-select finds each card on the page (web). */
export const cardElementPrefix = 'deck-card-';

/** Each card's view by entry id, so the app can scroll a card into view (the web uses the element id instead). */
export const cardNodes = new Map<
  string,
  { measureLayout(relativeTo: unknown, onSuccess: (x: number, y: number, width: number, height: number) => void, onFail: () => void): void }
>();

/**
 * A tap opens a card, or selects it while choosing cards. Holding Command,
 * Control or Shift while clicking, or a long press, selects too.
 */
function pressProps(
  entry: ListEntry,
  moving: Moving | undefined,
  { selecting, onSelect, onOpen, onMenu }: Pick<ViewProps, 'selecting' | 'onSelect' | 'onOpen' | 'onMenu'>,
) {
  return {
    nativeID: cardElementPrefix + entry.id,
    ref: (view: unknown) => {
      if (view) {
        cardNodes.set(entry.id, view as NonNullable<ReturnType<typeof cardNodes.get>>);
        // Any part of a card can be grabbed and dragged to another section (web); the drop zones take it from there.
        if (Platform.OS === 'web') (view as unknown as HTMLElement).draggable = !!moving && draggable(entry);
      } else cardNodes.delete(entry.id);
    },
    ...(onMenu ? menuTrigger((point) => onMenu(entry, point)) : {}),
    onPress: (event: GestureResponderEvent) => {
      const keys = event.nativeEvent as unknown as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean };
      if (selecting || keys.metaKey || keys.ctrlKey || keys.shiftKey) onSelect(entry);
      else onOpen(entry);
    },
    // A press and hold shows the card's menu on a touch screen (which has Select in it); on the web it still selects.
    onLongPress: holdOpensMenu && onMenu ? () => onMenu(entry, { x: 0, y: 0 }) : () => onSelect(entry),
  };
}

/** A teal outline and tick over a selected card image. */
/** How the spotlight highlight plays: wait for the scroll, fade in, hold, fade out (ms). */
export const highlightTiming = { delay: 500, fadeIn: 300, hold: 2000, fadeOut: 600 };

/** A glowing ring round a card that was just pointed to: it fades in, stays two seconds, then fades out. */
function HighlightMark({ width }: { width: number }) {
  const colors = usePalette();
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const { delay, fadeIn, hold, fadeOut } = highlightTiming;
    const native = Platform.OS !== 'web';
    const animation = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(opacity, { toValue: 1, duration: fadeIn, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.delay(hold),
      Animated.timing(opacity, { toValue: 0, duration: fadeOut, easing: Easing.in(Easing.quad), useNativeDriver: native }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [opacity]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.highlightMark,
        {
          opacity,
          borderColor: colors.tint,
          borderRadius: width * 0.055 + 4,
          backgroundColor: withAlpha(colors.tint, 0.15),
          boxShadow: `0 0 18px 4px ${withAlpha(colors.tint, 0.7)}`,
        },
      ]}
    />
  );
}

function SelectedMark({ width }: { width: number }) {
  const colors = usePalette();
  return (
    <View
      pointerEvents="none"
      style={[
        styles.selectedMark,
        { borderColor: colors.tint, borderRadius: width * 0.045, backgroundColor: withAlpha(colors.tint, 0.12) },
      ]}>
      <View style={[styles.selectedTick, { backgroundColor: colors.tint }]}>
        <Check size={18} color="#fff" strokeWidth={3} />
      </View>
    </View>
  );
}

/** Card images aim for this width, with at least two to a row on a phone. */
const targetCardWidth = 250;
export const cardGap = 12;

/** How wide cards are in a space this wide: as many near 250 as fit, at least two. */
export function cardWidthFor(space: number): number {
  const columns = Math.max(2, Math.floor((space + cardGap) / (targetCardWidth + cardGap)));
  return Math.floor((space - cardGap * (columns - 1)) / columns);
}

/**
 * The deck's cards, without the commanders (they have their own section),
 * grouped by type with each group's count: as a grid of card images (the
 * default, as in the plugin) or as a text list.
 * Tap a card to open it.
 */
export function DeckCards({
  view,
  groups,
  onDragBegin,
  onDragChange,
  ...props
}: Omit<ViewProps, 'cardWidth'> & {
  view: CardView;
  /** Drag-select (web): see useDragSelect. */
  onDragBegin: (additive: boolean) => void;
  onDragChange: (entryIds: string[]) => void;
}) {
  const [width, setWidth] = useState(0);
  // The commanders show in their own pane, so they leave the list. A group that only held
  // them (the Commander group) goes too, rather than showing as an empty category; a
  // maybeboard category that was already empty still shows.
  const cards = groups
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => !(entry.commander === 1 && entry.section === 'main')),
    }))
    .filter((group, index) => group.entries.length > 0 || groups[index]!.entries.length === 0);
  const cardWidth = cardWidthFor(width);
  const { area, band } = useDragSelect({ prefix: cardElementPrefix, onBegin: onDragBegin, onChange: onDragChange });
  // Dragging a card (web): it carries the rest of the selection when it's part of it (see Moving.dragIds).
  const dragIds = props.moving?.dragIds;
  useEffect(() => {
    if (Platform.OS !== 'web' || !dragIds) return;
    const root = area.current as unknown as HTMLElement | null;
    if (!root) return;
    const start = (event: DragEvent) => {
      const card = (event.target as HTMLElement).closest<HTMLElement>(`[id^="${cardElementPrefix}"]`);
      const entry = cards.flatMap((group) => group.entries).find((candidate) => candidate.id === card?.id.slice(cardElementPrefix.length));
      if (!card || !entry || !draggable(entry)) return;
      startCardDrag(dragIds(entry));
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', entry.card?.name ?? '');
        event.dataTransfer.setDragImage(card, 24, 24);
      }
    };
    root.addEventListener('dragstart', start);
    window.addEventListener('dragend', endCardDrag);
    return () => {
      root.removeEventListener('dragstart', start);
      window.removeEventListener('dragend', endCardDrag);
    };
  });
  return (
    <View ref={area} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <DragBand band={band} />
      {width > 0 &&
        (view === 'grid' ? (
          <DeckGrid groups={cards} cardWidth={cardWidth} {...props} />
        ) : (
          <DeckList groups={cards} cardWidth={cardWidth} width={width} {...props} />
        ))}
    </View>
  );
}

function GroupHeader({ group, moving }: { group: Group; moving?: Moving }) {
  const colors = usePalette();
  const category = group.category;
  const count = group.entries.reduce((total, entry) => total + entry.quantity, 0);
  return (
    <>
      <View style={[styles.groupHeader, { borderColor: colors.border }]}>
        <Text style={[styles.groupTitle, { color: colors.text }]}>{group.title}</Text>
        {moving && category && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit category ${group.title}`}
            onPress={() => moving.onEditCategory({ id: category, name: group.title })}
            hitSlop={6}
            style={styles.editCategory}>
            <Pencil size={15} color={colors.textMuted} />
          </Pressable>
        )}
        <Text style={[styles.groupCount, { color: colors.textMuted }]}>
          {count}
          {!!group.mdfcLands && ` (${count + group.mdfcLands} with MDFCs)`}
        </Text>
      </View>
      {group.entries.length === 0 && <Text style={[styles.empty, { color: colors.textMuted }]}>No cards in this category.</Text>}
    </>
  );
}

/** The move handle for a maybeboard card, when cards can be moved here. */
function handleFor(entry: ListEntry, moving: Moving | undefined, inline?: boolean) {
  return moving && entry.section === 'maybeboard' ? <MoveHandle entry={entry} moving={moving} inline={inline} /> : null;
}

function hoverProps(entry: ListEntry, kind: Hovered['kind'], onHover: ViewProps['onHover'], onHoverEntry: ViewProps['onHoverEntry']) {
  if (Platform.OS !== 'web') return {};
  return {
    onHoverIn: (event: unknown) => {
      const rect = hoveredRect(event);
      if (rect) onHover({ image: entry.card?.images[0]?.normal, rect, kind });
      onHoverEntry?.(entry.id);
    },
    onHoverOut: () => {
      onHover(undefined);
      onHoverEntry?.(undefined);
    },
  };
}

export function CardImage({ entry, width, turn }: { entry: ListEntry; width: number; turn?: CardTurn }) {
  const colors = usePalette();
  const faces = entry.card?.images ?? [];
  // A double-faced card shows the face its flip button (CardWithButtons) chose.
  const face = Math.min(turn?.face ?? 0, Math.max(0, faces.length - 1));
  // If the full-size image won't load (Scryfall's image server can refuse or drop a burst of
  // requests), try the small one, then ask again once after a pause; the name shows meanwhile.
  const [failures, setFailures] = useState(0);
  const [retried, setRetried] = useState(false);
  // Small card photos (146 px wide) are plenty for thumbnails, and decoding a 488 px photo for every card in a
  // 100-card deck is what makes scrolling choppy on phones; use the full-size one only when it would show.
  const small = width * PixelRatio.get() <= 180;
  const sources = (small ? [faces[face]?.small, faces[face]?.normal] : [faces[face]?.normal, faces[face]?.small]).filter(
    (url): url is string => !!url,
  );
  const image = failures < sources.length ? sources[failures] : undefined;
  const gaveUp = sources.length > 0 && failures >= sources.length;
  useEffect(() => {
    if (!gaveUp || retried) return;
    const timer = setTimeout(() => {
      setRetried(true);
      setFailures(0);
    }, 5000 + Math.random() * 5000);
    return () => clearTimeout(timer);
  }, [gaveUp, retried]);
  const problem = useContext(CardProblems).get(entry.id);
  const size = {
    width,
    height: (width * 680) / 488,
    // Card photos have white corners; rounding and clipping to the card's own corner radius hides them.
    borderRadius: width * 0.055,
    overflow: 'hidden' as const,
  };
  // On the web the image takes no pointer events and its text can't be selected,
  // so a card can't be dragged out of the page and macOS Live Text doesn't pick
  // up its words. Taps still reach the card's button around it.
  return image ? (
    <Animated.View style={[size, styles.noSelect, turn?.turning]}>
      <Image
        key={image}
        source={{ uri: image }}
        onError={() => setFailures((count) => count + 1)}
        style={[size, styles.passThrough]}
        contentFit="cover"
        cachePolicy="memory-disk"
        accessibilityIgnoresInvertColors
      />
      <FoilShine finish={entry.finish} radius={size.borderRadius} />
      {problem && <View pointerEvents="none" accessibilityLabel={problem} style={[styles.problemBorder, { borderRadius: size.borderRadius }]} />}
    </Animated.View>
  ) : (
    <View style={[size, styles.placeholder, { backgroundColor: colors.surfaceRaised, borderColor: problem ? problemColor : colors.border }]}>
      <Text numberOfLines={2} style={[styles.placeholderText, { color: colors.text }]}>
        {entry.card?.name ?? 'Loading…'}
      </Text>
    </View>
  );
}

/**
 * A card's statuses as little ribbon tabs that wrap round from behind its left
 * edge, stacked up from the bottom left in the same order as everywhere else
 * (Game Changer at the bottom), as in the plugin.
 */
export function StatusTabs({ entry }: { entry: ListEntry }) {
  const choices = useStatusChoices();
  const own = entry.annotation?.statuses ?? [];
  const tabs = choices(own).filter((status) =>
    status.id === 'game-changer' ? entry.card?.gameChanger === true : own.includes(status.id),
  );
  if (tabs.length === 0) return null;
  return (
    <View style={styles.tabs} pointerEvents="none">
      {tabs.map((status) => (
        <View key={status.id} accessibilityLabel={status.label} style={[styles.tab, { backgroundColor: status.color }]}>
          <View style={[styles.tabFold, { borderRightColor: mixColors(status.color, '#000000', 0.22) }]} />
          <StatusIcon icon={status.icon} size={15} color={status.ink} />
        </View>
      ))}
    </View>
  );
}

function Badge({ quantity, beside }: { quantity: number; beside?: boolean }) {
  if (quantity < 2) return null;
  return (
    <View style={[styles.badge, beside && styles.badgeBeside]}>
      <Text style={styles.badgeText}>×{quantity}</Text>
    </View>
  );
}

function DeckGrid({ groups, cardWidth, onHover, onHoverEntry, selected, highlighted, moving, ...press }: ViewProps) {
  return (
    <View style={styles.gridGroups}>
      {groups.map((group) => (
        <DropZone key={group.key} target={targetOf(group)} moving={moving}>
          <GroupHeader group={group} moving={moving} />
          <View style={[styles.grid, { gap: cardGap }]}>
            {group.entries.map((entry) => (
              <CardWithButtons key={entry.id} entry={entry} width={cardWidth} hoverGrow extra={handleFor(entry, moving)}>
                {(turn) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${entry.quantity} ${entry.card?.name ?? 'card'}`}
                    {...pressProps(entry, moving, press)}
                    {...hoverProps(entry, 'image', onHover, onHoverEntry)}
                    {...moveCardData}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <CardImage entry={entry} width={cardWidth} turn={turn} />
                    <StatusTabs entry={entry} />
                    <Badge quantity={entry.quantity} beside={!!moving} />
                    {selected.has(entry.id) && <SelectedMark width={cardWidth} />}
                    {highlighted === entry.id && <HighlightMark width={cardWidth} />}
                  </Pressable>
                )}
              </CardWithButtons>
            ))}
          </View>
        </DropZone>
      ))}
    </View>
  );
}

/** The narrowest a list column gets before there's one column fewer. */
const listColumnWidth = 260;

/**
 * Spreads the list's groups over masonry columns: each group in turn goes to the
 * column with the fewest rows so far, so a long group (Creatures) doesn't leave a
 * tall gap beside the short ones. Groups keep their order within each column.
 */
export function listColumns<T extends { entries: readonly unknown[] }>(groups: readonly T[], columns: number): T[][] {
  const stacks: T[][] = Array.from({ length: Math.max(1, columns) }, () => []);
  const heights = stacks.map(() => 0);
  for (const group of groups) {
    const shortest = heights.indexOf(Math.min(...heights));
    stacks[shortest]!.push(group);
    // A heading is worth about three rows.
    heights[shortest]! += Math.max(1, group.entries.length) + 3;
  }
  return stacks;
}

function DeckList({ groups, width, onHover, onHoverEntry, selected, highlighted, moving, ...press }: ViewProps & { width: number }) {
  const colors = usePalette();
  const columnCount = Math.max(1, Math.floor((width + spacing.lg) / (listColumnWidth + spacing.lg)));
  const stacks = listColumns(groups, columnCount);
  const deckCards = groups.flatMap((group) => group.entries).map((entry) => [entry, toDeckCard(entry)] as const);
  const warnings = commanderWarnings(deckCards.map(([, card]) => card));
  const warningFor = new Map(deckCards.map(([entry, card]) => [entry.id, warnings.get(card)]));
  return (
    <View style={[styles.listColumns, { gap: spacing.lg }]}>
      {stacks.map((stack, column) => (
        <View key={column} style={styles.listColumn}>
      {stack.map((group) => (
        <DropZone key={group.key} target={targetOf(group)} moving={moving} style={styles.group}>
          <GroupHeader group={group} moving={moving} />
          {group.entries.map((entry) => {
            const warning = warningFor.get(entry.id);
            return (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                accessibilityLabel={`${entry.quantity} ${entry.card?.name ?? 'card'}${warning ? `. ${warning}` : ''}`}
                {...pressProps(entry, moving, press)}
                {...hoverProps(entry, 'row', onHover, onHoverEntry)}
                {...moveCardData}
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                  styles.row,
                  (pressed || hovered) && {
                    backgroundColor: colors.surfaceRaised,
                  },
                  selected.has(entry.id) && { backgroundColor: withAlpha(colors.tint, 0.3) },
                ]}>
                {highlighted === entry.id && <HighlightMark width={0} />}
                <Text style={[styles.quantity, { color: colors.textMuted }]}>{entry.quantity}</Text>
                <Text numberOfLines={1} style={[styles.name, { color: entry.card ? colors.text : colors.textMuted }]}>
                  {entry.card?.name ?? 'Loading…'}
                </Text>
                {warning && <AlertTriangle size={14} color={problemColor} />}
                <Text style={[styles.cost, { color: colors.textMuted }]}>{entry.card?.manaCost?.replace(/[{}]/g, '') ?? ''}</Text>
                {handleFor(entry, moving, true)}
              </Pressable>
            );
          })}
        </DropZone>
      ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', flexWrap: 'wrap' },
  listColumns: { flexDirection: 'row', alignItems: 'flex-start' },
  listColumn: { flex: 1, minWidth: 0, gap: spacing.lg },
  group: { gap: 2 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: spacing.xs,
    marginBottom: spacing.sm,
  },
  groupTitle: { fontSize: 20, fontWeight: '700', flex: 1 },
  editCategory: { padding: 4, borderRadius: 6 },
  empty: { fontSize: 15, paddingVertical: spacing.sm },
  groupCount: { fontSize: 17, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: radius.sm,
  },
  quantity: {
    minWidth: 22,
    textAlign: 'right',
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  name: { flex: 1, fontSize: 15 },
  cost: { fontSize: 13, fontVariant: ['tabular-nums'] },
  gridGroups: { gap: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  placeholder: { borderWidth: StyleSheet.hairlineWidth, padding: 8 },
  placeholderText: { fontSize: 13, fontWeight: '600' },
  badge: {
    position: 'absolute',
    top: 6,
    right: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  // Beside the maybeboard's move handle in the top right corner.
  badgeBeside: { right: 46 },
  badgeText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.8 },
  // Apart by more than the fold's height, so one tab's fold doesn't sit on the tab above.
  tabs: { position: 'absolute', left: -5, bottom: 10, gap: 10 },
  tab: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    // Square at the top left, where the fold meets it, so the fold reads as part of the ribbon.
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 2,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    boxShadow: '2px 3px 6px rgba(0, 0, 0, 0.4)',
  },
  // The fold above the tab where it bends round behind the card: a dark corner sloping up
  // to the card's edge, as if the ribbon passes behind it.
  tabFold: {
    position: 'absolute',
    top: -6,
    left: 0,
    width: 0,
    height: 0,
    borderRightWidth: 5,
    borderTopWidth: 6,
    borderTopColor: 'transparent',
  },
  problemBorder: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 4, borderColor: problemColor },
  noSelect: { userSelect: 'none' } as object,
  highlightMark: { position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, borderWidth: 3 },
  selectedMark: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 3 },
  selectedTick: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 1px 4px rgba(0, 0, 0, 0.5)',
  },
  passThrough: { pointerEvents: 'none' },
});
