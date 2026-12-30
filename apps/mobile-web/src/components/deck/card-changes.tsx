import type { GameSummary } from '@cluestone/db';
import { type DiffCard, type SwapCard, type SwapChoice, diffRevisions, findCardMentions, pairSwaps, rolesForCard } from '@cluestone/domain';
import { useRouter } from 'expo-router';
import { ArrowLeftRight, ArrowRight, Crown, NotebookText } from 'lucide-react-native';
import { type ReactNode, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { type MenuItem, useMenu } from '@/components/context-menu';
import { CardDialog } from '@/components/deck/card-dialog';
import { CardLabels } from '@/components/deck/card-labels';
import { type Hovered, hoveredRect, useCardPreview } from '@/components/deck/card-preview';
import { toDeckCard } from '@/components/deck/deck-cards';
import type { NoteCard } from '@/components/linked-note';
import { useOpenInDeck } from '@/components/deck/use-open-in-deck';
import { useCardRoles } from '@/components/card-roles';
import { useCardRoleIndex } from '@/data/card-roles';
import { forgetSwapChoice, loadSwapChoices, saveSwapChoice } from '@/data/card-swaps';
import { useDatabase } from '@/data/database';
import { type ListEntry, annotateCard } from '@/data/deck-list';
import { formatPlayedDate, lossColor, winColor } from '@/data/games';
import { useQuery } from '@/data/use-query';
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
  revisions,
  fromNumber,
  toNumber,
  games,
  onOpenGame,
  onChanged,
}: {
  deckId: string;
  from: readonly ListEntry[];
  to?: readonly ListEntry[];
  /** What the second revision is called on an opened card ("Added in v2"). */
  toLabel: string;
  /** The deck's revisions, and which two are compared: a swap belongs to the revision that made it. */
  revisions: readonly { id: string; number: number }[];
  fromNumber?: number;
  toNumber?: number;
  /** Games whose notes may name a changed card. */
  games: readonly GameSummary[];
  /** Opens a game whose note names a card; its own page unless given. */
  onOpenGame?: (gameId: string) => void;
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
  const { define: defineRoles, defineFor, addToDeck } = useCardRoles();
  const roleLabels = useMemo(() => defineFor(deckId)(all.map(toDeckCard)), [defineFor, deckId, all]);
  const allRoleLabels = useMemo(() => defineRoles(all.map(toDeckCard)), [defineRoles, all]);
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

  // The revisions between the two, newest first: their swaps are the ones the player may have corrected.
  const between = useMemo(() => {
    if (fromNumber === undefined || toNumber === undefined) return [];
    const [low, high] = [Math.min(fromNumber, toNumber), Math.max(fromNumber, toNumber)];
    return revisions
      .filter((revision) => revision.number > low && revision.number <= high)
      .sort((a, b) => b.number - a.number)
      .map((revision) => revision.id);
  }, [revisions, fromNumber, toNumber]);
  const { data: choices, reload: reloadChoices } = useQuery(() => loadSwapChoices(db, between), `swaps-${between.join()}`);
  // Comparing back in time shows each swap the other way around, but it's saved as it was made.
  const backwards = (fromNumber ?? 0) > (toNumber ?? 0);

  // Every changed card, by Oracle card. It's taken from the second list when it's there, else from the first.
  const changed = useMemo(() => {
    const found = new Map<string, ChangedCard>();
    if (!diff) return found;
    const entryOf = (key: string) => {
      const mine = (entry: ListEntry) => entry.section === 'main' && entry.card?.oracleId === key;
      return to?.find(mine) ?? from.find(mine);
    };
    const add = (card: Omit<ChangedCard, 'entry' | 'sign' | 'color' | 'commander'>) => {
      // The commander it was, or the one it became.
      const commander = isCommander(card.gained ? (to ?? []) : from, card.key);
      found.set(card.key, { ...card, commander, sign: card.gained ? '+' : '−', color: card.gained ? winColor : lossColor, entry: entryOf(card.key) });
    };
    for (const { key, name, quantity } of diff.added) add({ key, name, kind: 'added', gained: true, copies: quantity, badge: `Added in ${toLabel}` });
    for (const { key, name, quantity } of diff.removed) add({ key, name, kind: 'removed', gained: false, copies: quantity, badge: `Removed in ${toLabel}` });
    for (const card of diff.changed)
      add({
        key: card.key,
        name: card.name,
        kind: 'changed',
        gained: card.to > card.from,
        copies: Math.abs(card.to - card.from),
        counts: `${card.from} → ${card.to}`,
        badge: `Count ${card.from} → ${card.to}`,
      });
    return found;
  }, [diff, from, to, toLabel]);

  // Cards in both revisions that became the commander or stopped being it: no card came or went, but the deck changed.
  const newRoles = useMemo(
    () =>
      (to ?? []).flatMap((entry): ChangedCard[] => {
        const key = entry.card?.oracleId;
        if (!key || entry.section !== 'main' || changed.has(key)) return [];
        const now = isCommander(to ?? [], key);
        if (now === isCommander(from, key)) return [];
        return [
          {
            key,
            name: entry.card!.name,
            kind: 'role',
            gained: now,
            copies: 0,
            counts: now ? 'now commander' : 'no longer commander',
            commander: true,
            sign: now ? '+' : '−',
            color: now ? winColor : lossColor,
            badge: now ? `Commander in ${toLabel}` : `No longer commander in ${toLabel}`,
            entry,
          },
        ];
      }),
    [from, to, toLabel, changed],
  );

  // Which card took whose place (`left` went out, `right` came in), and the changes left on their own.
  const { pairs, onlyRight, onlyLeft } = useMemo(() => {
    const cards = [...changed.values()].map((card): SwapCard & { gained: boolean } => {
      const deckCard = card.entry && toDeckCard(card.entry);
      return {
        key: card.key,
        name: card.name,
        copies: card.copies,
        gained: card.gained,
        typeLine: card.entry?.card?.typeLine,
        manaValue: card.entry?.card?.manaValue,
        colors: card.entry?.card?.colors,
        roles: deckCard && rolesForCard(deckCard, roleIndex),
        commander: deckCard?.commander,
      };
    });
    const result = pairSwaps(cards.filter((card) => card.gained === backwards), cards.filter((card) => card.gained !== backwards), choices);
    return {
      pairs: result.swaps.map((swap) => ({
        left: changed.get(backwards ? swap.in : swap.out)!,
        right: changed.get(backwards ? swap.out : swap.in)!,
        copies: swap.copies,
        chosen: swap.chosen,
      })),
      onlyRight: backwards ? result.onlyOut : result.onlyIn,
      onlyLeft: backwards ? result.onlyIn : result.onlyOut,
    };
  }, [changed, choices, backwards, roleIndex]);

  // A card named in a note opens in the deck itself, or here, as this version had it, if it has left the deck.
  const openInDeck = useOpenInDeck();
  const openNoted = (entryId: string) => {
    const oracleId = all.find((entry) => entry.id === entryId)?.card?.oracleId;
    if (oracleId) void openInDeck(deckId, oracleId, { onLeave: () => setOpenId(undefined), elsewhere: () => setOpenId(entryId) });
  };

  // The changed cards in the order they show, for stepping through them.
  const opened = all.find((entry) => entry.id === openId);
  const steps = [...new Set([...newRoles, ...pairs.flatMap((pair) => [pair.left, pair.right]), ...[...onlyRight.keys(), ...onlyLeft.keys()].map((key) => changed.get(key)!)])].filter(
    (card) => card.entry,
  );
  const index = opened ? steps.findIndex((card) => card.entry!.id === opened.id) : -1;
  const step = steps[index];

  const menu = useMenu();
  const saved = (work: Promise<void>) => void work.then(reloadChoices);
  /** Two cards as the swap was made, whichever way around they show. */
  const asMade = (left: string, right: string): SwapChoice => (backwards ? { out: right, in: left } : { out: left, in: right });
  const pickSwap = (left: ChangedCard, right: ChangedCard, was?: SwapChoice) => {
    const [out, into] = backwards ? [right, left] : [left, right];
    saved(saveSwapChoice(db, between[0]!, asMade(left.key, right.key), { out: out.copies, in: into.copies }, was));
  };
  /** Asks which card a changed one was swapped with; `pair` is what it's shown with now. */
  const askSwap = (card: ChangedCard, point: { x: number; y: number }, pair?: { left: ChangedCard; right: ChangedCard; chosen: boolean }) => {
    const current = pair && asMade(pair.left.key, pair.right.key);
    const alone: SwapChoice = { out: card.key, in: null };
    const saidAlone = !pair && !!choices?.some((choice) => choice.out === card.key && choice.in === null);
    const items: MenuItem[] = [...changed.values()]
      .filter((other) => other.gained !== card.gained)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((other) => ({
        label: other.name,
        checked: !!pair && other.key === pair.right.key,
        onPress: () => (card.gained ? pickSwap(other, card) : pickSwap(card, other, current)),
      }));
    if (current) items.push({ label: 'Not a swap', separated: true, onPress: () => saved(saveSwapChoice(db, between[0]!, { out: current.out, in: null }, { out: 1, in: 1 }, current)) });
    if (pair?.chosen || saidAlone) items.push({ label: 'Use the guess', separated: !current, onPress: () => saved(forgetSwapChoice(db, between, current ?? alone)) });
    menu.open({ title: card.gained ? `${card.name} replaced` : `${card.name} was replaced by`, point, items });
  };

  const row = (card: ChangedCard, count: number) => (
    <CardRow row={card} count={card.counts ?? copies(count)} mentions={mentions.get(card.key) ?? []} onOpenGame={onOpenGame} onOpen={setOpenId} onHover={setHovered} />
  );
  const group = (title: string, cards: Map<string, number>, canPair: boolean) =>
    cards.size > 0 && (
      <View style={styles.group}>
        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>
          {title} · {cards.size}
        </Text>
        {[...cards].map(([key, count]) => {
          const card = changed.get(key)!;
          return (
            <View key={key} style={styles.swap}>
              <View style={styles.side}>{row(card, count)}</View>
              {canPair && <SwapButton label={card.gained ? `Choose what ${card.name} replaced` : `Choose what replaced ${card.name}`} onPress={(point) => askSwap(card, point)} />}
            </View>
          );
        })}
      </View>
    );
  const bothWays = new Set([...changed.values()].map((card) => card.gained)).size === 2;
  const swapped = pairs.reduce((total, pair) => total + pair.copies, 0);
  const list: ReactNode = diff && (
    <View style={styles.section}>
      <View style={[styles.header, { borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Cards changed</Text>
      </View>
      {changed.size + newRoles.length === 0 && <Text style={{ color: colors.textMuted }}>Both revisions have the same cards.</Text>}
      {newRoles.length > 0 && (
        <View style={styles.swaps}>
          <Text style={[styles.groupTitle, { color: colors.textMuted }]}>Commander</Text>
          {newRoles.map((card) => (
            <View key={card.key}>{row(card, 0)}</View>
          ))}
        </View>
      )}
      {pairs.length > 0 && (
        <View style={styles.swaps}>
          <Text style={[styles.groupTitle, { color: colors.textMuted }]}>Swapped · {swapped}</Text>
          {pairs.map((pair) => (
            <View key={`${pair.left.key} ${pair.right.key}`} style={styles.swap}>
              <View style={styles.side}>{row(pair.left, pair.copies)}</View>
              <View style={styles.arrow}>
                <ArrowRight size={16} color={colors.textMuted} />
              </View>
              <View style={styles.side}>{row(pair.right, pair.copies)}</View>
              <SwapButton label={`Change what replaced ${pair.left.name}`} onPress={(point) => askSwap(pair.left, point, pair)} />
            </View>
          ))}
          {pairs.some((pair) => !pair.chosen) && <Text style={[styles.hint, { color: colors.textMuted }]}>Pairs are guessed from card type, mana value and roles.</Text>}
        </View>
      )}
      <View style={styles.groups}>
        {group('Added', onlyRight, bothWays)}
        {group('Removed', onlyLeft, bothWays)}
      </View>
    </View>
  );

  const overlay: ReactNode = (
    <>
      {preview}
      {menu.element}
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
                    allRoleLabels={allRoleLabels}
                    onUseRole={(roleId) => void addToDeck(deckId, roleId)}
                    customStatuses={customStatuses}
                    noteCards={noteCardsOf(from.includes(opened) ? from : (to ?? [])).filter((card) => card.key !== opened.id)}
                    onOpenCard={openNoted}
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
  return { diff, list, overlay, setOpenId, openNoted, setHovered };
}

const isCommander = (entries: readonly ListEntry[], key: string) =>
  entries.some((entry) => entry.section === 'main' && entry.commander === 1 && entry.card?.oracleId === key);

/** A card with a different number of copies in the two revisions, or a new part to play in them. */
interface ChangedCard {
  key: string;
  name: string;
  kind: 'added' | 'removed' | 'changed' | 'role';
  /** More copies in the second revision than in the first. */
  gained: boolean;
  /** How many copies came or went. */
  copies: number;
  /** It was the commander, or became it. */
  commander: boolean;
  /** What changed, for a card that is in both revisions: its two counts, or its part. */
  counts?: string;
  sign: string;
  color: string;
  badge: string;
  entry?: ListEntry;
}

/** The button at the end of a change that asks which card it was swapped with. */
function SwapButton({ label, onPress }: { label: string; onPress: (point: { x: number; y: number }) => void }) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={(event) => {
        // The web's menu opens at the button, also when it's pressed from the keyboard.
        const rect = Platform.OS === 'web' ? (event.currentTarget as unknown as Element).getBoundingClientRect() : undefined;
        onPress({ x: rect?.left ?? 0, y: rect?.bottom ?? 0 });
      }}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.swapButton, (pressed || hovered) && { backgroundColor: colors.surfaceRaised }]}>
      <ArrowLeftRight size={16} color={colors.textMuted} />
    </Pressable>
  );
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
  count,
  mentions,
  onOpenGame,
  onOpen,
  onHover,
}: {
  row: ChangedCard;
  /** Said beside the name: the copies, or the change in them. */
  count?: string;
  mentions: GameMention[];
  onOpenGame?: (gameId: string) => void;
  onOpen: (entryId: string) => void;
  onHover: (hovered: Hovered | undefined) => void;
}) {
  const colors = usePalette();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { entry } = row;
  const note = entry?.annotation?.note?.trim();
  const byRevision = new Map<number | null, number>();
  for (const mention of mentions) byRevision.set(mention.revision, (byRevision.get(mention.revision) ?? 0) + 1);
  const summary = [...byRevision].sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0)).map(([revision, count]) => `v${revision ?? '?'} ×${count}`).join(', ');
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[`${kindLabels[row.kind]} ${row.name}`, row.commander && row.kind !== 'role' && 'commander', count].filter(Boolean).join(', ')}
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
        <Text style={[styles.rowSign, { color: row.color }]}>{row.sign}</Text>
        <Text style={[styles.rowName, { color: colors.text }]}>{row.name}</Text>
        {row.commander && (
          <View style={styles.crown}>
            <Crown size={15} color={commanderColor} />
          </View>
        )}
        {!!count && <Text style={[styles.rowCount, { color: colors.textMuted }]}>{count}</Text>}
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
                onPress={() => (onOpenGame ? onOpenGame(mention.gameId) : router.push(`/games/${mention.gameId}`))}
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

