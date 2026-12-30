import type { ReactNode } from 'react';
import { ListFilter, SquareDashedMousePointer } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { NativePillButton, NativeViewSwitch } from '@/components/native-pill-button';

import { SegmentedSwitch, type SwitchOption } from '@/components/segmented-switch';
import { withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * Filter, Sort, the card view and Select, in a row above the card list. On iPhone Duo these sit with
 * the list they affect instead of in the side bar: Apple keeps controls near the content they
 * change, and a segmented control is too wide for the bar.
 */
export function ListControls<View extends string>({
  filtering,
  onFilter,
  sort,
  views,
  view,
  onView,
  choosing = false,
  onChoose,
}: {
  filtering: boolean;
  onFilter: () => void;
  /** The Sort button, beside Filter. */
  sort?: ReactNode;
  views: readonly SwitchOption<View>[];
  view: View;
  onView: (view: View) => void;
  choosing?: boolean;
  /** Left out where cards can't be selected, like a past revision. */
  onChoose?: () => void;
}) {
  // On iPhone and iPad every control in the row is a system control, so they all behave alike (Sort is one too).
  if (Platform.OS === 'ios') {
    return (
      <ViewRow>
        <NativePillButton label="Filter" systemImage="line.3.horizontal.decrease" selected={filtering} onPress={onFilter} />
        {sort}
        {views.length > 0 && <NativeViewSwitch options={views} value={view} onChange={(key) => onView(key as View)} />}
        {onChoose && <NativePillButton label={choosing ? 'Done selecting' : 'Select'} systemImage="checkmark.circle" selected={choosing} onPress={onChoose} />}
      </ViewRow>
    );
  }
  return (
    <ViewRow>
      <PillButton label="Filter" Icon={ListFilter} selected={filtering} onPress={onFilter} />
      {sort}
      {views.length > 0 && <SegmentedSwitch options={views} value={view} onChange={onView} />}
      {onChoose && <PillButton label={choosing ? 'Done selecting' : 'Select'} Icon={SquareDashedMousePointer} selected={choosing} onPress={onChoose} />}
    </ViewRow>
  );
}

function ViewRow({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export function PillButton({
  label,
  Icon,
  selected,
  onPress,
}: {
  label: string;
  Icon: typeof ListFilter;
  selected: boolean;
  /** Left out when something else (a native menu around the pill) takes the press. */
  onPress?: () => void;
}) {
  const colors = usePalette();
  const color = selected ? '#fff' : colors.textMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: selected ? colors.tint : withAlpha(colors.surfaceRaised, 0.55) },
        pressed && styles.pressed,
      ]}>
      <Icon size={18} strokeWidth={2} color={color} />
      <Text style={[styles.text, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  pill: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 22 },
  text: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
