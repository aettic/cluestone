import { type DeckChanges, type DeckRow, deckNameLimit, deckStatuses, getCards, saveCards } from '@cluestone/db';
import { useCardRoles } from '@/components/card-roles';
import {
  type CardRoleIndex,
  type DeckCard,
  type Pip,
  type PrintedCard,
  manaBucket,
  matchesCostFilter,
  maxCurveBucket,
  pipCodes,
  producedColors,
  rolesForCard,
} from '@cluestone/domain';
import { useDatabase } from '@/data/database';
import { Archive, ChevronDown, CircleCheckBig, Hammer, Image as ImageIcon } from 'lucide-react-native';
import { ArtImage } from '@/components/art-image';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { ArtistCredit } from '@/components/card-text';
import { ArtworkPicker } from '@/components/deck/artwork-picker';
import { CustomStatusSettings } from '@/components/deck/status-settings';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { PipButton, RoleButton, StatusButton, uncategorizedId, uncategorizedStatus, useStatusChoices } from '@/components/deck/filter-choices';
import type { ListEntry } from '@/data/deck-list';
import { TextField } from '@/components/text-field';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

const message = (reason: unknown) => describeError(reason);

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
  commanders,
  companion,
  problems,
  companionUnchecked,
  onAddCommander,
  onAddCompanion,
  onChange,
  onDelete,
  customStatuses,
  onClose,
}: {
  deck: DeckRow;
  /** The deck's companion, kept outside the 100 cards. */
  companion?: ListEntry;
  /** Why a card breaks Commander rules, by entry id: shown beside the commanders and companion. */
  problems: ReadonlyMap<string, string | undefined>;
  /** Set when the companion's deck condition couldn't be fully checked. */
  companionUnchecked?: string;
  onAddCommander: () => void;
  onAddCompanion: () => void;
  /** The deck's commanders: their art shows on the tile unless other art is chosen. */
  commanders: readonly ListEntry[];
  /** Custom statuses the deck's cards use. */
  customStatuses: readonly string[];
  onChange: (changes: DeckChanges) => Promise<void>;
  onDelete: () => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [name, setName] = useState(deck.name);
  const [overview, setOverview] = useState(deck.overview ?? '');
  const [tags, setTags] = useState(readTagList(deck.tags).join(', '));
  const [error, setError] = useState<string>();
  const db = useDatabase();
  const [choosingArt, setChoosingArt] = useState(false);
  // The art chosen for the tile, if any; without one the tile uses the first commander's.
  const [chosenArt, setChosenArt] = useState<PrintedCard>();
  useEffect(() => {
    let cancelled = false;
    if (!deck.artwork) return;
    getCards(db, [deck.artwork]).then((cards) => {
      if (!cancelled) setChosenArt(cards.get(deck.artwork!));
    });
    return () => {
      cancelled = true;
    };
  }, [db, deck.artwork]);
  const artCard = deck.artwork ? chosenArt : (commanders[0]?.card ?? undefined);
  const bannerArt = artCard?.artCrop;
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
    <Dialog title="Deck settings" onClose={done} maxWidth={640} banner={<ArtBanner uri={bannerArt} onPress={() => setChoosingArt(true)} />}>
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
      {choosingArt && (
        <ArtworkPicker
          commanders={commanders}
          onChoose={async (artwork, printing) => {
            await saveCards(db, [printing]);
            await onChange({ artwork: artwork.id });
          }}
          onUseCommander={(printingId) => onChange({ artwork: printingId })}
          onClose={() => setChoosingArt(false)}
        />
      )}
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
        Deck artwork
      </Text>
      <View style={styles.artRow}>
        <View style={styles.artThumbColumn}>
          {bannerArt ? (
            <ArtImage source={{ uri: bannerArt }} style={styles.artThumb} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
          ) : (
            <View style={[styles.artThumb, { backgroundColor: colors.surfaceRaised }]} />
          )}
          <DialogButton fit label="Browse art" icon={ImageIcon} onPress={() => setChoosingArt(true)} />
        </View>
        <View style={styles.artInfo}>
          <Text numberOfLines={1} style={[styles.artName, { color: colors.text }]}>
            {artCard?.name ?? 'No artwork yet'}
          </Text>
          <ArtistCredit artist={artCard?.artist} />
        </View>
      </View>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
        Commanders and companion
      </Text>
      <DialogText muted>
        A deck can have up to two commanders (Partner, Choose a Background and the like) and one companion, which is kept outside the 100 cards. Any card can be chosen; one that doesn’t qualify gets a red border and a note.
      </DialogText>
      {[...commanders.map((entry) => ({ entry, role: 'Commander' })), ...(companion ? [{ entry: companion, role: 'Companion' }] : [])].map(({ entry, role }) => (
        <View key={entry.id} style={styles.partnerRow}>
          <Text style={{ color: colors.text }}>
            {role}: {entry.card?.name ?? 'Unknown card'}
          </Text>
          {problems.get(entry.id) ? <Text style={{ color: '#ff2d2d' }}>{problems.get(entry.id)}</Text> : null}
        </View>
      ))}
      {companion && companionUnchecked ? <DialogText muted>{companionUnchecked}.</DialogText> : null}
      <View style={styles.partnerButtons}>
        <DialogButton fit label="Add a commander" onPress={onAddCommander} />
        <DialogButton fit label={companion ? 'Change companion' : 'Add a companion'} onPress={onAddCompanion} />
      </View>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
        Status
      </Text>
      <DeckStatusMenu status={deck.status} onChange={(status) => onChange({ status })} />
      <BracketPicker value={deck.bracket_level} onChange={(bracketLevel) => onChange({ bracketLevel })} heading />
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
            Theorycrafted
          </Text>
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
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
        Card statuses
      </Text>
      <CustomStatusSettings usedInDeck={customStatuses} />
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
    const statuses = new Set([
      ...(card.statuses ?? []),
      ...(card.card.gameChanger ? ['game-changer'] : []),
      ...((card.statuses ?? []).length === 0 ? [uncategorizedId] : []),
    ]);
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
  roleLabels,
  onChange,
  onClose,
}: {
  filter: CardFilter;
  cards: readonly DeckCard[];
  /** The roles to offer, by id: this deck's. Every role when not given. */
  roleLabels?: ReadonlyMap<string, string>;
  onChange: (filter: CardFilter) => void;
  onClose: () => void;
}) {
  const toggle = <K extends keyof CardFilter>(kind: K, value: CardFilter[K][number]) => onChange(toggleFilter(filter, kind, value));
  const choices = useStatusChoices();
  const statuses = [...choices([...new Set(cards.flatMap((card) => card.statuses ?? []))]), uncategorizedStatus];
  const { define: defineRoles } = useCardRoles();
  const roles = [...(roleLabels ?? defineRoles(cards))].sort((a, b) => a[1].localeCompare(b[1]));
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

/** The kebab menu: Deck settings, Log game, Import, Export and Share link (and the view, on a phone). */
export function MoreMenu({
  views,
  onChoose,
  onClose,
}: {
  views?: { label: string; selected: boolean; onPress: () => void }[];
  onChoose: (action: 'settings' | 'log' | 'analysis' | 'import' | 'export' | 'print' | 'share' | 'delete') => void;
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
        <DialogButton label="Log game" onPress={() => onChoose('log')} />
        <DialogButton label="Analysis" onPress={() => onChoose('analysis')} />
      </DialogActions>
      <DialogActions>
        <DialogButton label="Import" onPress={() => onChoose('import')} />
        <DialogButton label="Export" onPress={() => onChoose('export')} />
      </DialogActions>
      <DialogActions>
        <DialogButton label="Print" onPress={() => onChoose('print')} />
        <DialogButton label="Share link" onPress={() => onChoose('share')} />
      </DialogActions>
      <DialogActions>
        <DialogButton label="Delete deck" kind="warning" onPress={() => onChoose('delete')} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  partnerRow: { gap: spacing.xs },
  partnerButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  artRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, zIndex: 5 },
  artThumbColumn: { gap: spacing.sm, alignItems: 'flex-start' },
  artThumb: { width: 112, height: 66, borderRadius: radius.sm },
  artInfo: { flex: 1, minWidth: 0, gap: 4 },
  artName: { fontSize: 16, fontWeight: '600' },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginTop: spacing.sm },
  bannerPress: { flex: 1 },
  bannerImage: { width: '100%', height: '100%' },
  bannerShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  bannerLabel: { color: '#fff', fontSize: 15, fontWeight: '600' },
  fade: Platform.select({
    web: { transitionProperty: 'opacity', transitionDuration: '180ms', transitionTimingFunction: 'ease' } as object,
    default: {},
  }),
  menu: { gap: spacing.xs },
  menuButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  menuList: { borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, paddingHorizontal: 14 },
  menuText: { flex: 1, fontSize: 15, fontWeight: '600' },
  overview: { minHeight: 96, textAlignVertical: 'top' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  gridItem: { flexGrow: 1, flexBasis: '45%' },
  roles: { gap: 6 },
  switchText: { flex: 1, gap: spacing.xs },
});

