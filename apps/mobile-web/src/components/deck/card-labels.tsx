import type { CardAnnotation } from '@cluestone/db';
import { type CardRoleIndex, editCardRoles, gameChangerStatus, rolesForCard } from '@cluestone/domain';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { StatusButton, useStatusChoices } from '@/components/deck/filter-choices';
import { DialogText } from '@/components/dialog';
import { LinkedNote, type NoteCard } from '@/components/linked-note';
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
  noteCards,
  onOpenCard,
}: {
  /** The deck's other cards, which the note links when it names them. */
  noteCards?: readonly NoteCard[];
  /** Opens a card the note links, by its key. */
  onOpenCard?: (key: string) => void;
  /** Which part to show: the card dialog puts statuses, the note and roles in different places. */
  show: 'statuses' | 'roles' | 'note';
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

  // Your own note on the card in this deck, such as why it's in or what to swap it for. Kept
  // with its statuses and roles (per deck and Oracle card), so it survives printing swaps, the
  // maybeboard and new revisions. Names of the deck's other cards in it link to them.
  if (show === 'note')
    return (
      <LinkedNote
        value={annotation.note ?? ''}
        onSave={(note) => onChange({ note })}
        cards={noteCards ?? []}
        onOpenCard={onOpenCard}
        label="Card note"
        placeholder="Add a note: why it's in, what to swap it for…"
        saveDelay={noteSaveDelay}
      />
    );
  if (show === 'statuses') {
    return (
      <View style={styles.labels}>
        {/* Two to a row, each half the row; plain flex rather than percentage widths, which went wrong after turning the phone. */}
        <View style={styles.statusGrid}>
          {pairs(statusOptions).map((pair) => (
            <View key={pair[0]!.id} style={styles.statusRow}>
              {pair.map((status) => (
                <StatusButton
                  key={status.id}
                  toggle
                  status={status}
                  chosen={annotation.statuses}
                  onPress={() => toggleStatus(status.id)}
                  style={styles.statusItem}
                />
              ))}
              {pair.length === 1 && <View style={styles.statusItem} />}
            </View>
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${placeholder.toLowerCase()}`}
        accessibilityState={{ disabled: !text.trim() }}
        disabled={!text.trim()}
        onPress={submit}
        style={({ pressed }) => [
          styles.addButton,
          { backgroundColor: colors.surfaceRaised, borderColor: colors.border },
          pressed && styles.pressed,
          !text.trim() && styles.disabled,
        ]}>
        <Plus size={18} color={colors.text} />
        <Text style={[styles.addText, { color: colors.text }]}>Add</Text>
      </Pressable>
    </View>
  );
}

/** Small read-only counts, for the info pane. */
/** How long after the last keystroke a card's note saves. It also saves when the box loses focus or the dialog closes. */
const noteSaveDelay = 800;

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

/** Items two at a time, for a two-column grid. */
function pairs<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += 2) rows.push(items.slice(index, index + 2));
  return rows;
}

const styles = StyleSheet.create({
  labels: { gap: 8 },
  statusGrid: { gap: 8 },
  statusRow: { flexDirection: 'row', gap: 8 },
  // Two to a row at most, so the labels have room (a percentage width, which iOS honors where flexBasis wasn't).
  statusItem: { flex: 1, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  chipText: { fontSize: 14, fontWeight: '600' },
  // The text box and Add button are each the size and shape of a status (half the row, 44 high), a little apart from the statuses.
  addRow: { flexDirection: 'row', gap: 8, marginTop: 3 },
  input: {
    flex: 1,
    minWidth: 0,
    height: 44,
    fontSize: 15,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  addButton: {
    flex: 1,
    minWidth: 0,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  addText: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  counts: { gap: 4 },
  countRow: { flexDirection: 'row', justifyContent: 'space-between' },
  countLabel: { fontSize: 14 },
  countValue: { fontSize: 14, fontVariant: ['tabular-nums'] },
});
