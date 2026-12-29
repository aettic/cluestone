import { Button, Divider, Host, Menu, RNHostView } from '@expo/ui/swift-ui';
import { ArrowDownUp } from 'lucide-react-native';
import { View } from 'react-native';

import { PillButton } from '@/components/deck/list-controls';
import type { SortGroup } from '@/components/sort-menu';

/**
 * The Sort button as a system menu. The pill is the menu's label, drawn like the Filter pill beside it. One thing to
 * choose is the menu's own list; two or more are submenus ("Group by: Type"), each with a check on the current choice.
 */
export function NativeSortMenu({ groups, changed }: { groups: readonly SortGroup[]; changed: boolean }) {
  const choices = (group: SortGroup) => [
    ...group.options.map((option) => (
      <Button
        key={option.value}
        label={option.label}
        systemImage={group.value === option.value ? 'checkmark' : undefined}
        onPress={() => group.onChange(option.value)}
      />
    )),
    <Divider key="divider" />,
    <Button key="ascending" label="Ascending" systemImage={group.descending ? 'arrow.up' : 'checkmark'} onPress={() => group.onDirection(false)} />,
    <Button key="descending" label="Descending" systemImage={group.descending ? 'checkmark' : 'arrow.down'} onPress={() => group.onDirection(true)} />,
  ];
  return (
    <Host matchContents>
      <Menu
        label={
          <RNHostView matchContents>
            <View pointerEvents="none">
              <PillButton label="Sort" Icon={ArrowDownUp} selected={changed} />
            </View>
          </RNHostView>
        }>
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
