import { type GameSummary, listDecks, listGames } from '@cluestone/db';
import { useFonts } from 'expo-font';
import { useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { useSelfProfileId } from '@/data/profile';
import { CirclePlay, NotebookPen, Plus, type LucideIcon, SquareStack } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { HomeLogo } from '@/components/home/logo-glow';
import { CardSpotlight } from '@/components/home/card-spotlight';
import { RecentGameCard } from '@/components/home/recent-game-card';
import { Screen } from '@/components/screen';
import { Tip, TipText } from '@/components/tip';
import { useToolbarActions } from '@/components/toolbar-actions';
import { isNativeChrome, useSmallScreen } from '@/components/use-small-screen';
import { loadSeatArt, yourSeat } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** How many games the Recent games row shows. */
const recentGames = 3;

/** First steps for someone with nothing in the app yet; each goes away once done, and so does the card. */
const firstSteps: { key: 'deck' | 'game'; label: string; hint: string; Icon: LucideIcon; path: string }[] = [
  { key: 'deck', label: 'Create a deck', hint: 'Start a list or import one.', Icon: SquareStack, path: '/decks?new=1' },
  { key: 'game', label: 'Track a game', hint: 'Keep life totals and commander damage.', Icon: CirclePlay, path: '/tracker' },
  { key: 'game', label: 'Log a past game', hint: 'Record one you already played.', Icon: NotebookPen, path: '/games/log' },
];

/**
 * The home page, as in the plugin: the logo and wordmark, the first steps for a new
 * player, your most recent games, and a spotlight on a random card from your decks.
 */
export default function HomeScreen() {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const small = useSmallScreen();
  const dark = useColorScheme() !== 'light';
  const [fontsLoaded] = useFonts({ GalataSans: require('../../../../assets/fonts/GalataSans.ttf') });
  const profileId = useSelfProfileId();
  const { data } = useQuery(async () => {
    const all = await listGames(db, { limit: 20 });
    const games = all.filter((game) => yourSeat(game)).slice(0, recentGames);
    const decks = profileId ? await listDecks(db, profileId) : [];
    return { games, art: await loadSeatArt(db, games), hasDecks: decks.length > 0, hasGames: all.length > 0 };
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

      <Tip id="welcome" title="Welcome to Cluestone" buttonLabel="Let's go">
        <TipText>Cluestone keeps your Commander decks, the games you play with them, and how each deck changes over time.</TipText>
        <TipText>Build or import a deck in Decks, run a game in Play, and look back at games and deck changes in Insights.</TipText>
        <TipText>Small tips like this one show up the first time you visit a screen. You can bring them all back from Settings.</TipText>
      </Tip>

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

      {data && data.games.length > 0 && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            Recent games
          </Text>
          <View style={[styles.games, small && styles.smallGames]}>
            {data.games.map((game: GameSummary) => (
              <View key={game.id} style={styles.game}>
                <RecentGameCard game={game} art={data.art} small={small} onPress={() => router.push(`/games/${game.id}`)} />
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
  // The recent games share one row, shrinking to fit rather than wrapping.
  games: { flexDirection: 'row', gap: 12 },
  smallGames: { gap: spacing.sm },
  game: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, maxWidth: 400, alignSelf: 'stretch' },
});
