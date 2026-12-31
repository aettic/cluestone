import { type PrintedCard, type RoleSettings, cardRoles, roleDefinitions, rolesForCard, rolesUsedIn } from '@cluestone/domain';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useEffect, useMemo, useState } from 'react';

import { ArtImage } from '@/components/art-image';
import { useCardPreview } from '@/components/deck/card-preview';
import { CardImage, DeckCards, groupEntries, toDeckCard, tokenGroups } from '@/components/deck/deck-cards';
import { describeError } from '@/components/error-details';
import { FoldSection } from '@/components/fold-section';
import { Body, Card } from '@/components/screen';
import { SegmentedSwitch } from '@/components/segmented-switch';
import type { ListEntry } from '@/data/deck-list';
import { useCardRoleIndex } from '@/data/card-roles';
import { scryfall } from '@/data/scryfall';
import { type SharedDeck, fetchSharedDeck } from '@/sync/deck-share';
import { getSupabase } from '@/sync/supabase';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type State = { kind: 'loading' } | { kind: 'missing' } | { kind: 'error'; message: string } | { kind: 'ready'; deck: SharedDeck; cards: Map<string, PrintedCard> };

/** Looks the cards up on Scryfall (75 per request, which the client spaces out), as the deck page does for cards it hasn't cached. */
async function loadCards(ids: readonly string[]): Promise<Map<string, PrintedCard>> {
  const found = await scryfall.collection([...new Set(ids)].map((id) => ({ id })));
  return new Map(found.cards.map((card) => [card.id, card]));
}

/**
 * A shared deck, read-only: the commanders, then the cards grouped by type as in the deck page, with the
 * maybeboard left out (the owner shared the deck, not their ideas). Nothing here can be changed or saved.
 */
