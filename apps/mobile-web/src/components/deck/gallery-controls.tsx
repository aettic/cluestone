import type { Pip } from '@cluestone/domain';
import { StyleSheet, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { PipButton } from '@/components/deck/filter-choices';
import { type SortGroup, SortChoices } from '@/components/sort-menu';
import type { ToolbarMenuItem } from '@/components/toolbar-actions';
import { spacing } from '@/theme/colors';

/** How the Decks gallery orders its decks. Date modified, newest first, is how it has always been. */
export const gallerySorts = ['modified', 'name', 'games'] as const;
export type GallerySort = (typeof gallerySorts)[number];
export const gallerySortLabels: Record<GallerySort, string> = { modified: 'Date modified', name: 'Name', games: 'Total games played' };

/** A sort and which way it runs. */
export interface GalleryOrder {
  sort: GallerySort;
  descending: boolean;
}

/** The direction each sort starts in: newest and most-played first, names A to Z. */
export const galleryStartsDescending: Record<GallerySort, boolean> = { modified: true, name: false, games: true };
export const defaultGalleryOrder: GalleryOrder = { sort: 'modified', descending: true };

export function readGalleryOrder(saved: unknown): GalleryOrder {
  // Earlier versions saved just the sort's name.
  const record = typeof saved === 'string' ? { sort: saved } : typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
  const sort = gallerySorts.includes(record.sort as GallerySort) ? (record.sort as GallerySort) : defaultGalleryOrder.sort;
  return { sort, descending: typeof record.descending === 'boolean' ? record.descending : galleryStartsDescending[sort] };
}

/** The decks in a gallery order. A tie falls to the name A to Z, so the order doesn't jump about. */
export function sortDecks<T extends { name: string; updated_at: string; games: number }>(decks: readonly T[], order: GalleryOrder): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const direction = order.descending ? -1 : 1;
  const compare: Record<GallerySort, (a: T, b: T) => number> = {
    modified: (a, b) => direction * a.updated_at.localeCompare(b.updated_at) || byName(a, b),
    name: (a, b) => direction * byName(a, b),
    games: (a, b) => direction * (a.games - b.games) || byName(a, b),
  };
  return [...decks].sort(compare[order.sort]);
}

/** Bracket 0 stands for an Unclassified deck (no bracket set). */
export const noBracket = 0;
const colorPips: readonly Pip[] = ['W', 'U', 'B', 'R', 'G'];

/** One thing to sort by: its choices, the chosen one, and how to change it. */
export type SortSection = SortGroup;

/** One kind of filter: choices that each switch on or off, any number at once. `pip` draws a mana symbol button in the dialog. */
export interface FilterSection {
  title: string;
  hint?: string;
  options: readonly { value: string; label: string; on: boolean; pip?: Pip }[];
  onToggle: (value: string) => void;
}

/** What a page's Sort and filter button offers. `changed` is whether anything differs from how the page starts. */
export interface SortFilterOptions {
  sorts: readonly SortSection[];
  filters: readonly FilterSection[];
  onClear: () => void;
  changed: boolean;
  /** On a narrow toolbar with no room for its own button, Find a card is offered here instead. */
  onFindCard?: () => void;
}

export const bracketLabel = (level: number) => (level === noBracket ? 'Unclassified' : `Bracket ${level}`);
export const bracketChoices = [1, 2, 3, 4, 5, noBracket];

const colorNames: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

