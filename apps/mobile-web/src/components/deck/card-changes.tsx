import type { GameSummary } from '@cluestone/db';
import { type DiffCard, diffRevisions, findCardMentions, roleDefinitions } from '@cluestone/domain';
import { useRouter } from 'expo-router';
import { NotebookText } from 'lucide-react-native';
import { type ReactNode, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { CardDialog } from '@/components/deck/card-dialog';
import { CardLabels } from '@/components/deck/card-labels';
import { type Hovered, hoveredRect, useCardPreview } from '@/components/deck/card-preview';
import { toDeckCard } from '@/components/deck/deck-cards';
import type { NoteCard } from '@/components/linked-note';
import { useCardRoleIndex } from '@/data/card-roles';
import { useDatabase } from '@/data/database';
import { type ListEntry, annotateCard } from '@/data/deck-list';
import { formatPlayedDate, lossColor, winColor } from '@/data/games';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Cards that make a revision's list, for comparing: the deck's own cards and its commanders, not the maybeboard. */
function listed(entries: readonly { section: string; quantity: number; card?: { oracleId: string; name: string } }[]): DiffCard[] {
  return entries.flatMap((entry) =>
    entry.section === 'main' && entry.card ? [{ key: entry.card.oracleId, name: entry.card.name, quantity: entry.quantity }] : [],
  );
}

/** A list's cards as a note links them, by entry id. */
export function noteCardsOf(entries: readonly ListEntry[]): NoteCard[] {
  return entries.flatMap((entry) => (entry.card ? [{ key: entry.id, name: entry.card.name, image: entry.card.images[0]?.normal }] : []));
}

/**
 * The cards that changed between two revisions of a deck, and the read-only card view they open.
 * `list` goes in the page. `overlay` (the open card and the hover preview) goes at the root of the
 * page, because on iPhone Duo the card view covers it. Without `to` there is nothing to compare,
 * and it only opens the cards of `from`.
 */
export function useCardChanges({
  deckId,
  from,
  to,
  toLabel,
  games,
  onChanged,
}: {
  deckId: string;
  from: readonly ListEntry[];
  to?: readonly ListEntry[];
  /** What the second revision is called on an opened card ("Added in v2"). */
  toLabel: string;
  /** Games whose notes may name a changed card. */
  games: readonly GameSummary[];
  /** After a card's statuses, roles or note change. */
  onChanged: () => void;
}) {
  const db = useDatabase();
  const colors = usePalette();
  const roleIndex = useCardRoleIndex();
  const [openId, setOpenId] = useState<string>();
  const { setHovered, preview } = useCardPreview();
  const diff = useMemo(() => (to ? diffRevisions(listed(from), listed(to)) : undefined), [from, to]);
  const all = useMemo(() => [...from, ...(to ?? [])], [from, to]);
  const roleLabels = useMemo(() => roleDefinitions(all.map(toDeckCard)), [all]);
  const customStatuses = useMemo(() => [...new Set(all.flatMap((entry) => entry.annotation?.statuses ?? []))], [all]);

  // Game notes (each seat's journal, for this deck) that name a card that changed, with the revision played.
  const mentions = useMemo(() => {
    const found = new Map<string, GameMention[]>();
    if (!diff) return found;
    const cards = [...diff.added, ...diff.removed, ...diff.changed].map((card) => ({ key: card.key, name: card.name }));
    for (const game of games)
      for (const seat of game.seats) {
        if (seat.deck_id !== deckId || !seat.journal?.trim()) continue;
        const named = new Set(findCardMentions(seat.journal, cards).flatMap((part) => (part.key ? [part.key] : [])));
        for (const key of named) found.set(key, [...(found.get(key) ?? []), { gameId: game.id, date: game.played_on, revision: seat.revision_number, text: seat.journal.trim() }]);
      }
    return found;
  }, [diff, games, deckId]);

  // The cards on the change list in the order they show, for stepping through them. A card is taken
  // from the second list when it's there, else from the first.
  const changeList = useMemo(() => {
    if (!diff) return [];
    const entryOf = (key: string) => {
      const mine = (entry: ListEntry) => entry.section === 'main' && entry.card?.oracleId === key;
      return to?.find(mine) ?? from.find(mine);
    };
    return [
      ...diff.added.map((card) => ({ ...card, kind: 'added' as const, sign: '+', count: copies(card.quantity), color: winColor, badge: `Added in ${toLabel}` })),
      ...diff.removed.map((card) => ({ ...card, kind: 'removed' as const, sign: '−', count: copies(card.quantity), color: lossColor, badge: `Removed in ${toLabel}` })),
      ...diff.changed.map((card) => ({
        ...card,
        kind: 'changed' as const,
        sign: card.to > card.from ? '+' : '−',
        count: `${card.from} → ${card.to}`,
        color: card.to > card.from ? winColor : lossColor,
        badge: `Count ${card.from} → ${card.to}`,
      })),
    ].map((card) => ({ ...card, entry: entryOf(card.key) }));
  }, [diff, from, to, toLabel]);

  const opened = all.find((entry) => entry.id === openId);
  const steps = changeList.filter((card) => card.entry);
  const index = opened ? steps.findIndex((card) => card.entry!.id === opened.id) : -1;
  const step = steps[index];

  const group = (title: string, kind: 'added' | 'removed' | 'changed') => {
    const cards = changeList.filter((card) => card.kind === kind);
    if (cards.length === 0) return null;
    return (
      <View style={styles.group}>
        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>
          {title} · {cards.length}
        </Text>
        {cards.map((card) => (
          <CardRow key={card.key} row={card} color={card.color} entry={card.entry} mentions={mentions.get(card.key) ?? []} onOpen={setOpenId} onHover={setHovered} />
        ))}
      </View>
    );
  };
  const list: ReactNode = diff && (
    <View style={styles.section}>
      <View style={[styles.header, { borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Cards changed</Text>
      </View>
      {changeList.length === 0 ? (
        <Text style={{ color: colors.textMuted }}>Both revisions have the same cards.</Text>
      ) : (
        <View style={styles.groups}>
          {group('Added', 'added')}
          {group('Removed', 'removed')}
          {group('Count changed', 'changed')}
        </View>
      )}
    </View>
  );

  const overlay: ReactNode = (
    <>
      {preview}
      {opened && (
        <CardDialog
          key={opened.id}
          entry={opened}
          badge={step && { label: step.badge, color: step.color }}
          onStep={steps.length > 1 && step ? (delta) => setOpenId(steps[(index + delta + steps.length) % steps.length]!.entry!.id) : undefined}
          readOnly
          // A past list can't change here.
          onEdit={async () => {}}
          labels={
            opened.card
              ? (show) => (
                  <CardLabels
                    show={show}
                    name={opened.card!.name}
                    annotation={opened.annotation ?? { statuses: [], addedRoles: [], removedRoles: [] }}
                    roleIndex={roleIndex}
                    roleLabels={roleLabels}
                    customStatuses={customStatuses}
                    noteCards={noteCardsOf(from.includes(opened) ? from : (to ?? [])).filter((card) => card.key !== opened.id)}
                    onOpenCard={setOpenId}
                    onChange={async (changes) => {
                      await annotateCard(db, deckId, opened.card!.oracleId, changes);
                      onChanged();
                    }}
                  />
                )
              : undefined
          }
          onClose={() => setOpenId(undefined)}
        />
      )}
    </>
  );
  return { diff, list, overlay, setOpenId, setHovered };
}

/** A game note that names a card, and the revision that game was played with. */
interface GameMention {
  gameId: string;
  date: string;
  revision: number | null;
  text: string;
}

/**
 * A changed card: its row (tap to open the card, Alt-hover for a preview), the card's own note under
 * it, and, when game notes name it, a chip that unfolds those notes by game and revision.
 */
function CardRow({
  row,
  color,
  entry,
  mentions,
  onOpen,
  onHover,
}: {
  row: { key: string; name: string; kind: 'added' | 'removed' | 'changed'; sign: string; count?: string };
  color: string;
  entry?: ListEntry;
  mentions: GameMention[];
  onOpen: (entryId: string) => void;
  onHover: (hovered: Hovered | undefined) => void;
}) {
  const colors = usePalette();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const note = entry?.annotation?.note?.trim();
  const byRevision = new Map<number | null, number>();
  for (const mention of mentions) byRevision.set(mention.revision, (byRevision.get(mention.revision) ?? 0) + 1);
  const summary = [...byRevision].sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0)).map(([revision, count]) => `v${revision ?? '?'} ×${count}`).join(', ');
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[`${row.kind === 'added' ? 'Added' : row.kind === 'removed' ? 'Removed' : 'Count changed:'} ${row.name}`, row.count].filter(Boolean).join(', ')}
        onPress={() => entry && onOpen(entry.id)}
        {...(Platform.OS === 'web'
          ? {
              onHoverIn: (event: unknown) => {
                const rect = hoveredRect(event);
                if (rect) onHover({ image: entry?.card?.images[0]?.normal, rect, kind: 'row' });
              },
              onHoverOut: () => onHover(undefined),
            }
          : {})}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.row, (pressed || hovered) && { backgroundColor: colors.surfaceRaised }]}>
        <Text style={[styles.rowSign, { color }]}>{row.sign}</Text>
        <Text style={[styles.rowName, { color: colors.text }]}>{row.name}</Text>
        {!!row.count && <Text style={[styles.rowCount, { color: colors.textMuted }]}>{row.count}</Text>}
      </Pressable>
      {!!note && (
        <Text numberOfLines={2} style={[styles.rowNote, { color: colors.textMuted }]}>
          {note}
        </Text>
      )}
      {mentions.length > 0 && (
        <View style={styles.mentions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`In ${mentions.length} game ${mentions.length === 1 ? 'note' : 'notes'}`}
            onPress={() => setOpen(!open)}
            style={[styles.mentionChip, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
            <NotebookText size={14} color={colors.textMuted} />
            <Text style={[styles.mentionText, { color: colors.text }]}>
              In {mentions.length} game {mentions.length === 1 ? 'note' : 'notes'} · {summary}
            </Text>
          </Pressable>
          {open &&
            mentions.map((mention) => (
              <Pressable
                key={`${mention.gameId}`}
                accessibilityRole="button"
                onPress={() => router.push(`/games/${mention.gameId}`)}
                style={[styles.mentionNote, { borderColor: colors.border }]}>
                <Text style={[styles.mentionText, { color: colors.textMuted }]}>
                  {formatPlayedDate(mention.date)} · v{mention.revision ?? '?'}
                </Text>
                <Text numberOfLines={4} style={{ color: colors.text, fontSize: 14 }}>
                  {mention.text}
                </Text>
              </Pressable>
            ))}
        </View>
      )}
    </View>
  );
}