/** The deck's art across the top of Deck settings. Hovering dims it and offers to change it. */
/** A dialog's banner: the deck's art, tapped to choose other art. */
export function ArtBanner({ uri, onPress }: { uri?: string; onPress: () => void }) {
  const colors = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Choose artwork" onPress={onPress} style={styles.bannerPress}>
      {(state) => {
        const hovered = (state as { hovered?: boolean }).hovered === true;
        return (
          <>
            {uri ? (
              <ArtImage source={{ uri }} style={styles.bannerImage} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
            ) : (
              <View style={[styles.bannerImage, { backgroundColor: colors.surfaceRaised }]} />
            )}
            <View pointerEvents="none" style={[styles.bannerShade, styles.fade, { opacity: hovered || !uri ? 1 : 0 }]}>
              <ImageIcon size={32} color="#fff" />
              <Text style={styles.bannerLabel}>Choose artwork</Text>
            </View>
          </>
        );
      }}
    </Pressable>
  );
}

const statusIcons = { ready: CircleCheckBig, wip: Hammer, archived: Archive } as const;

/** The deck's bracket, 1 to 5, or Not set. */
export function BracketPicker({ value, onChange, heading }: { value: number | null; onChange: (level: number | null) => void; /** Deck settings' section heading, instead of New deck's muted label. */ heading?: boolean }) {
  const colors = usePalette();
  return (
    <>
      {heading ? (
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
          Bracket
        </Text>
      ) : (
        <DialogText muted>Bracket</DialogText>
      )}
      <DialogText muted>How powerful the deck is, from 1 (Exhibition) to 5 (Unlimited)</DialogText>
      <DialogActions>
        {[1, 2, 3, 4, 5].map((level) => (
          <DialogButton key={level} label={String(level)} selected={value === level} onPress={() => onChange(level)} />
        ))}
        <DialogButton label="Not set" selected={value === null} onPress={() => onChange(null)} />
      </DialogActions>
    </>
  );
}