/** The Decks gallery's choices for My decks: sort, color identity and bracket. */
export function myDecksOptions(state: {
  colors: readonly string[];
  onColor: (color: string) => void;
  brackets: readonly number[];
  onBracket: (bracket: number) => void;
  onClear: () => void;
  order: GalleryOrder;
  onOrder: (order: GalleryOrder) => void;
}): SortFilterOptions {
  return {
    sorts: [
      {
        title: 'Sort by',
        options: gallerySorts.map((value) => ({ value, label: gallerySortLabels[value] })),
        value: state.order.sort,
        // A different sort starts in its own direction; the choice below flips it.
        onChange: (value) => state.onOrder({ sort: value as GallerySort, descending: galleryStartsDescending[value as GallerySort] }),
        descending: state.order.descending,
        onDirection: (descending) => state.onOrder({ ...state.order, descending }),
      },
    ],
    filters: [
      {
        title: 'Color identity',
        hint: 'Decks that include every color you pick',
        options: colorPips.map((code) => ({ value: code, label: colorNames[code]!, on: state.colors.includes(code), pip: code })),
        onToggle: state.onColor,
      },
      {
        title: 'Bracket',
        options: bracketChoices.map((level) => ({ value: String(level), label: bracketLabel(level), on: state.brackets.includes(level) })),
        onToggle: (value) => state.onBracket(Number(value)),
      },
    ],
    onClear: state.onClear,
    changed: state.colors.length + state.brackets.length > 0 || state.order.sort !== defaultGalleryOrder.sort || state.order.descending !== defaultGalleryOrder.descending,
  };
}

/** How the Friends view orders its players, and the decks inside each player. */
export const friendSorts = { players: ['name', 'decks'], decks: ['name', 'bracket'] } as const;
export type PlayerSort = (typeof friendSorts.players)[number];
export type FriendDeckSort = (typeof friendSorts.decks)[number];
export const playerSortLabels: Record<PlayerSort, string> = { name: 'Name', decks: 'Number of decks' };
export const friendDeckSortLabels: Record<FriendDeckSort, string> = { name: 'Deck name', bracket: 'Bracket' };

export interface FriendsView {
  players: PlayerSort;
  decks: FriendDeckSort;
  playersDescending: boolean;
  decksDescending: boolean;
  brackets: number[];
}
/** Players by name A to Z but by deck count most first; decks A to Z or lowest bracket first. */
const playersStartDescending: Record<PlayerSort, boolean> = { name: false, decks: true };
export const defaultFriendsView: FriendsView = { players: 'name', decks: 'name', playersDescending: false, decksDescending: false, brackets: [] };

export function readFriendsView(saved: unknown): FriendsView {
  const record = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
  const players = friendSorts.players.includes(record.players as PlayerSort) ? (record.players as PlayerSort) : 'name';
  const decks = friendSorts.decks.includes(record.decks as FriendDeckSort) ? (record.decks as FriendDeckSort) : 'name';
  return {
    players,
    decks,
    playersDescending: typeof record.playersDescending === 'boolean' ? record.playersDescending : playersStartDescending[players],
    decksDescending: typeof record.decksDescending === 'boolean' ? record.decksDescending : false,
    brackets: Array.isArray(record.brackets) ? record.brackets.filter((level): level is number => typeof level === 'number') : [],
  };
}

/** The Friends view's choices: sort players, sort decks, and filter by bracket. */
export function friendsOptions(view: FriendsView, onChange: (view: FriendsView) => void): SortFilterOptions {
  return {
    sorts: [
      {
        title: 'Sort players by',
        options: friendSorts.players.map((value) => ({ value, label: playerSortLabels[value] })),
        value: view.players,
        onChange: (value) => onChange({ ...view, players: value as PlayerSort, playersDescending: playersStartDescending[value as PlayerSort] }),
        descending: view.playersDescending,
        onDirection: (playersDescending) => onChange({ ...view, playersDescending }),
      },
      {
        title: 'Sort decks by',
        options: friendSorts.decks.map((value) => ({ value, label: friendDeckSortLabels[value] })),
        value: view.decks,
        onChange: (value) => onChange({ ...view, decks: value as FriendDeckSort, decksDescending: false }),
        descending: view.decksDescending,
        onDirection: (decksDescending) => onChange({ ...view, decksDescending }),
      },
    ],
    filters: [
      {
        title: 'Bracket',
        options: bracketChoices.map((level) => ({ value: String(level), label: bracketLabel(level), on: view.brackets.includes(level) })),
        onToggle: (value) => {
          const level = Number(value);
          onChange({ ...view, brackets: view.brackets.includes(level) ? view.brackets.filter((other) => other !== level) : [...view.brackets, level] });
        },
      },
    ],
    onClear: () => onChange({ ...view, brackets: [] }),
    changed:
      view.brackets.length > 0 ||
      view.players !== 'name' ||
      view.decks !== 'name' ||
      view.playersDescending !== defaultFriendsView.playersDescending ||
      view.decksDescending !== defaultFriendsView.decksDescending,
  };
}

