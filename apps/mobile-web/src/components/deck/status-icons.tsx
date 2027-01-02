import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { mixColors } from '@/theme/colors';
import { StatusIcon, useStatusChoices } from '@/components/deck/filter-choices';

/** How far the tabs stick out below the row, and how far up over it they reach. */
const hang = 10;
const tabHeight = 26;

/**
 * A row with its card's status tags as ribbon tabs, in the deck view's style (same colors and icons;
 * custom statuses too): each sits on top of the row's bottom edge and sticks out below it, with a
 * dark folded corner where the ribbon wraps round from behind. The row makes room for them, so they
 * never cover its picture or text.
 */
export function TabbedRow({ statuses, children }: { statuses: readonly string[]; /** Draws the row; put `rowStyle` on it, which leaves an empty strip along its bottom for the tabs to lie on, clear of its picture and text. */ children: (rowStyle: ViewStyle | undefined) => ReactNode }) {
  const choices = useStatusChoices();
  const tabs = choices(statuses).filter((status) => statuses.includes(status.id));
  return (
    <View style={tabs.length > 0 ? { marginBottom: hang } : undefined}>
      {children(tabs.length > 0 ? { paddingBottom: tabHeight - hang + 4 + 8 } : undefined)}
      {tabs.length > 0 && (
        <View style={[styles.tabs, { bottom: -hang }]} pointerEvents="none">
          {tabs.map((status) => (
            <View key={status.id} accessible accessibilityLabel={status.label} style={[styles.tab, { backgroundColor: status.color }]}>
              <View style={[styles.fold, { borderRightColor: mixColors(status.color, '#000000', 0.22) }]} />
              <StatusIcon icon={status.icon} size={15} color={status.ink} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { position: 'absolute', left: 20, flexDirection: 'row', gap: 12, zIndex: 1 },
  tab: {
    width: 30,
    height: tabHeight,
    alignItems: 'center',
    justifyContent: 'center',
    // Square at the bottom left, where the fold meets it, so the fold reads as part of the ribbon.
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    borderBottomLeftRadius: 0,
    boxShadow: '2px 3px 6px rgba(0, 0, 0, 0.4)',
  },
  // Below the row's edge, a dark corner as wide and tall as the tab sticks out, sloping from the edge down
  // to the tab's bottom left corner, as if the ribbon passes behind the row and wraps round it.
  fold: {
    position: 'absolute',
    left: -hang,
    top: tabHeight - hang,
    width: 0,
    height: 0,
    borderRightWidth: hang,
    borderBottomWidth: hang,
    borderBottomColor: 'transparent',
  },
});
