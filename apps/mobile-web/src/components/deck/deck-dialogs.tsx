import { type DeckChanges, type DeckRow, deckNameLimit, deckStatuses } from '@cluestone/db';
import {
  type CardRoleIndex,
  type DeckCard,
  type Pip,
  manaBucket,
  matchesCostFilter,
  maxCurveBucket,
  pipCodes,
  producedColors,
  roleDefinitions,
  rolesForCard,
} from '@cluestone/domain';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { PipButton, RoleButton, StatusButton, statusChoices } from '@/components/deck/filter-choices';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const message = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/** Name, status, bracket and Theorycrafted, plus Delete: what used to be the banner at the top of the deck. */
/** A deck's tags from their JSON column. */
export function readTagList(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function DeckSettingsDialog({
  deck,
  onChange,
  onDelete,
  onClose,
}: {
  deck: DeckRow;
  onChange: (changes: DeckChanges) => Promise<void>;
  onDelete: () => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [name, setName] = useState(deck.name);
  const [overview, setOverview] = useState(deck.overview ?? '');
  const [tags, setTags] = useState(readTagList(deck.tags).join(', '));
  const [error, setError] = useState<string>();
  const done = async () => {
    try {
      const changes: DeckChanges = {};
      if (name.trim() !== deck.name) changes.name = name;
      if (overview.trim() !== (deck.overview ?? '')) changes.overview = overview.trim() || null;
      const tagList = tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);
      if (tagList.join(',') !== readTagList(deck.tags).join(',')) changes.tags = tagList;
      if (Object.keys(changes).length > 0) await onChange(changes);
      onClose();
    } catch (reason) {
      setError(message(reason));
    }
  };
  return (
    <Dialog title="Deck settings" onClose={done}>
      <TextField
        label="Name"
        value={name}
        onChangeText={(text) => {
          setName(text);
          setError(undefined);
        }}
        maxLength={deckNameLimit}
        returnKeyType="done"
        onSubmitEditing={done}
        error={error}
      />
      <TextField
        label="Overview"
        value={overview}
        onChangeText={setOverview}
        multiline
        placeholder="What the deck does and how it wins."
        style={styles.overview}
      />
      <TextField label="Tags, separated by commas" value={tags} onChangeText={setTags} placeholder="Graveyard, Recursion, Angels" />
      <DialogText muted>Status</DialogText>
      <DialogActions>
        {deckStatuses.map((status) => (
          <DialogButton
            key={status.id}
            label={status.label}
            selected={deck.status === status.id}
            onPress={() => onChange({ status: status.id })}
          />
        ))}
      </DialogActions>
      <DialogText muted>Bracket: how powerful the deck is, from 1 (exhibition) to 5 (cEDH).</DialogText>
      <DialogActions>
        {[1, 2, 3, 4, 5].map((level) => (
          <DialogButton
            key={level}
            label={String(level)}
            selected={deck.bracket_level === level}
            onPress={() => onChange({ bracketLevel: level })}
          />
        ))}
        <DialogButton label="Not set" selected={deck.bracket_level === null} onPress={() => onChange({ bracketLevel: null })} />
      </DialogActions>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <DialogText>Theorycrafted</DialogText>
          <DialogText muted>A deck you’ve designed but not built with physical cards.</DialogText>
        </View>
        <Switch
          accessibilityLabel="Theorycrafted"
          value={deck.theorycrafted === 1}
          onValueChange={(theorycrafted) => onChange({ theorycrafted })}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
          {...{ activeThumbColor: '#fff' }}
        />
      </View>
      <DialogActions>
        <DialogButton label="Delete deck" kind="warning" onPress={onDelete} />
        <DialogButton label="Done" kind="primary" onPress={done} />
      </DialogActions>
    </Dialog>
  );
}

/**
 * What the deck's cards are filtered by. Within one kind, any choice matches
 * (mana value 2 or 3); across kinds, all must match (mana value 5 and a black
 * cost). Commanders are never filtered: they stay in the sidebar.
 */
export interface CardFilter {
  /** Mana curve buckets, 0 to 8 (8 means 8 or more). */
  manaValues: number[];
  /** Colors in the card's cost. */
  colors: Pip[];
  /** Colors of mana the card makes. */
  produces: Pip[];
  roles: string[];
  statuses: string[];
}

export const noFilter: CardFilter = {
  manaValues: [],
  colors: [],
  produces: [],
  roles: [],
  statuses: [],
};

export function isFiltering(filter: CardFilter): boolean {
  return Object.values(filter).some((choices: unknown[]) => choices.length > 0);
}

/** Adds a choice to a filter, or takes it off if it was on. */
export function toggleFilter<K extends keyof CardFilter>(filter: CardFilter, kind: K, value: CardFilter[K][number]): CardFilter {
  const list = filter[kind] as CardFilter[K][number][];
  return {
    ...filter,
    [kind]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
  };
}

/** Whether a card shows under a filter: see CardFilter. Each kind left empty lets every card through. */
export function matchesFilter(card: DeckCard, filter: CardFilter, roleIndex?: CardRoleIndex, identity: readonly string[] = []): boolean {
  if (filter.manaValues.length > 0) {
    const bucket = manaBucket(card.card);
    if (bucket === undefined || !filter.manaValues.includes(bucket)) return false;
  }
  if (!matchesCostFilter(card.card, filter.colors)) return false;
  if (filter.produces.length > 0) {
    const made = producedColors(card.card, identity);
    if (!filter.produces.some((code) => made.has(code))) return false;
  }
  if (filter.roles.length > 0) {
    const roles = rolesForCard(card, roleIndex);
    if (!filter.roles.some((role) => roles.has(role))) return false;
  }
  if (filter.statuses.length > 0) {
    const statuses = new Set([...(card.statuses ?? []), ...(card.card.gameChanger ? ['game-changer'] : [])]);
    if (!filter.statuses.some((status) => statuses.has(status))) return false;
  }
  return true;
}

/**
 * The toolbar's Filter menu, with the same choices as the sidebar: mana
 * value, mana symbols for cost and production, status rows and role buttons.
 */
export function FilterDialog({
  filter,
  cards,
  onChange,
  onClose,
}: {
  filter: CardFilter;
  cards: readonly DeckCard[];
  onChange: (filter: CardFilter) => void;
  onClose: () => void;
}) {
  const toggle = <K extends keyof CardFilter>(kind: K, value: CardFilter[K][number]) => onChange(toggleFilter(filter, kind, value));
  const statuses = statusChoices([...new Set(cards.flatMap((card) => card.statuses ?? []))]);
  const roles = [...roleDefinitions(cards)].sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <Dialog title="Filter cards" onClose={onClose}>
      <DialogText muted>Mana value</DialogText>
      <DialogActions>
        {Array.from({ length: maxCurveBucket + 1 }, (_, value) => (
          <DialogButton
            key={value}
            label={value === maxCurveBucket ? `${value}+` : String(value)}
            selected={filter.manaValues.includes(value)}
            onPress={() => toggle('manaValues', value)}
          />
        ))}
      </DialogActions>
      <DialogText muted>Mana in the cost</DialogText>
      <View style={styles.pips}>
        {pipCodes.map((code) => (
          <PipButton key={code} code={code} chosen={filter.colors} onPress={() => toggle('colors', code)} />
        ))}
      </View>
      <DialogText muted>Mana it makes</DialogText>
      <View style={styles.pips}>
        {pipCodes.map((code) => (
          <PipButton key={code} code={code} chosen={filter.produces} onPress={() => toggle('produces', code)} />
        ))}
      </View>
      <DialogText muted>Status</DialogText>
      <View style={styles.grid}>
        {statuses.map((status) => (
          <StatusButton
            key={status.id}
            status={status}
            chosen={filter.statuses}
            onPress={() => toggle('statuses', status.id)}
            style={styles.gridItem}
          />
        ))}
      </View>
      <DialogText muted>Role</DialogText>
      <View style={styles.roles}>
        {roles.map(([id, label]) => (
          <RoleButton key={id} id={id} label={label} chosen={filter.roles} onPress={() => toggle('roles', id)} />
        ))}
      </View>
      <DialogActions>
        <DialogButton label="Clear" disabled={!isFiltering(filter)} onPress={() => onChange(noFilter)} />
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

/** The kebab menu: Deck settings, Log game, Import and Export (and the view, on a phone). */
export function MoreMenu({
  views,
  onChoose,
  onClose,
}: {
  views?: { label: string; selected: boolean; onPress: () => void }[];
  onChoose: (action: 'settings' | 'import' | 'export' | 'delete') => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Deck" onClose={onClose}>
      {views && (
        <DialogActions>
          {views.map((view) => (
            <DialogButton key={view.label} label={view.label} selected={view.selected} onPress={view.onPress} />
          ))}
        </DialogActions>
      )}
      <DialogActions>
        <DialogButton label="Deck settings" onPress={() => onChoose('settings')} />
      </DialogActions>
      <DialogActions>
        <DialogButton label="Log game" disabled onPress={() => {}} />
      </DialogActions>
      <DialogText muted>Logging a game comes with the game history, next milestone.</DialogText>
      <DialogActions>
        <DialogButton label="Import" onPress={() => onChoose('import')} />
        <DialogButton label="Export" onPress={() => onChoose('export')} />
      </DialogActions>
      <DialogActions>
        <DialogButton label="Delete deck" kind="warning" onPress={() => onChoose('delete')} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  overview: { minHeight: 96, textAlignVertical: 'top' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  gridItem: { flexGrow: 1, flexBasis: '45%' },
  roles: { gap: 6 },
  switchText: { flex: 1, gap: spacing.xs },
});
