import { cardRoles, roleId } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { Pencil, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCardRoles } from '@/components/card-roles';
import { ConfirmDialog, Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import { TextField } from '@/components/text-field';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A role being edited: `builtIn` is a default role's id; otherwise a custom role (`label` empty when new). */
interface EditableRole {
  label: string;
  builtIn?: string;
}

/**
 * Card roles in Settings: the default roles and your own, shared by every deck. Roles have no icon or
 * color, just a name, grey like the Card roles list in a deck's sidebar. Renaming one changes it on all your cards.
 */
export function CardRoleSettings() {
  const colors = usePalette();
  const { settings, define } = useCardRoles();
  const [editing, setEditing] = useState<EditableRole>();
  const rows = useMemo<EditableRole[]>(
    () =>
      [...define([])].map(([id, label]) => ({ label, builtIn: cardRoles.some((role) => role.id === id) ? id : undefined })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings],
  );
  return (
    <View style={styles.section}>
      <DialogText muted>Card roles, shared by all your decks. Tap one to rename it. Default roles still come from Scryfall.</DialogText>
      {rows.map((role) => (
        <Pressable
          key={role.builtIn ?? roleId(role.label)}
          accessibilityRole="button"
          accessibilityLabel={`Edit role ${role.label}`}
          onPress={() => setEditing(role)}
          style={[styles.row, { backgroundColor: colors.surfaceRaised }]}>
          <Text numberOfLines={1} style={[styles.rowLabel, { color: colors.text }]}>
            {role.label}
          </Text>
          <Pencil size={16} color={colors.textMuted} />
        </Pressable>
      ))}
      <DialogActions>
        <DialogButton label="New role" icon={Plus} fit onPress={() => setEditing({ label: '' })} />
      </DialogActions>
      {editing && <RoleEditor role={editing} onClose={() => setEditing(undefined)} />}
    </View>
  );
}

function RoleEditor({ role, onClose }: { role: EditableRole; onClose: () => void }) {
  const { saveCustom, removeCustom, saveBuiltIn, removeBuiltIn } = useCardRoles();
  const [label, setLabel] = useState(role.label);
  const [error, setError] = useState<string>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const isNew = !role.label && !role.builtIn;
  const done = async () => {
    try {
      if (role.builtIn) await saveBuiltIn(role.builtIn, label);
      else await saveCustom({ id: randomUUID(), label }, role.label || undefined);
      onClose();
    } catch (reason) {
      setError(describeError(reason));
    }
  };
  if (confirmingDelete) {
    return (
      <ConfirmDialog
        title={`Delete ${role.label}?`}
        message="This takes the role off every card that has it, in all your decks."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (role.builtIn) await removeBuiltIn(role.builtIn);
          else await removeCustom(role.label);
          onClose();
        }}
        onClose={() => setConfirmingDelete(false)}
      />
    );
  }
  return (
    <Dialog title={isNew ? 'New role' : 'Edit role'} onClose={onClose} maxWidth={480}>
      <TextField
        label="Name"
        value={label}
        onChangeText={(text) => {
          setLabel(text);
          setError(undefined);
        }}
        maxLength={40}
        autoFocus={isNew}
        error={error}
      />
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
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 10, paddingRight: spacing.md, borderRadius: radius.sm },
  rowLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
});
