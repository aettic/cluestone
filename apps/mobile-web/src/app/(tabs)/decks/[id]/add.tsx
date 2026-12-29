import { type PrintedCard, canBeCommander } from '@cluestone/domain';
import type { CardPage } from '@cluestone/scryfall';
import { ArtImage } from '@/components/art-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { Check, ChevronLeft, Crown, Plus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { Body } from '@/components/screen';
import { SearchField } from '@/components/search-field';
import { useToolbarBack } from '@/components/toolbar-actions';
import { useToolbarInset } from '@/components/toolbar-inset';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { UniversesBeyondToggle, useHideUniversesBeyond } from '@/components/universes-beyond';
import { addCard, setCompanion } from '@/data/deck-list';
import { scryfall } from '@/data/scryfall';
import { maxContentWidth, radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

/**
 * Card search for adding to a deck. Uses Scryfall's search, so plain names
 * work ("sol ring") as do Scryfall's search terms ("t:legendary c:bg").
 * Each result can be added to the deck or the maybeboard (the switch at the top
 * picks which; it starts on the maybeboard when opened from there), or as a commander.
 * The Tokens tab searches tokens and emblems for the deck's token list.
 */
export default function AddCardsScreen() {
  // `to=maybeboard`: opened from the Maybeboard section, so adding starts out going there.
  // `kind=tokens`: opened from the Tokens section, so the Tokens tab starts open.
  // `as=commander` or `as=companion`: opened from Deck settings to choose that card; any card can be picked,
  // and one that doesn't qualify gets a note on the deck page instead of being refused.
  const { id, to, kind: startKind, as: role, previous } = useLocalSearchParams<{ id: string; to?: string; kind?: string; as?: string; previous?: string }>();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  useToolbarBack(isNativeChrome ? { label: 'Back to the deck', onPress: () => router.back() } : undefined);
  const inset = useToolbarInset();
  const [text, setText] = useState('');
  const [results, setResults] = useState<{ cards: PrintedCard[]; page?: CardPage; total?: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  /** How many of each card were added while on this screen, by printing id. */
  const [added, setAdded] = useState<Record<string, { deck: number; maybe: number; commander: boolean }>>({});
  const search = useRef(0);
  const [kind, setKind] = useState<'cards' | 'tokens'>(startKind === 'tokens' ? 'tokens' : 'cards');
  const [toMaybeboard, setToMaybeboard] = useState(to === 'maybeboard');
  const [hideUniversesBeyond, setHideUniversesBeyond] = useHideUniversesBeyond();

  const run = async (hide = hideUniversesBeyond) => {
    const query = text.trim();
    if (!query) return;
    const request = ++search.current;
    setBusy(true);
    setError(undefined);
    try {
      const page =
        kind === 'tokens'
          ? await scryfall.searchTokens(query, { hideUniversesBeyond: hide })
          : await scryfall.search(query, { hideUniversesBeyond: hide });
      if (request === search.current) setResults({ cards: page.cards, page, total: page.total });
    } catch (reason) {
      if (request === search.current) setError(describeError(reason));
    } finally {
      if (request === search.current) setBusy(false);
    }
  };

  const more = async () => {
    const next = results?.page?.next;
    if (!next || busy) return;
    setBusy(true);
    try {
      const page = await next();
      setResults((current) => ({ cards: [...(current?.cards ?? []), ...page.cards], page, total: current?.total }));
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  const add = async (card: PrintedCard, kind: 'deck' | 'maybe' | 'commander' | 'token') => {
    try {
      if (role === 'companion') await setCompanion(db, id, card, previous);
      else {
        await addCard(db, id, card, {
          section: kind === 'maybe' ? 'maybeboard' : kind === 'token' ? 'tokens' : 'main',
          commander: kind === 'commander',
        });
      }
      setAdded((current) => {
        const count = current[card.id] ?? { deck: 0, maybe: 0, commander: false };
        return {
          ...current,
          [card.id]: {
            deck: count.deck + (kind === 'deck' || kind === 'token' ? 1 : 0),
            maybe: count.maybe + (kind === 'maybe' ? 1 : 0),
            commander: count.commander || kind === 'commander',
          },
        };
      });
    } catch (reason) {
      setError(describeError(reason));
    }
  };

  return (
    <PageSafeArea edges={pageEdges(true)} style={[styles.fill, { backgroundColor: colors.background }]}>
      <View style={[styles.top, { paddingTop: inset + spacing.md }]}>
        <View style={styles.content}>
          <View style={styles.header}>
            {isNativeChrome ? null : (
              <Pressable accessibilityRole="button" accessibilityLabel="Back to the deck" onPress={() => router.back()} hitSlop={8}>
                <ChevronLeft size={26} color={colors.text} />
              </Pressable>
            )}
            <Text style={[styles.title, { color: colors.text }]}>
              {role === 'commander' ? 'Add a commander' : role === 'companion' ? 'Add a companion' : 'Add cards'}
            </Text>
          </View>
          <View style={styles.options}>
            <View accessibilityRole="tablist" style={[styles.kinds, role ? { display: 'none' } : undefined]}>
              {(['cards', 'tokens'] as const).map((option) => {
                const selected = kind === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setKind(option);
                      setResults(undefined);
                    }}
                    style={[
                      styles.kind,
                      { borderColor: selected ? colors.tint : colors.border, backgroundColor: selected ? colors.tint : 'transparent' },
                    ]}>
                    <Text style={[styles.kindText, { color: selected ? '#fff' : colors.text }]}>
                      {option === 'cards' ? 'Cards' : 'Tokens'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <UniversesBeyondToggle
              value={hideUniversesBeyond}
              onChange={(hide) => {
                setHideUniversesBeyond(hide);
                // Search again so the results follow the switch.
                if (results) void run(hide);
              }}
            />
          </View>
          {kind === 'cards' && !role && (
            <View style={styles.destination}>
              <Text style={[styles.destinationText, { color: toMaybeboard ? colors.textMuted : colors.text }]}>Add to deck</Text>
              <Switch
                accessibilityLabel="Add to the maybeboard instead of the deck"
                value={toMaybeboard}
                onValueChange={setToMaybeboard}
                trackColor={{ false: colors.tint, true: colors.tint }}
              />
              <Text style={[styles.destinationText, { color: toMaybeboard ? colors.text : colors.textMuted }]}>Add to maybeboard</Text>
            </View>
          )}
          <SearchField
            accessibilityLabel="Search Scryfall"
            value={text}
            onChangeText={(value) => {
              setText(value);
              if (!value) setResults(undefined);
            }}
            onSubmitEditing={() => void run()}
            returnKeyType="search"
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            placeholder={kind === 'tokens' ? 'Token name, like Treasure or Zombie' : 'Card name or Scryfall search'}
            busy={busy}
          />
          {error && <Body muted>{error}</Body>}
          {results && !error && (
            <Text style={[styles.count, { color: colors.textMuted }]}>
              {results.total === 0 ? `No ${kind} found.` : `${results.total ?? results.cards.length} ${kind}`}
            </Text>
          )}
        </View>
      </View>
      <FlatList
        data={results?.cards ?? []}
        keyExtractor={(card) => card.id}
        contentContainerStyle={styles.list}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        renderItem={({ item }) => (
          <ResultRow
            card={item}
            token={kind === 'tokens'}
            toMaybeboard={toMaybeboard}
            role={role === 'commander' || role === 'companion' ? role : undefined}
            added={added[item.id]}
            onAdd={(choice) => add(item, choice)}
          />
        )}
      />
      <Text style={[styles.credit, { color: colors.textMuted }]}>Card data and images from Scryfall</Text>
      <BottomInset />
    </PageSafeArea>
  );
}

function ResultRow({
  card,
  token,
  toMaybeboard,
  role,
  added,
  onAdd,
}: {
  card: PrintedCard;
  token: boolean;
  toMaybeboard: boolean;
  /** Choosing a commander or companion from Deck settings: one button, and any card can be chosen. */
  role?: 'commander' | 'companion';
  added?: { deck: number; maybe: number; commander: boolean };
  onAdd: (kind: 'deck' | 'maybe' | 'commander' | 'token') => void;
}) {
  const colors = usePalette();
  const image = card.images[0]?.small;
  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {image ? (
        <ArtImage source={{ uri: image }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.thumb, { backgroundColor: colors.surfaceRaised }]} />
      )}
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
          {card.name}
        </Text>
        <Text numberOfLines={1} style={[styles.meta, { color: colors.textMuted }]}>
          {[card.manaCost, card.typeLine, token ? powerToughness(card) : undefined].filter(Boolean).join('  ·  ')}
        </Text>
        <Text numberOfLines={1} style={[styles.meta, { color: colors.textMuted }]}>
          {card.setName} · {card.set.toUpperCase()} {card.collectorNumber}
          {card.commanderLegality === 'banned' ? '  ·  Banned in Commander' : ''}
        </Text>
      </View>
      <View style={styles.actions}>
        {role ? (
          <ActionButton
            label={added?.commander ? 'Added' : role === 'commander' ? 'Commander' : 'Companion'}
            done={added?.commander}
            Icon={added?.commander ? Check : Crown}
            onPress={() => onAdd('commander')}
            accessibilityLabel={`Add ${card.name} as ${role === 'commander' ? 'a commander' : 'the companion'}`}
          />
        ) : token ? (
          <ActionButton
            label={added?.deck ? `Added ${added.deck}` : 'Add token'}
            done={!!added?.deck}
            Icon={added?.deck ? Check : Plus}
            onPress={() => onAdd('token')}
            accessibilityLabel={`Add ${card.name} to the token list`}
          />
        ) : (
          <>
            {toMaybeboard ? (
              <ActionButton
                label={added?.maybe ? `Added ${added.maybe}` : 'Add'}
                done={!!added?.maybe}
                Icon={added?.maybe ? Check : Plus}
                onPress={() => onAdd('maybe')}
                accessibilityLabel={`Add ${card.name} to the maybeboard`}
              />
            ) : (
              <ActionButton
                label={added?.deck ? `Added ${added.deck}` : 'Add'}
                done={!!added?.deck}
                Icon={added?.deck ? Check : Plus}
                onPress={() => onAdd('deck')}
                accessibilityLabel={`Add ${card.name} to the deck`}
              />
            )}
            {!toMaybeboard && canBeCommander(card) && (
              <ActionButton
                label="Commander"
                done={added?.commander}
                Icon={added?.commander ? Check : Crown}
                onPress={() => onAdd('commander')}
                accessibilityLabel={`Add ${card.name} as a commander`}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}

/** A token's power and toughness ("1/1"), from the last line of its rules text, if it has them. */
function powerToughness(card: PrintedCard): string | undefined {
  const last = card.oracleText?.split('\n').at(-1)?.trim() ?? '';
  return /^[\dX*+-]+\/[\dX*+-]+$/.test(last) ? last : undefined;
}

function ActionButton({
  label,
  Icon,
  done,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  Icon?: typeof Plus;
  done?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { borderColor: done ? colors.tint : colors.border, backgroundColor: done ? colors.tint : colors.surfaceRaised },
        pressed && styles.pressed,
      ]}>
      {Icon && <Icon size={14} color={done ? '#fff' : colors.text} />}
      <Text style={[styles.actionText, { color: done ? '#fff' : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { alignItems: 'center', paddingHorizontal: spacing.md },
  content: { width: '100%', maxWidth: maxContentWidth, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { fontSize: 28, fontWeight: '700' },
  options: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  kinds: { flexDirection: 'row', gap: spacing.xs },
  kind: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.lg, borderWidth: 1 },
  kindText: { fontSize: 14, fontWeight: '600' },
  destination: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  destinationText: { fontSize: 15, fontWeight: '600' },
  count: { fontSize: 14 },
  list: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', padding: spacing.md, gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexWrap: 'wrap',
  },
  thumb: { width: 52, height: 72, borderRadius: 4, overflow: 'hidden' },
  rowText: { flex: 1, minWidth: 160, gap: 2 },
  name: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 13 },
  actions: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionText: { fontSize: 14, fontWeight: '600' },
  credit: { fontSize: 12, textAlign: 'center', padding: spacing.xs },
  pressed: { opacity: 0.7 },
});
