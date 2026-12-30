import type { CardAnnotation } from '@cluestone/db';
import { type CardRoleIndex, editCardRoles, gameChangerStatus, roleId, rolesForCard } from '@cluestone/domain';
import { ArrowRightLeft, CircleCheck, FolderInput, type LucideIcon, Tags, Trash, X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AddLabel } from '@/components/deck/card-labels';
import { RoleButton, StatusButton, useStatusChoices } from '@/components/deck/filter-choices';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import type { ListEntry } from '@/data/deck-list';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** One card's label change, by its Oracle id (statuses and roles belong to the card, not the printing). */
export interface LabelChange {
  oracleId: string;
  changes: Partial<CardAnnotation>;
}

interface Labelled {
  oracleId: string;
  name: string;
  annotation: CardAnnotation;
}

const noLabels: CardAnnotation = { statuses: [], addedRoles: [], removedRoles: [] };

/** The selected cards, one per card even when two printings of it are selected. */
function labelledCards(entries: readonly ListEntry[]): Labelled[] {
  const cards = new Map<string, Labelled>();
  for (const entry of entries) {
    if (!entry.card || cards.has(entry.card.oracleId)) continue;
    cards.set(entry.card.oracleId, { oracleId: entry.card.oracleId, name: entry.card.name, annotation: entry.annotation ?? noLabels });
  }
  return [...cards.values()];
}

/**
 * The bar shown while cards are selected, with what can be done to all of
 * them at once: statuses, roles, moving between the deck and the maybeboard,
 * and removing them.
 */
export function SelectionBar({
  count,
  allInMaybeboard,
  onStatuses,
  onRoles,
  onMove,
  cannotMove,
  onCategory,
  onRemove,
  onSelectAll,
  onDone,
}: {
  /** How many card rows are selected. */
  count: number;
  /** When every selected card is in the maybeboard, Move sends them to the deck instead. */
  allInMaybeboard: boolean;
  onStatuses: () => void;
  onRoles: () => void;
  onMove: () => void;
  /** On when only commanders or the companion are selected: they can't move. */
  cannotMove?: boolean;
  /** Offered when every selected card is in the maybeboard: move them to a category. */
  onCategory?: () => void;
  onRemove: () => void;
  onSelectAll: () => void;
  onDone: () => void;
}) {
  const colors = usePalette();
  const none = count === 0;
  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.count, { color: colors.text }]}>{none ? 'Select cards' : `${count} selected`}</Text>
      <BarButton label="Select all" onPress={onSelectAll} />
      <BarButton label="Statuses" Icon={CircleCheck} disabled={none} onPress={onStatuses} />
      <BarButton label="Roles" Icon={Tags} disabled={none} onPress={onRoles} />
      <BarButton label={allInMaybeboard ? 'Move to deck' : 'Move to maybeboard'} Icon={ArrowRightLeft} disabled={none || cannotMove} onPress={onMove} />
      {onCategory && <BarButton label="Category" Icon={FolderInput} onPress={onCategory} />}
      <BarButton label="Remove" Icon={Trash} danger disabled={none} onPress={onRemove} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Stop selecting"
        onPress={onDone}
        hitSlop={8}
        style={(state) => [styles.close, (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceRaised }]}>
        <X size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

