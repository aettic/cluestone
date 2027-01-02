import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { StatusIcon, useStatusChoices } from '@/components/deck/filter-choices';

/** How far the tabs hang below the row, and how far up behind it they start. */
const hang = 16;
const tuck = 8;

/**
 * A row with its card's status tags as ribbon tabs sticking out of the bottom edge, in the deck view's
 * style (same colors and icons; custom statuses too): tucked behind the row, hanging below it.
 */
export function TabbedRow({ statuses, children }: { statuses: readonly string[]; children: ReactNode }) {
  const choices = useStatusChoices();
  const tabs = choices(statuses).filter((status) => statuses.includes(status.id));
  return (
    <View style={tabs.length > 0 ? { marginBottom: hang } : undefined}>
      {tabs.length > 0 && (
        <View style={[styles.tabs, { bottom: -hang }]} pointerEvents="none">
          {tabs.map((status) => (
            <View key={status.id} accessible accessibilityLabel={status.label} style={[styles.tab, { backgroundColor: status.color, height: hang + tuck }]}>
              <StatusIcon icon={status.icon} size={15} color={status.ink} />
            </View>
          ))}
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { position: 'absolute', left: 16, flexDirection: 'row', gap: 8 },
  tab: {
    width: 30,
    alignItems: 'center',
    // The icon sits in the part below the row; the top is tucked behind it.
    justifyContent: 'flex-end',
    paddingBottom: 3,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    boxShadow: '2px 3px 6px rgba(0, 0, 0, 0.4)',
  },
});
