import { type DeckStatus, type DeckSummary, createDeck, deckNameLimit, deckStatuses, getCards, listDecks, updateDeck } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Archive, ChevronDown, ChevronRight, CircleCheck, Layers, Plus, Trophy, Wrench, X } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { ManaPips, readColorIdentity } from '@/components/color-identity';
import { readTagList } from '@/components/deck/deck-dialogs';
import { Dialog, DialogActions, DialogButton } from '@/components/dialog';
import { Friends } from '@/components/players/friends';
import { Body, Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useSelfProfileId } from '@/data/profile';
import { useQuery } from '@/data/use-query';
import { mixColors, radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * The deck library: a collapsible Statistics section, then your decks as a
 * masonry of tiles with their artwork, commander, overview, tags and record,
 * and a New deck tile at the end. Tapping a tag shows only decks with it.
 * Archived decks fold away below. The Friends view holds the other players
 * at your table and their decks.
 */
export default function DecksScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const profileId = useSelfProfileId();
  const { width: screenWidth } = useWindowDimensions();
  const { data, error } = useQuery(async () => {
    if (!profileId) return undefined;
    const decks = await listDecks(db, profileId);
    const cards = await getCards(
      db,
      decks.flatMap((deck) => (deck.cover_printing_id ? [deck.cover_printing_id] : [])),
    );
    const art = new Map(decks.map((deck) => [deck.id, cards.get(deck.cover_printing_id ?? '')?.artCrop]));
    return { decks, art };
  }, profileId ?? '');
  const decks = data?.decks;
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [showStats, setShowStats] = useState(screenWidth >= 768);
  const [tag, setTag] = useState<string>();
  const [view, setView] = useState<'mine' | 'friends'>('mine');
  const [width, setWidth] = useState(0);
  const colors = usePalette();
  const open = (id: string) => router.push(`/decks/${id}`);

  const matching = (decks ?? []).filter((deck) => !tag || readTagList(deck.tags).includes(tag));
  const active = matching.filter((deck) => deck.status !== 'archived');
  const archived = matching.filter((deck) => deck.status === 'archived');
  const columns = Math.max(1, Math.floor((width + tileGap) / (minTileWidth + tileGap)));
  const tile = (deck: DeckSummary) => (
    <DeckTile
      key={deck.id}
      deck={deck}
      art={data?.art.get(deck.id)}
      selectedTag={tag}
      onTag={(chosen) => setTag(chosen === tag ? undefined : chosen)}
      onPress={() => open(deck.id)}
    />
  );

  return (
    <Screen title="Decks" showTitle={false} maxWidth={1500}>
      <View accessibilityRole="tablist" style={styles.views}>
        {(
          [
            ['mine', 'Your decks'],
            ['friends', 'Friends'],
          ] as const
        ).map(([id, label]) => {
          const selected = view === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setView(id)}
              style={[
                styles.view,
                { borderColor: selected ? colors.tint : colors.border, backgroundColor: selected ? colors.tint : 'transparent' },
              ]}>
              <Text style={[styles.viewText, { color: selected ? '#fff' : colors.text }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {view === 'friends' && <Friends />}
      {view === 'mine' && (
        <View style={styles.gallery} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          <Disclosure label="Statistics" open={showStats} onToggle={() => setShowStats(!showStats)}>
            <Body muted>Statistics across your decks will show here.</Body>
          </Disclosure>
          {error && <Body muted>Couldn’t load your decks: {error}</Body>}
          {decks?.length === 0 && <Body muted>No decks yet. Make your first one to start tracking it.</Body>}
          {tag && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setTag(undefined)}
              style={({ pressed }) => [styles.clearTag, { backgroundColor: colors.surfaceRaised }, pressed && styles.pressed]}>
              <X size={14} color={colors.text} />
              <Text style={[styles.clearTagText, { color: colors.text }]}>Clear tag · {tag}</Text>
            </Pressable>
          )}
          {width > 0 && (
            <Masonry columns={columns}>{[...active.map(tile), <NewDeckTile key="new" onPress={() => setCreating(true)} />]}</Masonry>
          )}
          {width > 0 && archived.length > 0 && (
            <Disclosure label={`Archived (${archived.length})`} open={showArchived} onToggle={() => setShowArchived(!showArchived)}>
              <Masonry columns={columns}>{archived.map(tile)}</Masonry>
            </Disclosure>
          )}
        </View>
      )}
      {creating && profileId && (
        <NewDeckDialog
          onClose={() => setCreating(false)}
          onCreate={async (name, status, overview) => {
            const deck = await createDeck(db, profileId, name, { newId: randomUUID }, { status });
            if (overview.trim()) await updateDeck(db, deck.id, { overview: overview.trim() });
            setCreating(false);
            open(deck.id);
          }}
        />
      )}
    </Screen>
  );
}

const minTileWidth = 300;
const tileGap = 16;
/** The space inside a deck tile, at its sides and between its parts. */
const tilePadding = 14;
const statusIcons = { ready: CircleCheck, wip: Wrench, archived: Archive } as const;
const statusLabels = { ready: 'Ready', wip: 'Work in progress', archived: 'Archived' } as const;
const winColor = '#5cc96b';
const lossColor = '#e5534b';

/**
 * Tiles in columns, each column stacking its own tiles so taller tiles don't
 * leave gaps. Tiles go round the columns in order, so they read left to right.
 */
function Masonry({ columns, children }: { columns: number; children: ReactNode[] }) {
  const stacks = Array.from({ length: columns }, (_, column) => children.filter((_, index) => index % columns === column));
  return (
    <View style={styles.masonry}>
      {stacks.map((stack, column) => (
        <View key={column} style={styles.stack}>
          {stack}
        </View>
      ))}
    </View>
  );
}

function Disclosure({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const colors = usePalette();
  return (
    <View style={styles.disclosure}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.disclosureHeader}>
        {open ? <ChevronDown size={20} color={colors.text} /> : <ChevronRight size={20} color={colors.text} />}
        <Text style={[styles.disclosureTitle, { color: colors.text }]}>{label}</Text>
      </Pressable>
      {open && children}
    </View>
  );
}

/**
 * The New deck tile: a dashed outline that, on hover, brightens and turns
 * solid. A border can't animate from dashed to solid, so a solid outline on
 * top fades in over the dashed one.
 */
function NewDeckTile({ onPress }: { onPress: () => void }) {
  const colors = usePalette();
  const [hovered, setHovered] = useState(false);
  const ink = hovered ? colors.text : colors.textMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="New deck"
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.newTile,
        styles.fade,
        { borderColor: colors.border, backgroundColor: hovered ? mixColors(colors.background, colors.surface, 0.5) : 'transparent' },
        pressed && styles.pressed,
      ]}>
      <View pointerEvents="none" style={[styles.newTileSolid, styles.fade, { borderColor: colors.textMuted, opacity: hovered ? 1 : 0 }]} />
      <Plus size={40} color={ink} />
      <Text style={[styles.newTileText, styles.fade, { color: ink }]}>New deck</Text>
    </Pressable>
  );
}