export function SharedDeckView({ token }: { token: string }) {
  const colors = usePalette();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const { setHovered, preview } = useCardPreview();

  useEffect(() => {
    let active = true;
    (async () => {
      const deck = await fetchSharedDeck(getSupabase(), token);
      if (!active) return;
      if (!deck) return setState({ kind: 'missing' });
      const cards = await loadCards(deck.entries.map((entry) => entry.printingId)).catch(() => new Map<string, PrintedCard>());
      if (active) setState({ kind: 'ready', deck, cards });
    })().catch((reason: unknown) => active && setState({ kind: 'error', message: describeError(reason) }));
    return () => {
      active = false;
    };
  }, [token]);

  const entries = useMemo<ListEntry[]>(() => {
    if (state.kind !== 'ready') return [];
    return state.deck.entries
      .filter((entry) => entry.section !== 'maybeboard')
      .map((entry, index) => ({
        id: `${index}`,
        revision_id: '',
        printing_id: entry.printingId,
        quantity: entry.quantity,
        finish: entry.finish,
        section: entry.section,
        commander: entry.commander ? 1 : 0,
        card: state.cards.get(entry.printingId),
      })) as ListEntry[];
  }, [state]);

  const deck = state.kind === 'ready' ? state.deck : undefined;
  const ownerRoles = useMemo(() => ownerRoleSettings(deck?.roleSettings ?? {}), [deck]);
  const roleIndex = useCardRoleIndex(ownerRoles.settings);
  const roleCards = useMemo(() => {
    const byOracle = new Map((deck?.annotations ?? []).map((note) => [note.oracleId, note]));
    return entries
      .filter((entry) => entry.section === 'main')
      .map((entry) => ({ entry, deckCard: toDeckCard({ ...entry, annotation: entry.card && byOracle.get(entry.card.oracleId) ? { statuses: [], ...byOracle.get(entry.card.oracleId)! } : undefined } as ListEntry) }));
  }, [deck, entries]);
  const roleRows = useMemo(() => {
    const cards = roleCards.map((card) => card.deckCard);
    const labels = roleDefinitions(cards, ownerRoles.settings);
    const shown = new Set([...ownerRoles.universal, ...ownerRoles.deckRoles, ...rolesUsedIn(cards)]);
    return [...labels]
      .filter(([id]) => shown.has(id))
      .map(([id, label]) => ({ id, label, names: roleCards.filter((card) => rolesForCard(card.deckCard, roleIndex).has(id)).map((card) => `${card.entry.quantity > 1 ? `${card.entry.quantity} ` : ''}${card.entry.card?.name ?? 'Unknown card'}`).sort((a, b) => a.localeCompare(b)) }))
      .filter((row) => row.names.length > 0)
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [roleCards, ownerRoles, roleIndex]);

  if (state.kind === 'loading') return <ActivityIndicator />;
  if (state.kind === 'missing') return <Body muted>This link isn’t valid any more. Ask whoever sent it for a new one.</Body>;
  if (state.kind === 'error') return <Body muted>{state.message}</Body>;
  if (!deck) return null;
  const commanders = entries.filter((entry) => entry.commander === 1 && entry.section === 'main');
  const groups = [...groupEntries(entries), ...tokenGroups(entries)];
  const count = entries.filter((entry) => entry.section === 'main').reduce((total, entry) => total + entry.quantity, 0);
  const noop = () => undefined;
  return (
    <View style={styles.page}>
      <Card>
        {deck.artwork && <ArtImage source={{ uri: deck.artwork }} style={styles.art} contentFit="cover" contentPosition="top" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />}
        <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>
          {deck.name}
        </Text>
        <Text style={{ color: colors.textMuted }}>
          By {deck.owner} · {count} cards{deck.bracket ? ` · Bracket ${deck.bracket}` : ''}
        </Text>
        {!!deck.overview && <Text style={{ color: colors.text }}>{deck.overview}</Text>}
        <Text style={[styles.note, { color: colors.textMuted }]}>A read-only copy shared from Cluestone. It shows the deck as it is now.</Text>
      </Card>
      {commanders.length > 0 && (
        <View style={styles.commanders}>
          {commanders.map((entry) => (
            <CardImage key={entry.id} entry={entry} width={220} />
          ))}
        </View>
      )}
      {!!deck.primer && (
        <FoldSection title="Primer">
          <Text selectable style={{ color: colors.text, lineHeight: 22 }}>
            {deck.primer}
          </Text>
        </FoldSection>
      )}
      {roleRows.length > 0 && (
        <FoldSection title="Roles" startOpen={false}>
          <View style={styles.roles}>
            {roleRows.map((row) => (
              <View key={row.id} style={styles.role}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>
                  {row.label} · {row.names.length}
                </Text>
                <Text style={{ color: colors.textMuted }}>{row.names.join(', ')}</Text>
              </View>
            ))}
          </View>
        </FoldSection>
      )}
      <SegmentedSwitch
        value={view}
        onChange={setView}
        options={[
          { key: 'grid', label: 'Grid' },
          { key: 'list', label: 'List' },
        ]}
      />
      <DeckCards
        view={view}
        groups={groups}
        onOpen={noop}
        onHover={setHovered}
        selected={new Set()}
        selecting={false}
        onSelect={noop}
        onDragBegin={noop}
        onDragChange={noop}
      />
      {preview}
    </View>
  );
}

/** The owner's role settings from the server's setting rows, in the shapes the deck page uses. */
function ownerRoleSettings(raw: Record<string, unknown>) {
  const changes: Record<string, { label?: string; deleted?: boolean }> = {};
  const strings = (value: unknown) => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
  let deckRoles: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('builtin-role:') && value && typeof value === 'object') changes[key.slice('builtin-role:'.length)] = value as { label?: string; deleted?: boolean };
    else if (key.startsWith('deck-roles:')) deckRoles = strings(value);
  }
  const tags = (Array.isArray(raw['otag-roles']) ? raw['otag-roles'] : []) as { id: string; label: string; slug: string }[];
  const settings: Required<RoleSettings> = { changes, tags, custom: [] };
  // Until the owner changes it, the six default roles are the ones shown in every deck.
  const universal = 'universal-roles' in raw ? strings(raw['universal-roles']) : cardRoles.map((role) => role.id as string);
  return { settings, universal, deckRoles };
}

const styles = StyleSheet.create({
  roles: { gap: spacing.sm },
  role: { gap: 2 },
  page: { gap: spacing.lg },
  art: { width: '100%', height: 160, borderRadius: radius.md },
  name: { fontSize: 26, fontWeight: '700' },
  note: { fontSize: 13 },
  commanders: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
