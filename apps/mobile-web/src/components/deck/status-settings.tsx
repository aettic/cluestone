import type { CustomCardStatus } from '@cluestone/db';
import { type BuiltInCardStatus, cardStatuses } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { Check, Pencil, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCustomStatuses } from '@/components/custom-statuses';
import { StatusIcon, customStatusColor, inkFor } from '@/components/deck/filter-choices';
import { ColorPicker } from '@/components/color-picker';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { lucideIconNames } from '@/components/lucide-icons';
import { TextField } from '@/components/text-field';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

/** Quick colors; the picker below them reaches any other. The first six match the built-in statuses' tones. */
const swatches = [
  '#388456',
  '#d78332',
  '#bf5c70',
  '#258495',
  '#8058b0',
  '#942a36',
  '#2f6fb3',
  '#3f8a4a',
  '#b8962a',
  '#c46a1f',
  '#b3362f',
  '#7146a6',
  '#d65db1',
  '#1f9e89',
  '#6b6b6b',
  '#1c1c1e',
];

/** How many matching icons the picker shows at once; typing narrows them. */
const iconLimit = 120;

/** A status being edited; `builtIn` is set for one of the six defaults, which cards store by id. */
type EditableStatus = CustomCardStatus & { builtIn?: BuiltInCardStatus };

/**
 * Card statuses, in Deck settings and in Settings: the default statuses and your own, each with its
 * color and icon, and a button to make another. They're shared by every deck;
 * statuses this deck's cards use that have no color or icon yet are listed too.
 */
export function CustomStatusSettings({ usedInDeck = [] }: { usedInDeck?: readonly string[] }) {
  const colors = usePalette();
  const { statuses, builtIns } = useCustomStatuses();
  const [editing, setEditing] = useState<EditableStatus>();
  const rows = useMemo(() => {
    const unstyled = usedInDeck
      .filter((label) => !cardStatuses.some((builtIn) => builtIn.id === label))
      .filter((label) => !statuses.some((status) => status.label === label))
      .map((label) => ({ id: '', label, icon: null, color: null }));
    const defaults: EditableStatus[] = builtIns.map((status) => ({ ...status, builtIn: status.id }));
    return [...defaults, ...[...statuses, ...unstyled].sort((a, b) => a.label.localeCompare(b.label))];
  }, [statuses, builtIns, usedInDeck]);
  return (
    <View style={styles.section}>
      <DialogText muted>Card statuses, shared by all your decks. Tap one to change its name, color or icon.</DialogText>
      {rows.map((status: EditableStatus) => {
        const color = status.color ?? customStatusColor;
        return (
          <Pressable
            key={status.id || status.label}
            accessibilityRole="button"
            accessibilityLabel={`Edit status ${status.label}`}
            onPress={() => setEditing(status)}
            style={[styles.row, { backgroundColor: withAlpha(color, 0.4) }]}>
            <View style={[styles.swatch, { backgroundColor: color }]}>
              <StatusIcon icon={status.icon ?? 'tag'} size={18} color={inkFor(color)} />
            </View>
            <Text numberOfLines={1} style={[styles.rowLabel, { color: colors.text }]}>
              {status.label}
            </Text>
            <Pencil size={16} color={colors.textMuted} />
          </Pressable>
        );
      })}
      <DialogActions>
        <DialogButton
          label="New status"
          icon={Plus}
          fit
          onPress={() => setEditing({ id: '', label: '', icon: 'tag', color: swatches[6]! })}
        />
      </DialogActions>
      {editing && <StatusEditor status={editing} onClose={() => setEditing(undefined)} />}
    </View>
  );
}