/** The deck's status as a drop-down: the current one shows, and the list opens below it. `exclude` leaves options out (New deck has no Archived). */
export function DeckStatusMenu({
  status,
  onChange,
  exclude = [],
}: {
  status: DeckRow['status'];
  onChange: (status: DeckRow['status']) => void;
  exclude?: readonly DeckRow['status'][];
}) {
  const colors = usePalette();
  const [open, setOpen] = useState(false);
  const current = deckStatuses.find((option) => option.id === status) ?? deckStatuses[0];
  const Icon = statusIcons[current.id];
  const choose = (id: DeckRow['status']) => {
    setOpen(false);
    if (id !== status) onChange(id);
  };
  return (
    <View style={styles.menu}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Status: ${current.label}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={[styles.menuButton, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <Icon size={18} color={colors.text} />
        <Text style={[styles.menuText, { color: colors.text }]}>{current.label}</Text>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      {open && (
        <View style={[styles.menuList, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {deckStatuses.filter((option) => !exclude.includes(option.id)).map((option) => {
            const OptionIcon = statusIcons[option.id];
            const selected = option.id === status;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected }}
                onPress={() => choose(option.id)}
                style={(state) => [
                  styles.menuItem,
                  {
                    backgroundColor: selected
                      ? withAlpha(colors.tint, 0.3)
                      : (state as { hovered?: boolean }).hovered
                        ? colors.surfaceRaised
                        : 'transparent',
                  },
                ]}>
                <OptionIcon size={18} color={colors.text} />
                <Text style={[styles.menuText, { color: colors.text }]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}