const kindLabels = { added: 'Added', removed: 'Removed', changed: 'Count changed:', role: 'Commander changed:' };

const commanderColor = '#d4a72c';
const signWidth = 14;

const styles = StyleSheet.create({
  section: { gap: spacing.sm, paddingBottom: spacing.sm },
  header: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  // Side by side where there's room for both, else stacked.
  groups: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.md },
  group: { flexGrow: 1, flexShrink: 1, flexBasis: 230, minWidth: 0, gap: 2 },
  swaps: { gap: 2 },
  // The gap keeps a row's highlight clear of the arrow and the button.
  swap: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm + 2 },
  side: { flex: 1, minWidth: 0 },
  // With the gap, 20 between the arrow and the card that came in.
  arrow: { paddingTop: 6, paddingRight: 10 },
  swapButton: { width: 28, height: 28, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 13, paddingTop: 4 },
  groupTitle: { fontSize: 14, fontWeight: '600', paddingBottom: 2 },
  // Wider than its text by the padding, so the highlight has room around it while names still line up with the headings.
  row: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, paddingVertical: 4, paddingHorizontal: spacing.sm, marginHorizontal: -spacing.sm, borderRadius: 6 },
  rowSign: { width: signWidth, flexShrink: 0, fontSize: 15, fontWeight: '700' },
  rowName: { flexShrink: 1, fontSize: 15 },
  crown: { alignSelf: 'center' },
  rowCount: { fontSize: 13, paddingLeft: 4, fontVariant: ['tabular-nums'] },
  rowNote: { fontSize: 13, paddingLeft: signWidth + spacing.sm, paddingBottom: 4 },
  mentions: { paddingLeft: signWidth + spacing.sm, paddingBottom: 6, gap: 6, alignItems: 'flex-start' },
  mentionChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, paddingVertical: 4, paddingHorizontal: 10 },
  mentionText: { fontSize: 13, fontWeight: '600' },
  mentionNote: { borderLeftWidth: 2, paddingLeft: spacing.sm, gap: 2, alignSelf: 'stretch' },
});
