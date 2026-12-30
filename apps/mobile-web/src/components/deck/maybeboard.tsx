import type { MaybeboardCategory } from '@cluestone/db';
import { ChevronDown, ChevronRight, FolderInput, FolderPlus, Plus, ScanSearch } from 'lucide-react-native';
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { TextField } from '@/components/text-field';
import type { ListEntry } from '@/data/deck-list';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

/** A group of maybeboard cards: Uncategorized (null) or one of the deck's categories. */
export interface CategoryGroup {
  key: string;
  title: string;
  entries: ListEntry[];
  /** The category's id, or null for Uncategorized. */
  category: string | null;
}

const byName = (a: ListEntry, b: ListEntry) => (a.card?.name ?? '').localeCompare(b.card?.name ?? '');

/**
 * The maybeboard as the plugin shows it: not by card type but by the player's
 * own categories, Uncategorized first, then the rest in the order they were
 * made. Empty categories are kept so cards can be moved into them. Inside each,
 * cards go by name.
 */
export function maybeboardGroups(entries: readonly ListEntry[], categories: readonly MaybeboardCategory[]): CategoryGroup[] {
  const maybe = entries.filter((entry) => entry.section === 'maybeboard');
  const known = new Set(categories.map((category) => category.id));
  const categoryOf = (entry: ListEntry) => (entry.maybeboardCategory && known.has(entry.maybeboardCategory) ? entry.maybeboardCategory : null);
  return [{ id: null, name: 'Uncategorized' }, ...categories].map(({ id, name }) => ({
    key: id ?? 'uncategorized',
    title: name,
    category: id,
    entries: maybe.filter((entry) => categoryOf(entry) === id).sort(byName),
  }));
}

/** Where cards can be dropped: the deck itself, or one of the maybeboard's categories (null for Uncategorized). */
export type DropTarget = { kind: 'deck' } | { kind: 'category'; id: string | null };

/** How cards get moved between the deck and the maybeboard's categories. */
export interface Moving {
  /** A tap on a card's move handle: offer the categories to move it (and any other selected cards) to. */
  onChoose: (entry: ListEntry) => void;
  /** A card's handle was dragged onto a category (web): the entry ids that were dragged, and where to. */
  onDrop: (entryIds: readonly string[], target: DropTarget) => void;
  /** The entry ids a drag from this card carries: the whole selection when the card is in it, else just the card. */
  dragIds: (entry: ListEntry) => string[];
  /** Opens a category's rename and delete dialog. */
  onEditCategory: (category: MaybeboardCategory) => void;
}

/**
 * The cards being dragged by a move handle right now (web), shared with the
 * drop zones. Kept on an object: the web build's minifier mishandles a
 * reassigned module-level variable read just before it's cleared.
 */
const drag: { ids?: readonly string[] } = {};

/** A card (or the selection it is part of) is being dragged: web drop zones take it from here. */
export function startCardDrag(ids: readonly string[]) {
  drag.ids = ids;
}
export function endCardDrag() {
  drag.ids = undefined;
}

/**
 * A small button on a maybeboard card. Tap it to choose a category; on the
 * web, drag it onto a category to move the card there.
 */
export function MoveHandle({ entry, moving, inline }: { entry: ListEntry; moving: Moving; inline?: boolean }) {
  const colors = usePalette();
  const handle = useRef<ComponentRef<typeof Pressable>>(null);
  const latest = useRef({ entry, moving });
  useEffect(() => {
    latest.current = { entry, moving };
  });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const element = handle.current as unknown as HTMLElement | null;
    if (!element) return;
    element.draggable = true;
    const start = (event: DragEvent) => {
      event.stopPropagation();
      drag.ids = latest.current.moving.dragIds(latest.current.entry);
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', latest.current.entry.card?.name ?? '');
        // Drag a picture of the whole card, not just the little handle.
        const card = element.closest<HTMLElement>('[data-move-card]');
        if (card) event.dataTransfer.setDragImage(card, 24, 24);
      }
    };
    const end = () => {
      drag.ids = undefined;
    };
    element.addEventListener('dragstart', start);
    element.addEventListener('dragend', end);
    return () => {
      element.removeEventListener('dragstart', start);
      element.removeEventListener('dragend', end);
    };
  }, []);
  const name = entry.card?.name ?? 'card';
  return (
    <Pressable
      ref={handle}
      accessibilityRole="button"
      accessibilityLabel={`Move ${name} to a category`}
      onPress={() => moving.onChoose(entry)}
      hitSlop={6}
      {...({ dataSet: { 'move-handle': 'true' } } as object)}
      style={[
        inline ? styles.inlineHandle : styles.handle,
        !inline && { backgroundColor: 'rgba(0,0,0,0.75)' },
        Platform.OS === 'web' && ({ cursor: 'grab' } as object),
      ]}>
      <FolderInput size={inline ? 16 : 18} color={inline ? colors.textMuted : '#fff'} />
    </Pressable>
  );
}