/** How many copies, said only when it isn't the usual one. */
const copies = (quantity: number) => (quantity > 1 ? `x${quantity}` : undefined);

const signWidth = 14;

const styles = StyleSheet.create({
  section: { gap: spacing.sm, paddingBottom: spacing.sm },
  header: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  // Side by side where there's room for both, else stacked.
  groups: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.md },
  group: { flexGrow: 1, flexShrink: 1, flexBasis: 230, minWidth: 0, gap: 2 },
  groupTitle: { fontSize: 14, fontWeight: '600', paddingBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, paddingVertical: 4 },
  rowSign: { width: signWidth, fontSize: 15, fontWeight: '700' },
  rowName: { flexShrink: 1, fontSize: 15 },
  rowCount: { fontSize: 13, paddingLeft: 4, fontVariant: ['tabular-nums'] },
  rowNote: { fontSize: 13, paddingLeft: signWidth + spacing.sm, paddingBottom: 4 },
  mentions: { paddingLeft: signWidth + spacing.sm, paddingBottom: 6, gap: 6, alignItems: 'flex-start' },
  mentionChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, paddingVertical: 4, paddingHorizontal: 10 },
  mentionText: { fontSize: 13, fontWeight: '600' },
  mentionNote: { borderLeftWidth: 2, paddingLeft: spacing.sm, gap: 2, alignSelf: 'stretch' },
});