function DeckTile({
  deck,
  art,
  selectedTag,
  onTag,
  onPress,
}: {
  deck: DeckSummary;
  art?: string;
  selectedTag?: string;
  onTag: (tag: string) => void;
  onPress: () => void;
}) {
  const colors = usePalette();
  const StatusIcon = statusIcons[deck.status as keyof typeof statusIcons] ?? Wrench;
  const [hovered, setHovered] = useState(false);
  const tags = readTagList(deck.tags);
  // The whole tile opens the deck, but its tags are buttons of their own, and a
  // button can't hold buttons. So the tile's button lies behind its content,
  // which lets taps through everywhere except on the tags.
  return (
    <View
      style={[
        styles.tile,
        { backgroundColor: colors.surface, borderColor: hovered ? colors.tint : colors.border },
        hovered && { boxShadow: `0 0 0 1px ${colors.tint}` },
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${deck.name}`}
        onPress={onPress}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={({ pressed }) => [StyleSheet.absoluteFill, pressed && { backgroundColor: 'rgba(255,255,255,0.04)' }]}
      />
      <View pointerEvents="none">
        {art ? (
          <Image source={{ uri: art }} style={styles.art} contentFit="cover" cachePolicy="disk" accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.art, styles.artPlaceholder, { backgroundColor: colors.surfaceRaised }]}>
            <Layers size={32} color={colors.textMuted} />
          </View>
        )}
      </View>
      <View style={styles.details} pointerEvents="box-none">
        <View pointerEvents="none" style={styles.detailsTop}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: colors.text }]}>{deck.name}</Text>
            <ManaPips identity={readColorIdentity(deck.color_identity)} size={20} />
          </View>
          <View style={styles.commanderRow} accessible accessibilityLabel={statusLabels[deck.status as keyof typeof statusLabels]}>
            <StatusIcon size={16} color={colors.textMuted} />
            <Text numberOfLines={1} style={[styles.commander, { color: colors.textMuted }]}>
              {deck.commander_names ?? 'No commander yet'}
            </Text>
          </View>
          {!!deck.overview && <Text style={[styles.overview, { color: colors.text }]}>{deck.overview}</Text>}
        </View>
        {tags.length > 0 && (
          <View style={styles.tags} pointerEvents="box-none">
            {tags.map((tag) => {
              const selected = tag === selectedTag;
              return (
                <Pressable
                  key={tag}
                  accessibilityRole="button"
                  accessibilityLabel={`Show decks tagged ${tag}`}
                  accessibilityState={{ selected }}
                  onPress={() => onTag(tag)}
                  style={({ pressed }) => [
                    styles.tag,
                    { backgroundColor: selected ? colors.tint : colors.surfaceRaised },
                    pressed && styles.pressed,
                  ]}>
                  <Text style={[styles.tagText, { color: selected ? '#fff' : colors.text }]}>{tag}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
      <View pointerEvents="none" style={[styles.record, { borderTopColor: colors.border }]}>
        <View style={styles.tally} accessible accessibilityLabel={`${deck.wins} wins, ${deck.losses} losses`}>
          <Trophy size={16} color={winColor} />
          <Text style={[styles.tallyText, { color: winColor }]}>{deck.wins}</Text>
          <X size={16} color={lossColor} style={styles.lossIcon} />
          <Text style={[styles.tallyText, { color: lossColor }]}>{deck.losses}</Text>
        </View>
        <Text style={[styles.games, { color: colors.textMuted }]}>
          {deck.games} {deck.games === 1 ? 'game' : 'games'}
        </Text>
      </View>
    </View>
  );
}

function NewDeckDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (name: string, status: DeckStatus, overview: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [overview, setOverview] = useState('');
  const [status, setStatus] = useState<DeckStatus>('wip');
  const [error, setError] = useState<string>();
  const create = () =>
    onCreate(name, status, overview).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
  return (
    <Dialog title="New deck" onClose={onClose}>
      <TextField
        label="Name"
        value={name}
        onChangeText={(text) => {
          setName(text);
          setError(undefined);
        }}
        maxLength={deckNameLimit}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={create}
        placeholder="Moth-Eaten"
        error={error}
      />
      <TextField
        label="Overview (optional)"
        value={overview}
        onChangeText={setOverview}
        multiline
        placeholder="What the deck does and how it wins."
        style={styles.overviewField}
      />
      <DialogActions>
        {deckStatuses
          .filter((option) => option.id !== 'archived')
          .map((option) => (
            <DialogButton key={option.id} label={option.label} selected={status === option.id} onPress={() => setStatus(option.id)} />
          ))}
      </DialogActions>
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label="Create" kind="primary" disabled={!name.trim()} onPress={create} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  views: { flexDirection: 'row', gap: spacing.xs },
  view: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.lg, borderWidth: 1 },
  viewText: { fontSize: 15, fontWeight: '600' },
  gallery: { gap: spacing.md },
  disclosure: { gap: spacing.md },
  disclosureHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' },
  disclosureTitle: { fontSize: 22, fontWeight: '700' },
  clearTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  clearTagText: { fontSize: 14, fontWeight: '600' },
  masonry: { flexDirection: 'row', alignItems: 'flex-start', gap: tileGap },
  stack: { flex: 1, minWidth: 0, gap: tileGap },
  tile: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    // The hover outline (border plus a 1px ring, 2px in all) fades in and out.
    ...Platform.select({
      web: { transitionProperty: 'border-color, box-shadow', transitionDuration: '180ms', transitionTimingFunction: 'ease' } as object,
      default: {},
    }),
  },
  // The plugin's cover shape: shorter than Scryfall's art crop, which trims the legend crown off borderless art.
  art: { width: '100%', aspectRatio: 32 / 19 },
  artPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  // One spacing, the tile's side padding, sets every gap: above the name, below the commander, overview and tags, and around the record row.
  details: { padding: tilePadding, gap: tilePadding },
  detailsTop: { gap: tilePadding },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1, fontSize: 22, fontWeight: '700' },
  commanderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 - tilePadding },
  commander: { flex: 1, fontSize: 14 },
  overview: { fontSize: 15, lineHeight: 21 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999 },
  tagText: { fontSize: 14, fontWeight: '500' },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: tilePadding,
    paddingHorizontal: tilePadding,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tallyText: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  lossIcon: { marginLeft: 8 },
  games: { fontSize: 14 },
  newTile: {
    aspectRatio: 1,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  newTileText: { fontSize: 18, fontWeight: '700' },
  // Sits exactly over the dashed border.
  newTileSolid: { position: 'absolute', top: -2, left: -2, right: -2, bottom: -2, borderRadius: radius.lg, borderWidth: 2 },
  fade: Platform.select({
    web: {
      transitionProperty: 'opacity, background-color, color',
      transitionDuration: '200ms',
      transitionTimingFunction: 'ease',
    } as object,
    default: {},
  }),
  overviewField: { minHeight: 80, textAlignVertical: 'top' },
  pressed: { opacity: 0.7 },
});
