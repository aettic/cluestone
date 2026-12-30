import { Button, Divider, Host, Menu } from '@expo/ui/swift-ui';

import { nativePillModifiers } from '@/components/native-pill-button';
import type { SortGroup } from '@/components/sort-menu';
import { usePalette } from '@/theme/use-palette';

/**
 * The Sort button as a system menu. Drawn as a system button like the rest of the row (Filter, the view switch, Select). One thing to
 * choose is the menu's own list; two or more are submenus ("Group by: Type"), each with a check after the current choice's name (a leading check would replace its icon).
 */
export function NativeSortMenu({ groups, changed }: { groups: readonly SortGroup[]; changed: boolean }) {
  const choices = (group: SortGroup) => [
    ...group.options.map((option) => (
      <Button
        key={option.value}
        label={group.value === option.value ? `${option.label} ✓` : option.label}
        onPress={() => group.onChange(option.value)}
      />
    )),
    <Divider key="divider" />,
    <Button key="ascending" label={group.descending ? 'Ascending' : 'Ascending ✓'} systemImage="arrow.up" onPress={() => group.onDirection(false)} />,
    <Button key="descending" label={group.descending ? 'Descending ✓' : 'Descending'} systemImage="arrow.down" onPress={() => group.onDirection(true)} />,
  ];
  const colors = usePalette();
  return (
    <Host matchContents>
      <Menu label="Sort" systemImage="arrow.up.arrow.down" modifiers={nativePillModifiers(changed, colors.tint)}>
        {groups.length === 1
          ? choices(groups[0]!)
          : groups.map((group) => (
              <Menu key={group.title} label={`${group.title}: ${group.options.find((option) => option.value === group.value)?.label ?? ''}${group.descending ? ' ↓' : ' ↑'}`}>
                {choices(group)}
              </Menu>
            ))}
      </Menu>
    </Host>
  );
}
