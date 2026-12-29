import { ArrowDown, ArrowDownUp, ArrowUp, Check } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { PillButton } from '@/components/deck/list-controls';
import { SegmentedSwitch } from '@/components/segmented-switch';
import { NativeSortMenu } from '@/components/native-sort-menu';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** One thing to choose in a sort menu (Group by, Then by, Sort by) and the choices for it. */
export interface SortGroup {
  title: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  /** Whether the sort runs backwards (Z to A, newest first), and how to change that. */
  descending: boolean;
  onDirection: (descending: boolean) => void;
}

/**
 * The Sort button: on iPhone and iPad it opens the system's menu (SwiftUI, with a submenu for each thing to choose
 * and a check on the current one); elsewhere it opens a dialog with the same choices as buttons.
 * `changed` fills the button when the sort isn't the default one.
 */
export function SortButton({ groups, changed = false }: { groups: readonly SortGroup[]; changed?: boolean }) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'ios') return <NativeSortMenu groups={groups} changed={changed} />;
  return (
    <>
      <PillButton label="Sort" Icon={ArrowDownUp} selected={changed} onPress={() => setOpen(true)} />
      {open && <SortDialog groups={groups} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The choices of a sort as rows of buttons, the chosen one highlighted. */
export function SortDialog({ groups, onClose, title = 'Sort' }: { groups: readonly SortGroup[]; onClose: () => void; title?: string }) {
  return (
    <Dialog title={title} onClose={onClose}>
      {groups.map((group) => (
        <SortChoices key={group.title} group={group} />
      ))}
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

/** One thing to choose, as a list down the dialog: every row the same height, a check on the chosen one. */
export function SortChoices({ group }: { group: SortGroup }) {
  const colors = usePalette();
  return (
    <>
      <DialogText muted>{group.title}</DialogText>
      <View accessibilityRole="radiogroup" style={styles.list}>
        {group.options.map((option) => {
          const selected = group.value === option.value;
          const ink = selected ? colors.background : colors.text;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => group.onChange(option.value)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: selected ? colors.accent : colors.surfaceRaised, borderColor: colors.border },
                pressed && styles.pressed,
              ]}>
              <Text numberOfLines={1} style={[styles.rowText, { color: ink }]}>
                {option.label}
              </Text>
              {selected && <Check size={20} strokeWidth={2.5} color={ink} />}
            </Pressable>
          );
        })}
      </View>
      <SegmentedSwitch
        options={directions}
        value={group.descending ? 'descending' : 'ascending'}
        onChange={(direction) => group.onDirection(direction === 'descending')}
      />
    </>
  );
}

const directions = [
  { key: 'ascending', label: 'Ascending', Icon: ArrowUp },
  { key: 'descending', label: 'Descending', Icon: ArrowDown },
] as const;

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1 },
  rowText: { flex: 1, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