/** Marks a card so a drag from its handle shows the whole card. */
export const moveCardData = { dataSet: { 'move-card': 'true' } } as object;

/** A category's (or the deck's) area: on the web, drop dragged cards here to move them into it. It lights up while a card is over it. */
export function DropZone({
  target,
  moving,
  style,
  children,
}: {
  target: DropTarget;
  moving: Moving | undefined;
  style?: object;
  children: ReactNode;
}) {
  const colors = usePalette();
  const zone = useRef<ComponentRef<typeof View>>(null);
  const [over, setOver] = useState(false);
  const onDrop = useRef(moving?.onDrop);
  const targetRef = useRef(target);
  useEffect(() => {
    onDrop.current = moving?.onDrop;
    targetRef.current = target;
  });
  const active = !!moving;
  useEffect(() => {
    if (Platform.OS !== 'web' || !active) return;
    const element = zone.current as unknown as HTMLElement | null;
    if (!element) return;
    const enter = (event: DragEvent) => {
      if (!drag.ids) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) return;
      setOver(false);
    };
    const drop = (event: DragEvent) => {
      const ids = drag.ids;
      if (!ids) return;
      event.preventDefault();
      setOver(false);
      onDrop.current?.(ids, targetRef.current);
      drag.ids = undefined;
    };
    const end = () => setOver(false);
    element.addEventListener('dragenter', enter);
    element.addEventListener('dragover', enter);
    element.addEventListener('dragleave', leave);
    element.addEventListener('drop', drop);
    window.addEventListener('dragend', end);
    return () => {
      element.removeEventListener('dragenter', enter);
      element.removeEventListener('dragover', enter);
      element.removeEventListener('dragleave', leave);
      element.removeEventListener('drop', drop);
      window.removeEventListener('dragend', end);
    };
  }, [active]);
  return (
    <View
      ref={zone}
      style={[
        style,
        styles.zone,
        over && { backgroundColor: withAlpha(colors.tint, 0.12), outlineColor: colors.tint, outlineStyle: 'dashed', outlineWidth: 2 },
      ]}>
      {children}
    </View>
  );
}

/**
 * The maybeboard below the deck's cards, as in the plugin: its heading and
 * count (tap to fold it away), Add to maybeboard, a box to make a new
 * category, then the cards by category.
 */
export function MaybeboardSection({
  count,
  onAdd,
  onAddCategory,
  children,
}: {
  count: number;
  onAdd: () => void;
  onAddCategory: (name: string) => Promise<void>;
  children: ReactNode;
}) {
  const colors = usePalette();
  const [open, setOpen] = useState(true);
  const [name, setName] = useState('');
  const Chevron = open ? ChevronDown : ChevronRight;
  const add = () => {
    if (!name.trim()) return;
    void onAddCategory(name).then(() => setName(''));
  };
  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Maybeboard, ${count} ${count === 1 ? 'card' : 'cards'}`}
        onPress={() => setOpen(!open)}
        style={[styles.heading, { borderColor: colors.border }]}>
        <Chevron size={22} color={colors.textMuted} />
        <Text style={[styles.title, { color: colors.text }]}>Maybeboard</Text>
        <Text style={[styles.count, { color: colors.textMuted }]}>{count}</Text>
      </Pressable>
      {open && (
        <>
          <View style={styles.controls}>
            <SmallButton label="Add to maybeboard" Icon={Plus} onPress={onAdd} />
            <View style={styles.newCategory}>
              <TextInput
                value={name}
                onChangeText={setName}
                onSubmitEditing={add}
                placeholder="Category name"
                accessibilityLabel="Category name"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
              />
              <SmallButton label="Add category" Icon={FolderPlus} disabled={!name.trim()} onPress={add} />
            </View>
          </View>
          {children}
        </>
      )}
    </View>
  );
}

/** The deck's tokens and game aids: a foldable section under the maybeboard, at the bottom of the page. */
export function TokensSection({
  count,
  onAdd,
  onIdentify,
  identifying,
  children,
}: {
  count: number;
  onAdd: () => void;
  /** Finds the tokens the deck's cards make and adds the ones not here yet. */
  onIdentify: () => void;
  identifying: boolean;
  children: ReactNode;
}) {
  const colors = usePalette();
  const [open, setOpen] = useState(true);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Tokens, ${count} ${count === 1 ? 'token' : 'tokens'}`}
        onPress={() => setOpen(!open)}
        style={[styles.heading, { borderColor: colors.border }]}>
        <Chevron size={22} color={colors.textMuted} />
        <Text style={[styles.title, { color: colors.text }]}>Tokens</Text>
        <Text style={[styles.count, { color: colors.textMuted }]}>{count}</Text>
      </Pressable>
      {open && (
        <>
          <View style={styles.controls}>
            <SmallButton label="Add token" Icon={Plus} onPress={onAdd} />
            <SmallButton label={identifying ? 'Identifying…' : 'Identify tokens'} Icon={ScanSearch} disabled={identifying} onPress={onIdentify} />
          </View>
          {children}
        </>
      )}
    </View>
  );
}

