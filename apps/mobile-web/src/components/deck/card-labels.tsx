import type { CardAnnotation } from '@cluestone/db';
import { type CardRoleIndex, editCardRoles, gameChangerStatus, roleId, rolesForCard } from '@cluestone/domain';
import { Check, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { StatusButton, useStatusChoices } from '@/components/deck/filter-choices';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { TextField } from '@/components/text-field';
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
  allRoleLabels,
  onUseRole,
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
  /** Your whole role library, by id, to pick from; defaults to the deck's roles. */
  allRoleLabels?: ReadonlyMap<string, string>;
  /** Called when a role outside this deck's roles is put on a card, so the deck takes it on. */
  onUseRole?: (id: string) => void;
  /** Custom statuses already used in this deck. */
  customStatuses: readonly string[];
  onChange: (changes: Partial<CardAnnotation>) => void;
}) {
  const colors = usePalette();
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
  const library = allRoleLabels ?? roleLabels;
  // Every role the card has counts here, also those this deck doesn't list, so editing one never drops another.
  const selectedLabels = [...library].filter(([id]) => roles.has(id)).map(([, label]) => label);
  const [picking, setPicking] = useState(false);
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
        {[...roleLabels]
          .filter(([id]) => roles.has(id))
          .map(([id, label]) => (
            <Chip key={id} label={label} selected onPress={() => toggleRole(id, label)} />
          ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add or remove roles"
          onPress={() => setPicking(true)}
          style={[styles.chip, { borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
          <Plus size={14} color={colors.text} />
          <Text style={[styles.chipText, { color: colors.text }]}>Roles</Text>
        </Pressable>
      </View>
      {picking && (
        <RolePicker
          deckRoles={roleLabels}
          library={library}
          has={new Set([...roles].filter((id) => roleLabels.has(id)))}
          onToggle={(id, label) => {
            if (!roleLabels.has(id)) {
              // From the rest of your library: the deck takes the role on, and the card gets it unless Scryfall already gave it.
              onUseRole?.(id);
              if (!roles.has(id)) toggleRole(id, label);
              return;
            }
            toggleRole(id, label);
          }}
          onAdd={(label) => {
            setRoles([...selectedLabels, label]);
            onUseRole?.(roleId(label));
          }}
          onClose={() => setPicking(false)}
        />
      )}

    </View>
  );
}

/** How many roles the picker lists at once; typing narrows them. */
const pickerLimit = 60;

/**
 * A checklist of your roles for one card: this deck's roles first, then the rest of your library. Checking
 * one from the library puts it on the card and adds it to the deck.
 */
function RolePicker({
  deckRoles,
  library,
  has,
  onToggle,
  onAdd,
  onClose,
}: {
  deckRoles: ReadonlyMap<string, string>;
  library: ReadonlyMap<string, string>;
  has: ReadonlySet<string>;
  onToggle: (id: string, label: string) => void;
  /** Makes a new role, puts it on the card and adds it to the deck. */
  onAdd: (label: string) => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [search, setSearch] = useState('');
  const rows = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = [...library].filter(([, label]) => words.every((word) => label.toLowerCase().includes(word)));
    const byName = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1]);
    return [
      ...matching.filter(([id]) => deckRoles.has(id)).sort(byName),
      ...matching.filter(([id]) => !deckRoles.has(id)).sort(byName),
    ];
  }, [library, deckRoles, search]);
  const firstOther = rows.findIndex(([id]) => !deckRoles.has(id));
  return (
    <Dialog title="Card roles" onClose={onClose} maxWidth={480}>
      <AddLabel placeholder="New role" onAdd={onAdd} />
      <TextField label="Search roles" clearable value={search} onChangeText={setSearch} placeholder="Find a role" autoCapitalize="none" autoCorrect={false} />
      {rows.slice(0, pickerLimit).map(([id, label], index) => (
        <View key={id} style={{ gap: 6 }}>
          {index === 0 && deckRoles.size > 0 && rows[0] && deckRoles.has(rows[0][0]) && <DialogText muted>In this deck</DialogText>}
          {index === firstOther && <DialogText muted>Your other roles. Picking one adds it to this deck.</DialogText>}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: has.has(id) }}
            accessibilityLabel={label}
            onPress={() => onToggle(id, label)}
            style={[styles.pickRow, { backgroundColor: colors.surfaceRaised }]}>
            <View style={[styles.pickBox, { borderColor: colors.border, backgroundColor: has.has(id) ? colors.tint : 'transparent' }]}>
              {has.has(id) && <Check size={14} color="#fff" strokeWidth={3} />}
            </View>
            <Text numberOfLines={1} style={[styles.chipText, { color: colors.text, flex: 1 }]}>
              {label}
            </Text>
          </Pressable>
        </View>
      ))}
      {rows.length === 0 && <DialogText muted>No roles match. Add roles in Settings.</DialogText>}
      {rows.length > pickerLimit && <DialogText muted>Showing the first {pickerLimit}. Type to find others.</DialogText>}
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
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
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.sm },
  pickBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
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
