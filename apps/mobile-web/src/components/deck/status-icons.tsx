import { StyleSheet, View } from 'react-native';

import { StatusIcon, useStatusChoices } from '@/components/deck/filter-choices';

/** A card's status tags at a glance: one small colored square with its icon for each (Owned, Proxy …). */
export function StatusIcons({ statuses, size = 22 }: { statuses: readonly string[]; size?: number }) {
  const choices = useStatusChoices();
  const tags = choices(statuses).filter((status) => statuses.includes(status.id));
  if (tags.length === 0) return null;
  return (
    <View style={styles.row}>
      {tags.map((status) => (
        <View key={status.id} accessible accessibilityLabel={status.label} style={[styles.tag, { width: size, height: size, borderRadius: size / 4, backgroundColor: status.color }]}>
          <StatusIcon icon={status.icon} size={Math.round(size * 0.65)} color={status.ink} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { alignItems: 'center', justifyContent: 'center' },
});
