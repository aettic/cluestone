import { type GameSummary, getCards, listAllRevisions, listDecks, listGames } from '@cluestone/db';
import { useFonts } from 'expo-font';
import { useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { useSelfProfileId } from '@/data/profile';
import { CirclePlay, NotebookPen, Plus, type LucideIcon, SquareStack } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HomeLogo } from '@/components/home/logo-glow';
import { CardSpotlight } from '@/components/home/card-spotlight';
import { DeckEventCard } from '@/components/home/deck-event-card';
import { RecentGameCard } from '@/components/home/recent-game-card';
import { Screen } from '@/components/screen';
import { Hl, TipSequence } from '@/components/tip';
import { LogoDemo } from '@/components/tip-demos';
import { useToolbarActions } from '@/components/toolbar-actions';
import { isNativeChrome, useSmallScreen } from '@/components/use-small-screen';
import { loadSeatArt, yourSeat } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { useScheme } from '@/theme/color-scheme';

/** The kinds of tile the Recent activity row shows, one of each. */
const kinds: Activity['kind'][] = ['game', 'created', 'revision'];

type Activity =
  | { kind: 'game'; id: string; at: string; game: GameSummary }
  | { kind: 'created' | 'revision'; id: string; at: string; deckId: string; deckName: string; number: number; cover: string | null };

/** First steps for someone with nothing in the app yet; each goes away once done, and so does the card. */
const firstSteps: { key: 'deck' | 'game'; label: string; hint: string; Icon: LucideIcon; path: string }[] = [
  { key: 'deck', label: 'Create a deck', hint: 'Start a list or import one.', Icon: SquareStack, path: '/decks?new=1' },
  { key: 'game', label: 'Track a game', hint: 'Keep life totals and commander damage.', Icon: CirclePlay, path: '/tracker' },
  { key: 'game', label: 'Log a past game', hint: 'Record one you already played.', Icon: NotebookPen, path: '/games/log' },
];

/**
 * The home page, as in the plugin: the logo and wordmark, the first steps for a new
 * player, your recent activity (games, new decks and new versions), and a spotlight on a random card from your decks.
 */
