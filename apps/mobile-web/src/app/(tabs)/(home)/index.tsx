import { type GameSummary, listGames } from '@cluestone/db';
import { useFonts } from 'expo-font';
import { type Href, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { HeartPulse, Layers, Plus, type LucideIcon, ChessKnight, Settings } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View, useColorScheme, useWindowDimensions } from 'react-native';

import { HomeLogo } from '@/components/home/logo-glow';
import { CardSpotlight } from '@/components/home/card-spotlight';
import { RecentGameCard } from '@/components/home/recent-game-card';
import { Screen } from '@/components/screen';
import { useToolbarActions } from '@/components/toolbar-actions';
import { isIPhoneDuo, isNativeChrome, useSmallScreen } from '@/components/use-small-screen';
import { loadSeatArt, yourSeat } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** How many games the Recent games row shows. */
const recentGames = 3;

const destinations: { label: string; Icon: LucideIcon; href: Href }[] = [
  { label: 'Decks gallery', Icon: Layers, href: '/decks' },
  { label: 'Games', Icon: ChessKnight, href: '/games' },
  { label: 'Life tracker', Icon: HeartPulse, href: '/tracker' },
  { label: 'Settings', Icon: Settings, href: '/settings' },
];

/**
 * The home page, as in the plugin: the logo and wordmark, the four places to
 * go, your most recent games, and a spotlight on a random card from your decks.
 */
export default function HomeScreen() {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const small = useSmallScreen();
  const { width, height } = useWindowDimensions();
  // iPhone Duo closed and held sideways (open it is about 951 wide): one row of four, no lone Settings
  // row. Closed upright keeps two rows of two.
  const oneRow = isIPhoneDuo && width > height && width < 900;
  const dark = useColorScheme() !== 'light';
  const [fontsLoaded] = useFonts({ GalataSans: require('../../../../assets/fonts/GalataSans.ttf') });
  const { data } = useQuery(async () => {
    const games = (await listGames(db, { limit: 20 })).filter((game) => yourSeat(game)).slice(0, recentGames);
    return { games, art: await loadSeatArt(db, games) };
  }, 'home');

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

      <View accessibilityRole="menu" style={[styles.nav, oneRow && styles.navOneRow]}>
        {destinations.map(({ label, Icon, href }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => router.navigate(href)}
            style={({ pressed }) => [
              styles.navButton,
              oneRow && styles.navButtonOneRow,
              { backgroundColor: colors.surface, borderColor: colors.border },
              pressed && styles.pressed,
            ]}>
            <Icon size={28} color={colors.tint} />
            <Text style={[styles.navLabel, { color: colors.text }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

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
  nav: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: spacing.md },
  navOneRow: { flexWrap: 'nowrap', gap: 8 },
  navButtonOneRow: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  navButton: {
    flexGrow: 1,
    flexBasis: 140,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  navLabel: { fontSize: 16, fontWeight: '500' },
  pressed: { opacity: 0.7 },
  section: { gap: spacing.sm, marginTop: spacing.md },
  heading: { fontSize: 22, fontWeight: '700', marginBottom: spacing.sm },
  // The recent games share one row, shrinking to fit rather than wrapping.
  games: { flexDirection: 'row', gap: 12 },
  smallGames: { gap: spacing.sm },
  game: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, maxWidth: 400, alignSelf: 'stretch' },
});
