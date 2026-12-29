import type { Pip } from '@cluestone/domain';
import { StyleSheet, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { PipButton } from '@/components/deck/filter-choices';
import { SortChoices } from '@/components/sort-menu';
import type { ToolbarMenuItem } from '@/components/toolbar-actions';
import { spacing } from '@/theme/colors';

/** How the Decks gallery orders its decks. Date modified, newest first, is how it has always been. */
export const gallerySorts = ['modified', 'name', 'games'] as const;
export type GallerySort = (typeof gallerySorts)[number];
export const gallerySortLabels: Record<GallerySort, string> = { modified: 'Date modified', name: 'Name', games: 'Total games played' };

export function readGallerySort(saved: unknown): GallerySort {
  return gallerySorts.includes(saved as GallerySort) ? (saved as GallerySort) : 'modified';
}

/** The decks in a gallery sort. A tie falls to the name, so the order doesn't jump about. */
export function sortDecks<T extends { name: string; updated_at: string; games: number }>(decks: readonly T[], sort: GallerySort): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const compare: Record<GallerySort, (a: T, b: T) => number> = {
    modified: (a, b) => b.updated_at.localeCompare(a.updated_at) || byName(a, b),
    name: byName,
    games: (a, b) => b.games - a.games || byName(a, b),
  };
  return [...decks].sort(compare[sort]);
}

/** Bracket 0 stands for an Unclassified deck (no bracket set). */
export const noBracket = 0;
const colorPips: readonly Pip[] = ['W', 'U', 'B', 'R', 'G'];

/** One thing to sort by: its choices, the chosen one, and how to change it. */
export interface SortSection {
  title: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}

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
  sort: GallerySort;
  onSort: (sort: GallerySort) => void;
}): SortFilterOptions {
  return {
    sorts: [
      {
        title: 'Sort by',
        options: gallerySorts.map((value) => ({ value, label: gallerySortLabels[value] })),
        value: state.sort,
        onChange: (value) => state.onSort(value as GallerySort),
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
    changed: state.colors.length + state.brackets.length > 0 || state.sort !== 'modified',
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
  brackets: number[];
}
export const defaultFriendsView: FriendsView = { players: 'name', decks: 'name', brackets: [] };

export function readFriendsView(saved: unknown): FriendsView {
  const record = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
  return {
    players: friendSorts.players.includes(record.players as PlayerSort) ? (record.players as PlayerSort) : 'name',
    decks: friendSorts.decks.includes(record.decks as FriendDeckSort) ? (record.decks as FriendDeckSort) : 'name',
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
        onChange: (value) => onChange({ ...view, players: value as PlayerSort }),
      },
      {
        title: 'Sort decks by',
        options: friendSorts.decks.map((value) => ({ value, label: friendDeckSortLabels[value] })),
        value: view.decks,
        onChange: (value) => onChange({ ...view, decks: value as FriendDeckSort }),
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
    changed: view.brackets.length > 0 || view.players !== 'name' || view.decks !== 'name',
  };
}

/** A friend's decks in the chosen order: by name, or by bracket with unclassified last. */
export function sortFriendDecks<T extends { name: string; bracket_level: number | null }>(decks: readonly T[], sort: FriendDeckSort): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  return [...decks].sort(sort === 'name' ? byName : (a, b) => (a.bracket_level ?? Infinity) - (b.bracket_level ?? Infinity) || byName(a, b));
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
  const filtering = options.filters.some((section) => section.options.some((option) => option.on));
  return (
    <Dialog title="Sort and filter" onClose={onClose}>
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