export default function HomeScreen() {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const small = useSmallScreen();
  const dark = useScheme() !== 'light';
  const [fontsLoaded] = useFonts({ GalataSans: require('../../../../assets/fonts/GalataSans.ttf') });
  const profileId = useSelfProfileId();
  const { data } = useQuery(async () => {
    const all = await listGames(db, { limit: 20 });
    const games = all.filter((game) => yourSeat(game));
    const decks = profileId ? await listDecks(db, profileId) : [];
    const revisions = profileId ? await listAllRevisions(db, profileId) : [];
    const cover = new Map(decks.map((deck) => [deck.id, deck.cover_printing_id]));
    const everything: Activity[] = [
      ...games.map((game): Activity => ({ kind: 'game', id: game.id, at: game.ended_at ?? game.created_at, game })),
      // Version 1 is the deck being created, so only later versions count as revisions.
      ...decks.map((deck): Activity => ({ kind: 'created', id: `created-${deck.id}`, at: deck.created_at, deckId: deck.id, deckName: deck.name, number: 1, cover: deck.cover_printing_id })),
      ...revisions
        .filter((revision) => revision.number > 1)
        .map((revision): Activity => ({ kind: 'revision', id: revision.id, at: revision.created_at, deckId: revision.deck_id, deckName: revision.deck_name, number: revision.number, cover: cover.get(revision.deck_id) ?? null })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at));
    // One tile of each kind: the newest game, the newest deck, and the newest new version, shown newest first.
    const items = kinds.flatMap((kind) => {
      const newest = everything.find((item) => item.kind === kind);
      return newest ? [newest] : [];
    }).sort((a, b) => b.at.localeCompare(a.at));
    const shown = items.flatMap((item) => (item.kind === 'game' ? [item.game] : []));
    const art = await loadSeatArt(db, shown);
    const deckCovers = items.flatMap((item) => (item.kind !== 'game' && item.cover ? [item.cover] : []));
    for (const [id, card] of await getCards(db, deckCovers)) if (card.artCrop) art.set(id, card.artCrop);
    return { items, art, hasDecks: decks.length > 0, hasGames: all.length > 0 };
  }, `home-${profileId}`);
  const steps = data ? firstSteps.filter((step) => !(step.key === 'deck' ? data.hasDecks : data.hasGames)) : [];

  // On iPhone Duo the side bar's Add button opens the system menu with the three quick starts.
  useToolbarActions(
    isNativeChrome
      ? [
          {
            key: 'add',
            label: 'Add',
            Icon: Plus,
            sfSymbol: 'plus',
            primary: true,
            onPress: () => {},
            menu: [
              { label: 'New deck', sfSymbol: 'rectangle.stack.badge.plus', onPress: () => router.navigate('/decks?new=1') },
              { label: 'Log past game', sfSymbol: 'square.and.pencil', onPress: () => router.navigate('/games/log') },
              { label: 'Start new game', sfSymbol: 'play.circle', onPress: () => router.navigate(`/tracker?new=${Date.now()}`) },
            ],
          },
        ]
      : [],
    'add',
  );

  return (
    <Screen title="Cluestone" showTitle={false} maxWidth={760}>
      <View style={styles.brand}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <HomeLogo size={150} color={dark ? '#fff' : '#000'} />
        </View>
        <Text accessibilityRole="header" style={[styles.wordmark, { color: colors.text, fontFamily: fontsLoaded ? 'GalataSans' : undefined }]}>
          CLUESTONE
        </Text>
      </View>

      <TipSequence
        id="welcome"
        doneLabel="Let's go"
        steps={[
          {
            title: 'Welcome to Cluestone',
            text: (
              <>
                Your <Hl>Commander</Hl> deck tracker and life counter. Build decks, play games, and see how it all goes.
              </>
            ),
            demo: <LogoDemo />,
          },
        ]}
      />

      {steps.length > 0 && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            Get started
          </Text>
          <View style={styles.steps}>
            {steps.map(({ label, hint, Icon, path }) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={() => router.navigate(path as never)}
                style={({ pressed }) => [styles.step, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && styles.pressed]}>
                <Icon size={26} color={colors.tint} />
                <View style={styles.stepText}>
                  <Text style={[styles.stepLabel, { color: colors.text }]}>{label}</Text>
                  <Text style={[styles.stepHint, { color: colors.textMuted }]}>{hint}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {data && data.items.length > 0 && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            Recent activity
          </Text>
          <View style={[styles.games, small && styles.smallGames]}>
            {data.items.map((item) => (
              <View key={item.id} style={styles.game}>
                {item.kind === 'game' ? (
                  <RecentGameCard game={item.game} art={data.art} small={small} onPress={() => router.push(`/games/${item.game.id}`)} />
                ) : (
                  <DeckEventCard
                    kind={item.kind}
                    deckName={item.deckName}
                    detail={item.kind === 'revision' ? `Version ${item.number}` : undefined}
                    date={item.at}
                    image={item.cover ? data.art.get(item.cover) : undefined}
                    small={small}
                    onPress={() => router.push(`/decks/${item.deckId}`)}
                  />
                )}
              </View>
            ))}
          </View>
        </View>
      )}

      <CardSpotlight />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
  wordmark: { fontSize: 62, lineHeight: 72, textAlign: 'center' },
  steps: { gap: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  stepText: { flex: 1, gap: 2 },
  stepLabel: { fontSize: 16, fontWeight: '600' },
  stepHint: { fontSize: 14 },
  pressed: { opacity: 0.7 },
  section: { gap: spacing.sm, marginTop: spacing.md },
  heading: { fontSize: 22, fontWeight: '700', marginBottom: spacing.sm },
  // The activity tiles share one row, shrinking to fit rather than wrapping.
  games: { flexDirection: 'row', gap: 12 },
  smallGames: { gap: spacing.sm },
  game: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, maxWidth: 400, alignSelf: 'stretch' },
});
