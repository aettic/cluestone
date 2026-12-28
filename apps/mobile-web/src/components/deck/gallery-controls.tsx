import type { Pip } from '@cluestone/domain';
import { ListFilter } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { PillButton } from '@/components/deck/list-controls';
import { PipButton } from '@/components/deck/filter-choices';
import { SortButton } from '@/components/sort-menu';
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

/** Filter and Sort for the Decks gallery, side by side above the tiles. */
export function GalleryControls({
  colors,
  onColor,
  brackets,
  onBracket,
  onClear,
  sort,
  onSort,
}: {
  /** Color identity letters the decks must include (W, U, B, R, G). The Statistics panel's color bars choose the same ones. */
  colors: readonly string[];
  onColor: (color: string) => void;
  brackets: readonly number[];
  onBracket: (bracket: number) => void;
  /** Clears the colors and brackets. */
  onClear: () => void;
  sort: GallerySort;
  onSort: (sort: GallerySort) => void;
}) {
  const [filtering, setFiltering] = useState(false);
  return (
    <View style={styles.row}>
      <PillButton label="Filter" Icon={ListFilter} selected={colors.length + brackets.length > 0} onPress={() => setFiltering(true)} />
      <SortButton
        changed={sort !== 'modified'}
        groups={[
          {
            title: 'Sort by',
            options: gallerySorts.map((value) => ({ value, label: gallerySortLabels[value] })),
            value: sort,
            onChange: (value) => onSort(value as GallerySort),
          },
        ]}
      />
      {filtering && (
        <Dialog title="Filter decks" onClose={() => setFiltering(false)}>
          <DialogText muted>Color identity</DialogText>
          <DialogText muted>Decks that include every color you pick.</DialogText>
          <View style={styles.pips}>
            {colorPips.map((code) => (
              <PipButton key={code} code={code} chosen={colors as readonly Pip[]} onPress={() => onColor(code)} />
            ))}
          </View>
          <DialogText muted>Bracket</DialogText>
          <DialogActions>
            {[1, 2, 3, 4, 5].map((level) => (
              <DialogButton key={level} label={String(level)} selected={brackets.includes(level)} onPress={() => onBracket(level)} />
            ))}
            <DialogButton label="Unclassified" selected={brackets.includes(noBracket)} onPress={() => onBracket(noBracket)} />
          </DialogActions>
          <DialogActions>
            <DialogButton label="Clear" disabled={colors.length + brackets.length === 0} onPress={onClear} />
            <DialogButton label="Done" kind="primary" onPress={() => setFiltering(false)} />
          </DialogActions>
        </Dialog>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  pips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
