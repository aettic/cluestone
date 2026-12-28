import type { SortGroup } from '@/components/sort-menu';

/** The system's Sort menu is iPhone and iPad only (native-sort-menu.ios.tsx); elsewhere SortButton uses its dialog. */
export function NativeSortMenu(_props: { groups: readonly SortGroup[]; changed: boolean }) {
  return null;
}