function SmallButton({ label, Icon, disabled, onPress }: { label: string; Icon: typeof Plus; disabled?: boolean; onPress: () => void }) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }, disabled && styles.disabled]}>
      <Icon size={17} color={colors.text} />
      <Text style={[styles.buttonText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

/** Picks the category to move maybeboard cards to. The one they're all in already is marked. */
export function MoveToCategoryDialog({
  entries,
  categories,
  onMove,
  onClose,
}: {
  entries: readonly ListEntry[];
  categories: readonly MaybeboardCategory[];
  onMove: (category: string | null) => void;
  onClose: () => void;
}) {
  const known = new Set(categories.map((category) => category.id));
  const current = new Set(entries.map((entry) => (entry.maybeboardCategory && known.has(entry.maybeboardCategory) ? entry.maybeboardCategory : null)));
  const only = current.size === 1 ? [...current][0] : undefined;
  const title = entries.length === 1 ? `Move ${entries[0]?.card?.name ?? 'card'}` : `Move ${entries.length} cards`;
  return (
    <Dialog title={title} onClose={onClose}>
      {categories.length === 0 && <DialogText muted>Make a category first, with Add category in the maybeboard.</DialogText>}
      <View style={styles.choices}>
        {[{ id: null, name: 'Uncategorized' }, ...categories].map((category) => (
          <DialogButton
            key={category.id ?? 'uncategorized'}
            label={category.name}
            selected={only === category.id}
            onPress={() => onMove(category.id)}
          />
        ))}
      </View>
    </Dialog>
  );
}

/** Renames or deletes a category. Deleting leaves its cards in the maybeboard, uncategorized. */
export function CategoryDialog({
  category,
  onRename,
  onDelete,
  onClose,
}: {
  category: MaybeboardCategory;
  onRename: (name: string) => Promise<void>;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(category.name);
  const [error, setError] = useState<string>();
  const save = () =>
    void onRename(name)
      .then(onClose)
      .catch((reason: unknown) => setError(describeError(reason)));
  return (
    <Dialog title="Edit category" onClose={onClose}>
      <TextField label="Name" value={name} onChangeText={setName} onSubmitEditing={save} error={error} autoFocus />
      <DialogText muted>Deleting the category keeps its cards in the maybeboard, under Uncategorized.</DialogText>
      <DialogActions>
        <DialogButton label="Delete" kind="warning" onPress={onDelete} />
        <DialogButton label="Save" save kind="primary" disabled={!name.trim()} onPress={save} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: spacing.xs,
    borderRadius: radius.sm,
  },
  title: { fontSize: 24, fontWeight: '700', flex: 1 },
  count: { fontSize: 19, fontWeight: '600' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  newCategory: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  input: {
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 180,
    flexShrink: 1,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  choices: { gap: spacing.sm },
  zone: { borderRadius: radius.md },
  handle: {
    position: 'absolute',
    top: 4,
    right: 6,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineHandle: { padding: 4, borderRadius: radius.sm },
});
