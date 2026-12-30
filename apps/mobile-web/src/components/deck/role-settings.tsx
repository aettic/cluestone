import { cardRoles, roleId } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { Pencil, Plus, Tags } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { useCardRoles } from '@/components/card-roles';
import { ConfirmDialog, Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import { type OracleTag, useOracleTags } from '@/data/otag-catalog';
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
  const { settings, define, scope } = useCardRoles();
  const [editing, setEditing] = useState<EditableRole>();
  const [picking, setPicking] = useState(false);
  const rows = useMemo<EditableRole[]>(
    () =>
      [...define([])].map(([id, label]) => ({ label, builtIn: cardRoles.some((role) => role.id === id) || id.startsWith('otag:') ? id : undefined })),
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
          {scope.universal.includes(role.builtIn ?? roleId(role.label)) && <Text style={{ color: colors.textMuted, fontSize: 13 }}>All decks</Text>}
          <Pencil size={16} color={colors.textMuted} />
        </Pressable>
      ))}
      <DialogActions>
        <DialogButton label="New role" icon={Plus} fit onPress={() => setEditing({ label: '' })} />
        <DialogButton label="Add Scryfall tag" icon={Tags} fit onPress={() => setPicking(true)} />
      </DialogActions>
      {picking && <TagPicker onClose={() => setPicking(false)} />}
      {editing && <RoleEditor role={editing} onClose={() => setEditing(undefined)} />}
    </View>
  );
}

/** Scryfall writes tag names in lowercase; roles read better starting with a capital, like Ramp and Draw. */
const sentenceCase = (label: string) => label.charAt(0).toUpperCase() + label.slice(1);

/** How many tags the picker shows at once; typing narrows them. */
const tagLimit = 40;

/**
 * Scryfall's oracle tags (what a card does, from Scryfall Tagger), most-used first, to turn into roles.
 * Without the list, a tag's name can be typed instead.
 */
function TagPicker({ onClose }: { onClose: () => void }) {
  const colors = usePalette();
  const { addTag, settings } = useCardRoles();
  const tags = useOracleTags();
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string>();
  const words = search.trim().toLowerCase().split(/[\s-]+/).filter(Boolean);
  const taken = new Set(settings.tags.map((tag) => tag.id));
  const found = useMemo(
    () =>
      (tags ?? [])
        .filter((tag) => !taken.has(`otag:${tag.id}`) && words.every((word) => `${tag.slug} ${tag.label} ${tag.description ?? ''}`.toLowerCase().includes(word)))
        .slice(0, tagLimit),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tags, search, settings.tags],
  );
  const add = async (tag: { slug: string; label: string; tagId?: string }) => {
    try {
      await addTag(tag);
      onClose();
    } catch (reason) {
      setError(describeError(reason));
    }
  };
  const typed = search.trim().toLowerCase().replace(/\s+/g, '-');
  return (
    <Dialog title="Add Scryfall tag" onClose={onClose} maxWidth={560}>
      <DialogText muted>
        Scryfall Tagger describes what cards do. Pick a tag to use it as a role: cards that have it get it, and you can rename it afterward.
      </DialogText>
      <TextField label="Search tags" clearable value={search} onChangeText={setSearch} placeholder="ramp, sweeper, mana-rock…" autoCapitalize="none" autoCorrect={false} error={error} />
      {tags === undefined && <DialogText muted>Loading tags…</DialogText>}
      {tags === null && <DialogText muted>{"The tag list isn't available right now. Type a Scryfall tag name and add it."}</DialogText>}
      {found.map((tag: OracleTag) => (
        <Pressable
          key={tag.id}
          accessibilityRole="button"
          accessibilityLabel={`Add tag ${tag.label}`}
          onPress={() => add({ slug: tag.slug, label: sentenceCase(tag.label), tagId: tag.id })}
          style={[styles.row, { backgroundColor: colors.surfaceRaised }]}>
          <View style={styles.tagText}>
            <Text numberOfLines={1} style={[styles.rowLabel, { color: colors.text }]}>
              {sentenceCase(tag.label)}
            </Text>
            {!!tag.description && (
              <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 13 }}>
                {tag.description}
              </Text>
            )}
          </View>
          <Text style={{ color: colors.textMuted }}>{tag.count}</Text>
        </Pressable>
      ))}
      {tags !== undefined && typed.length > 0 && found.length === 0 && <DialogText muted>No matching tag in the list.</DialogText>}
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        {typed.length > 0 && <DialogButton label={`Add "${typed}"`} kind="primary" onPress={() => add({ slug: typed, label: '' })} />}
      </DialogActions>
    </Dialog>
  );
}

function RoleEditor({ role, onClose }: { role: EditableRole; onClose: () => void }) {
  const colors = usePalette();
  const { saveCustom, removeCustom, saveBuiltIn, removeBuiltIn, setUniversal, scope } = useCardRoles();
  const startedUniversal = scope.universal.includes(role.builtIn ?? roleId(role.label));
  const [universal, setUniversalChoice] = useState(startedUniversal);
  const [label, setLabel] = useState(role.label);
  const [error, setError] = useState<string>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const isNew = !role.label && !role.builtIn;
  const done = async () => {
    try {
      if (role.builtIn) await saveBuiltIn(role.builtIn, label);
      else await saveCustom({ id: randomUUID(), label }, role.label || undefined);
      const id = role.builtIn ?? roleId(label);
      if (universal !== startedUniversal || (isNew && universal)) await setUniversal(id, universal);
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
      <View style={styles.switchRow}>
        <View style={styles.tagText}>
          <Text style={[styles.rowLabel, { color: colors.text }]}>Show in all decks</Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>Off: it stays here until you add it to a deck from a card.</Text>
        </View>
        <Switch accessibilityLabel="Show in all decks" value={universal} onValueChange={setUniversalChoice} />
      </View>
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
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tagText: { flex: 1, gap: 2 },
  rowLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
});
