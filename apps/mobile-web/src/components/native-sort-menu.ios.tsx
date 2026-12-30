import { Button, Divider, Host, Menu, RNHostView } from '@expo/ui/swift-ui';
import { ArrowDownUp } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { PillButton } from '@/components/deck/list-controls';
import type { SortGroup } from '@/components/sort-menu';

/**
 * The Sort button as a system menu, drawn like the Filter pill beside it. One thing to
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
  // The pill itself is a plain React Native view, so it scrolls in step with Filter and the rest of the row. (Drawn
  // as the menu's own label it trailed the scroll by a moment.) The native menu lies over it, invisible, with a
  // label of the same size, and opens on tap.
  const [size, setSize] = useState<{ width: number; height: number }>();
  const menu = (
    <Menu label={<RNHostView matchContents><View style={{ width: size?.width, height: size?.height }} /></RNHostView>}>
      {groups.length === 1
        ? choices(groups[0]!)
        : groups.map((group) => (
            <Menu key={group.title} label={`${group.title}: ${group.options.find((option) => option.value === group.value)?.label ?? ''}${group.descending ? ' ↓' : ' ↑'}`}>
              {choices(group)}
            </Menu>
          ))}
    </Menu>
  );
  return (
    <View onLayout={(event) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
      <View pointerEvents="none">
        <PillButton label="Sort" Icon={ArrowDownUp} selected={changed} />
      </View>
      {size && (
        <Host style={{ position: 'absolute', top: 0, left: 0, width: size.width, height: size.height }}>
          {menu}
        </Host>
      )}
    </View>
  );
}
