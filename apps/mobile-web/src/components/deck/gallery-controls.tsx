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

/** What the gallery is sorted and filtered by, with how to change it. */
export interface GalleryOptions {
  /** Color identity letters the decks must include (W, U, B, R, G). The Statistics panel's color bars choose the same ones. */
  colors: readonly string[];
  onColor: (color: string) => void;
  brackets: readonly number[];
  onBracket: (bracket: number) => void;
  /** Clears the colors and brackets. */
  onClear: () => void;
  sort: GallerySort;
  onSort: (sort: GallerySort) => void;
}

/** Whether the gallery is sorted or filtered differently from how it starts. */
export function galleryChanged({ colors, brackets, sort }: GalleryOptions): boolean {
  return colors.length + brackets.length > 0 || sort !== 'modified';
}

const colorNames: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const bracketLabel = (level: number) => (level === noBracket ? 'Unclassified' : `Bracket ${level}`);

/**
 * The toolbar's Sort and Filter button as the system's menu (iPhone and iPad): a Sort by list with a check on the
 * current one, and Color identity and Bracket submenus where each choice toggles and the menu stays open.
 */
export function galleryMenu(options: GalleryOptions): ToolbarMenuItem[] {
  return [
    {
      label: 'Sort by',
      sfSymbol: 'arrow.up.arrow.down',
      submenu: gallerySorts.map((value) => ({ label: gallerySortLabels[value], on: options.sort === value, onPress: () => options.onSort(value) })),
    },
    {
      label: 'Color identity',
      sfSymbol: 'paintpalette',
      submenu: Object.entries(colorNames).map(([code, name]) => ({ label: name, on: options.colors.includes(code), keepsOpen: true, onPress: () => options.onColor(code) })),
    },
    {
      label: 'Bracket',
      sfSymbol: 'gauge.with.dots.needle.67percent',
      submenu: [1, 2, 3, 4, 5, noBracket].map((level) => ({ label: bracketLabel(level), on: options.brackets.includes(level), keepsOpen: true, onPress: () => options.onBracket(level) })),
    },
    { label: 'Clear filters', sfSymbol: 'xmark.circle', onPress: options.onClear },
  ];
}

/** The same choices as one dialog, for the web and Android toolbars. */
export function GalleryOptionsDialog({ options, onClose }: { options: GalleryOptions; onClose: () => void }) {
  const filtering = options.colors.length + options.brackets.length > 0;
  return (
    <Dialog title="Sort and filter" onClose={onClose}>
      <SortChoices
        group={{
          title: 'Sort by',
          options: gallerySorts.map((value) => ({ value, label: gallerySortLabels[value] })),
          value: options.sort,
          onChange: (value) => options.onSort(value as GallerySort),
        }}
      />
      <DialogText muted>Color identity: decks that include every color you pick</DialogText>
      <View style={styles.pips}>
        {colorPips.map((code) => (
          <PipButton key={code} code={code} chosen={options.colors as readonly Pip[]} onPress={() => options.onColor(code)} />
        ))}
      </View>
      <DialogText muted>Bracket</DialogText>
      <DialogActions>
        {[1, 2, 3, 4, 5].map((level) => (
          <DialogButton key={level} label={String(level)} selected={options.brackets.includes(level)} onPress={() => options.onBracket(level)} />
        ))}
      </DialogActions>
      <DialogActions>
        <DialogButton label="Unclassified" selected={options.brackets.includes(noBracket)} onPress={() => options.onBracket(noBracket)} />
      </DialogActions>
      <DialogActions>
        <DialogButton label="Clear filters" disabled={!filtering} onPress={options.onClear} />
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  pips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