/** A friend's decks in the chosen order: by name, or by bracket with unclassified last. */
export function sortFriendDecks<T extends { name: string; bracket_level: number | null }>(decks: readonly T[], sort: FriendDeckSort, descending = false): T[] {
  const direction = descending ? -1 : 1;
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const byBracket = (a: T, b: T) => {
    // Unclassified decks stay last either way.
    if ((a.bracket_level === null) !== (b.bracket_level === null)) return a.bracket_level === null ? 1 : -1;
    return direction * ((a.bracket_level ?? 0) - (b.bracket_level ?? 0));
  };
  return [...decks].sort(sort === 'name' ? (a, b) => direction * byName(a, b) : (a, b) => byBracket(a, b) || byName(a, b));
}

/**
 * The toolbar's Sort and filter button as the system's menu (iPhone and iPad): a submenu for each sort with a check on
 * the current choice, and one for each filter where every choice toggles and the menu stays open.
 */
export function optionsMenu(options: SortFilterOptions): ToolbarMenuItem[] {
  return [
    ...options.sorts.map((section): ToolbarMenuItem => ({
      label: section.title,
      sfSymbol: 'arrow.up.arrow.down',
      submenu: section.options.map((option) => ({ label: option.label, on: section.value === option.value, onPress: () => section.onChange(option.value) })),
    })),
    ...options.filters.map((section): ToolbarMenuItem => ({
      label: section.title,
      sfSymbol: 'line.3.horizontal.decrease',
      submenu: section.options.map((option) => ({ label: option.label, on: option.on, keepsOpen: true, onPress: () => section.onToggle(option.value) })),
    })),
    { label: 'Clear filters', sfSymbol: 'xmark.circle', onPress: options.onClear },
  ];
}

/** The same choices as one dialog, for the web and Android toolbars. */
export function OptionsDialog({ options, onClose }: { options: SortFilterOptions; onClose: () => void }) {
  const { onFindCard } = options;
  const filtering = options.filters.some((section) => section.options.some((option) => option.on));
  return (
    <Dialog title={onFindCard ? "Search, sort and filter" : "Sort and filter"} onClose={onClose}>
      {onFindCard && (
        <DialogActions>
          <DialogButton
            label="Find a card in your decks"
            onPress={() => {
              onClose();
              onFindCard();
            }}
          />
        </DialogActions>
      )}
      {options.sorts.map((section) => (
        <SortChoices key={section.title} group={section} />
      ))}
      {options.filters.map((section) => (
        <View key={section.title} style={styles.section}>
          <DialogText muted>{section.hint ? `${section.title}: ${section.hint}` : section.title}</DialogText>
          {section.options.some((option) => option.pip) ? (
            <View style={styles.pips}>
              {section.options.map((option) => (
                <PipButton key={option.value} code={option.pip!} chosen={section.options.filter((other) => other.on).map((other) => other.pip!)} onPress={() => section.onToggle(option.value)} />
              ))}
            </View>
          ) : (
            [section.options.slice(0, 5), section.options.slice(5)]
              .filter((row) => row.length > 0)
              .map((row) => (
                <DialogActions key={row[0]!.value}>
                  {row.map((option) => (
                    <DialogButton key={option.value} label={option.label.replace('Bracket ', '')} selected={option.on} onPress={() => section.onToggle(option.value)} />
                  ))}
                </DialogActions>
              ))
          )}
        </View>
      ))}
      <DialogActions>
        <DialogButton label="Clear filters" disabled={!filtering} onPress={options.onClear} />
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  pips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
