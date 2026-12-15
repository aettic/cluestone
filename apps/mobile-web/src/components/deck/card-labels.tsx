import type { CardAnnotation } from '@cluestone/db';
import { type CardRoleIndex, editCardRoles, gameChangerStatus, rolesForCard } from '@cluestone/domain';
import { useEffect, useRef, useState } from 'react';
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

  if (show === 'note') return <CardNote note={annotation.note ?? ''} onSave={(note) => onChange({ note })} />;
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
/** How long after the last keystroke a note saves. It also saves when the box loses focus or the dialog closes. */
const noteSaveDelay = 800;

/**
 * Your own note on a card in this deck, such as why it's in or what to swap it for. Kept
 * with the card's statuses and roles (per deck and Oracle card), so it survives printing
 * swaps, the maybeboard and new revisions. It saves as you type.
 */
function CardNote({ note, onSave }: { note: string; onSave: (note: string) => void }) {
  const colors = usePalette();
  const [text, setText] = useState(note);
  const saved = useRef(note);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef({ text, onSave });
  useEffect(() => {
    latest.current = { text, onSave };
  });
  const save = () => {
    clearTimeout(pending.current);
    const { text: current, onSave: write } = latest.current;
    if (current.trim() === saved.current.trim()) return;
    saved.current = current;
    write(current);
  };
  // Whatever is still unsaved goes when the dialog closes.
  useEffect(() => () => save(), []);
  return (
    <TextInput
      accessibilityLabel="Card note"
      placeholder="Add a note: why it's in, what to swap it for…"
      placeholderTextColor={colors.textMuted}
      multiline
      value={text}
      onChangeText={(value) => {
        setText(value);
        clearTimeout(pending.current);
        pending.current = setTimeout(save, noteSaveDelay);
      }}
      onBlur={save}
      style={[styles.note, { color: colors.text, backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
    />
  );
}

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
  note: {
    minHeight: 88,
    fontSize: 15,
    lineHeight: 21,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    textAlignVertical: 'top',
  },
  countRow: { flexDirection: 'row', justifyContent: 'space-between' },
  countLabel: { fontSize: 14 },
  countValue: { fontSize: 14, fontVariant: ['tabular-nums'] },
});