/** Name, color and Lucide icon for one custom status, with a preview. */
function StatusEditor({ status, onClose }: { status: EditableStatus; onClose: () => void }) {
  const colors = usePalette();
  const { save, remove, saveBuiltIn, removeBuiltIn } = useCustomStatuses();
  const [label, setLabel] = useState(status.label);
  const [color, setColor] = useState(status.color ?? customStatusColor);
  const [icon, setIcon] = useState(status.icon ?? 'tag');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const isNew = !status.id && !status.builtIn;
  const icons = useMemo(() => {
    const words = search.trim().toLowerCase().split(/[\s-]+/).filter(Boolean);
    const found = lucideIconNames.filter((name) => words.every((word) => name.includes(word)));
    // Keep the chosen icon in view while browsing.
    return found.includes(icon) ? found.slice(0, iconLimit) : [icon, ...found.slice(0, iconLimit - 1)];
  }, [search, icon]);
  const ink = inkFor(color);
  const done = async () => {
    try {
      if (status.builtIn) await saveBuiltIn(status.builtIn, { label, color, icon });
      else await save({ id: status.id || randomUUID(), label, icon, color }, status.label || undefined);
      onClose();
    } catch (reason) {
      setError(describeError(reason));
    }
  };

  if (confirmingDelete) {
    return (
      <Dialog title={`Delete ${status.label}?`} onClose={() => setConfirmingDelete(false)}>
        <DialogText>This takes the status off every card that has it, in all your decks.</DialogText>
        <DialogActions>
          <DialogButton label="Cancel" onPress={() => setConfirmingDelete(false)} />
          <DialogButton
            label="Delete"
            kind="warning"
            onPress={async () => {
              if (status.builtIn) await removeBuiltIn(status.builtIn);
              else await remove(status);
              onClose();
            }}
          />
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog title={status.label ? 'Edit status' : 'New status'} onClose={onClose} maxWidth={560}>
      <View style={[styles.preview, { backgroundColor: withAlpha(color, 0.4) }]}>
        <View style={[styles.swatch, { backgroundColor: color }]}>
          <StatusIcon icon={icon} size={18} color={ink} />
        </View>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label.trim() || 'Status name'}</Text>
      </View>
      <TextField
        label="Name"
        value={label}
        onChangeText={(text) => {
          setLabel(text);
          setError(undefined);
        }}
        maxLength={40}
        autoFocus={!status.label}
        error={error}
      />
      <DialogText muted>Color</DialogText>
      <View style={styles.swatches}>
        {swatches.map((swatch) => (
          <Pressable
            key={swatch}
            accessibilityRole="radio"
            accessibilityLabel={swatch}
            accessibilityState={{ checked: color === swatch }}
            onPress={() => setColor(swatch)}
            style={[styles.colorButton, { backgroundColor: swatch, borderColor: color === swatch ? colors.text : 'transparent' }]}>
            {color === swatch && <Check size={16} color={inkFor(swatch)} strokeWidth={3} />}
          </Pressable>
        ))}
      </View>
      <ColorPicker value={color} onChange={setColor} />
      <TextField label="Icon" clearable value={search} onChangeText={setSearch} placeholder="Search Lucide icons: sparkles, gem, box…" autoCapitalize="none" autoCorrect={false} />
      <View style={styles.icons}>
        {icons.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: icon === name }}
            onPress={() => setIcon(name)}
            style={[
              styles.iconButton,
              { backgroundColor: icon === name ? color : colors.surfaceRaised, borderColor: icon === name ? colors.text : colors.border },
            ]}>
            <StatusIcon icon={name} size={20} color={icon === name ? ink : colors.text} />
          </Pressable>
        ))}
      </View>
      {icons.length >= iconLimit && <DialogText muted>Showing the first {iconLimit}. Type to find others.</DialogText>}
      <DialogActions>
        {!isNew && <DialogButton label="Delete" kind="warning" onPress={() => setConfirmingDelete(true)} />}
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label="Save" save kind="primary" onPress={done} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 6, paddingRight: spacing.md, borderRadius: radius.sm },
  rowLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
  swatch: { width: 30, height: 30, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 6, borderRadius: radius.sm },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  colorButton: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  iconButton: { width: 40, height: 40, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