function BarButton({
  label,
  Icon,
  danger,
  disabled,
  onPress,
}: {
  label: string;
  Icon?: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = usePalette();
  const ink = danger ? '#e5534b' : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        styles.button,
        { backgroundColor: hovered || pressed ? colors.border : colors.surfaceRaised },
        disabled && styles.disabled,
      ]}>
      {Icon && <Icon size={16} color={ink} />}
      <Text style={[styles.buttonText, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Statuses for every selected card. A status all of them have shows as on,
 * and tapping it takes it off all of them; otherwise tapping adds it to the
 * ones without it. A number shows how many have a status some of them have.
 */
export function BulkStatusesDialog({
  entries,
  customStatuses,
  onChange,
  onClose,
}: {
  entries: readonly ListEntry[];
  customStatuses: readonly string[];
  onChange: (changes: LabelChange[]) => void;
  onClose: () => void;
}) {
  const cards = labelledCards(entries);
  const choices = useStatusChoices();
  const options = choices(customStatuses, true).filter((status) => status.id !== gameChangerStatus.id);
  const having = (id: string) => cards.filter((card) => card.annotation.statuses.includes(id)).length;
  const toggle = (id: string) => {
    const all = having(id) === cards.length;
    onChange(
      cards
        .filter((card) => card.annotation.statuses.includes(id) === all)
        .map((card) => ({
          oracleId: card.oracleId,
          changes: {
            statuses: all ? card.annotation.statuses.filter((status) => status !== id) : [...card.annotation.statuses, id],
          },
        })),
    );
  };
  const everyone = options.filter((status) => cards.length > 0 && having(status.id) === cards.length).map((status) => status.id);
  return (
    <Dialog title={`Statuses for ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`} onClose={onClose}>
      <View style={styles.grid}>
        {options.map((status) => {
          const count = having(status.id);
          return (
            <StatusButton
              key={status.id}
              toggle
              status={status}
              chosen={everyone}
              count={count > 0 && count < cards.length ? count : undefined}
              onPress={() => toggle(status.id)}
              style={styles.gridItem}
            />
          );
        })}
      </View>
      <AddLabel placeholder="New status" onAdd={(label) => !everyone.includes(label) && toggle(label)} />
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

/** Roles for every selected card, on and off the same way as statuses. */
export function BulkRolesDialog({
  entries,
  roleIndex,
  roleLabels,
  allRoleLabels,
  onUseRole,
  onChange,
  onClose,
}: {
  entries: readonly ListEntry[];
  roleIndex?: CardRoleIndex;
  roleLabels: ReadonlyMap<string, string>;
  /** Your whole role library, so editing one role keeps the others a card has. */
  allRoleLabels?: ReadonlyMap<string, string>;
  onUseRole?: (id: string) => void;
  onChange: (changes: LabelChange[]) => void;
  onClose: () => void;
}) {
  const cards = labelledCards(entries).map((card) => ({
    ...card,
    roles: rolesForCard({ card: { name: card.name }, ...card.annotation }, roleIndex),
    defaults: [...(roleIndex?.rolesFor(card.name) ?? [])],
  }));
  const having = (id: string) => cards.filter((card) => card.roles.has(id)).length;
  const setRole = (id: string, label: string, on: boolean) => {
    if (on) onUseRole?.(id.startsWith('new:') ? roleId(label) : id);
    onChange(
      cards
        .filter((card) => card.roles.has(id) !== on)
        .map((card) => {
          const labels = [...(allRoleLabels ?? roleLabels)].filter(([role]) => card.roles.has(role) && role !== id).map(([, name]) => name);
          return { oracleId: card.oracleId, changes: editCardRoles(on ? [...labels, label] : labels, card.defaults, card.annotation) };
        }),
    );
  };
  const everyone = [...roleLabels.keys()].filter((id) => cards.length > 0 && having(id) === cards.length);
  return (
    <Dialog title={`Roles for ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`} onClose={onClose}>
      {!roleIndex && <DialogText muted>Default roles load from Scryfall when online.</DialogText>}
      <View style={styles.grid}>
        {[...roleLabels].map(([id, label]) => {
          const count = having(id);
          return (
            <View key={id} style={styles.gridItem}>
              <RoleButton
                id={id}
                label={label}
                count={count > 0 && count < cards.length ? count : undefined}
                chosen={everyone}
                onPress={() => setRole(id, label, having(id) < cards.length)}
              />
            </View>
          );
        })}
      </View>
      <AddLabel
        placeholder="New role"
        onAdd={(label) => {
          const existing = [...roleLabels].find(([, name]) => name.toLowerCase() === label.toLowerCase());
          setRole(existing?.[0] ?? `new:${label}`, existing?.[1] ?? label, true);
        }}
      />
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    boxShadow: '0 6px 24px rgba(0, 0, 0, 0.45)',
    maxWidth: '100%',
  },
  count: { fontSize: 16, fontWeight: '700', marginRight: spacing.xs, fontVariant: ['tabular-nums'] },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.pill },
  buttonText: { fontSize: 14, fontWeight: '600' },
  disabled: { opacity: 0.4 },
  close: { padding: 6, borderRadius: 999 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridItem: { flexGrow: 1, flexBasis: '45%' },
});
