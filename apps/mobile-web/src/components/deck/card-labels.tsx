import type { CardAnnotation } from '@cluestone/db';
import { type CardRoleIndex, editCardRoles, gameChangerStatus, rolesForCard } from '@cluestone/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { StatusButton, useStatusChoices } from '@/components/deck/filter-choices';
import { DialogButton, DialogText } from '@/components/dialog';
import { radius } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A card's statuses (what you have: owned, proxy …) and roles (what it does:
 * ramp, draw …) in a deck. Tap a label to switch it; type a new one to add a
 * custom status or role. Default roles come from Scryfall Tagger.
 */
export function CardLabels({
  name,
  annotation,
  roleIndex,
  roleLabels,
  customStatuses,
  onChange,
  show,
}: {
  /** Which half to show: the card dialog puts statuses and roles in different places. */
  show: 'statuses' | 'roles';
  name: string;
  annotation: CardAnnotation;
  roleIndex?: CardRoleIndex;
  /** Every role to offer, by id: the defaults and the deck's custom roles. */
  roleLabels: ReadonlyMap<string, string>;
  /** Custom statuses already used in this deck. */
  customStatuses: readonly string[];
  onChange: (changes: Partial<CardAnnotation>) => void;
}) {
  const choices = useStatusChoices();
  const defaults = [...(roleIndex?.rolesFor(name) ?? [])];
  const roles = rolesForCard({ card: { name }, ...annotation }, roleIndex);
  // Game Changer comes from Scryfall, so it isn't a switch here: the card dialog shows it as a fixed tag.
  const statusOptions = choices([...customStatuses, ...annotation.statuses], true).filter(
    (status) => status.id !== gameChangerStatus.id,
  );
  const toggleStatus = (id: string) =>
    onChange({
      statuses: annotation.statuses.includes(id) ? annotation.statuses.filter((status) => status !== id) : [...annotation.statuses, id],
    });
  const setRoles = (selected: string[]) => onChange(editCardRoles(selected, defaults, annotation));
  const selectedLabels = [...roleLabels].filter(([id]) => roles.has(id)).map(([, label]) => label);
  const toggleRole = (id: string, label: string) =>
    setRoles(roles.has(id) ? selectedLabels.filter((selected) => selected !== label) : [...selectedLabels, label]);

  if (show === 'statuses') {
    return (
      <View style={styles.labels}>
        <View style={styles.statusGrid}>
          {statusOptions.map((status) => (
            <StatusButton
              key={status.id}
              toggle
              status={status}
              chosen={annotation.statuses}
              onPress={() => toggleStatus(status.id)}
              style={styles.statusItem}
            />
          ))}
        </View>
        <AddLabel placeholder="New status" onAdd={(label) => toggleStatus(label)} />
      </View>
    );
  }
  return (
    <View style={styles.labels}>
      {!roleIndex && <DialogText muted>Default roles load from Scryfall when online.</DialogText>}
      <View style={styles.chips}>
        {[...roleLabels].map(([id, label]) => (
          <Chip key={id} label={label} selected={roles.has(id)} onPress={() => toggleRole(id, label)} />
        ))}
      </View>
      <AddLabel placeholder="New role" onAdd={(label) => setRoles([...selectedLabels, label])} />
    </View>
  );
}

/** A small on/off label. Without onPress it is fixed, like Game Changer, which comes from Scryfall. */
function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress?: () => void }) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole={onPress ? 'checkbox' : 'text'}
      accessibilityState={{ checked: selected, disabled: !onPress }}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: selected ? colors.tint : colors.border,
          backgroundColor: selected ? colors.tint : 'transparent',
        },
      ]}>
      <Text style={[styles.chipText, { color: selected ? '#fff' : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function AddLabel({ placeholder, onAdd }: { placeholder: string; onAdd: (label: string) => void }) {
  const colors = usePalette();
  const [text, setText] = useState('');
  const submit = () => {
    const label = text.trim();
    if (label) onAdd(label);
    setText('');
  };
  return (
    <View style={styles.addRow}>
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        returnKeyType="done"
        maxLength={32}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surfaceRaised,
            borderColor: colors.border,
          },
        ]}
      />
      <DialogButton label="Add" disabled={!text.trim()} onPress={submit} />
    </View>
  );
}

/** Small read-only counts, for the info pane. */
export function LabelCounts({ counts }: { counts: readonly { label: string; count: number }[] }) {
  const colors = usePalette();
  return (
    <View style={styles.counts}>
      {counts.map(({ label, count }) => (
        <View key={label} style={styles.countRow}>
          <Text style={[styles.countLabel, { color: colors.text }]}>{label}</Text>
          <Text style={[styles.countValue, { color: count ? colors.text : colors.textMuted }]}>{count}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  labels: { gap: 8 },
  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Two to a row at most, so the labels have room (a percentage width, which iOS honors where flexBasis wasn't).
  statusItem: { flexGrow: 1, width: '46%' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  chipText: { fontSize: 14, fontWeight: '600' },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    fontSize: 15,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  counts: { gap: 4 },
  countRow: { flexDirection: 'row', justifyContent: 'space-between' },
  countLabel: { fontSize: 14 },
  countValue: { fontSize: 14, fontVariant: ['tabular-nums'] },
});
