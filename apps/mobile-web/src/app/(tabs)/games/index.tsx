import { listGames } from '@cluestone/db';
import { gameRecord } from '@cluestone/domain';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, View } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { GameTile } from '@/components/games/game-tile';
import { Body, Card, Screen } from '@/components/screen';
import { describeWinRate, loadSeatArt, lossColor, winColor, yourOutcome, yourSeat } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * The game history: your record, then every ended game, newest first. Games
 * come from the tracker when they end, or from Log game for a game played
 * without it.
 */
export default function GamesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = usePalette();
  const { data, error } = useQuery(async () => {
    const games = await listGames(db);
    return { games, art: await loadSeatArt(db, games) };
  }, 'games');
  const played = data?.games.filter((game) => yourSeat(game) && game.status !== 'abandoned') ?? [];
  const record = gameRecord(played.map(yourOutcome));

  return (
    <Screen title="Games">
      <DialogActions>
        <DialogButton label="Log game" kind="primary" onPress={() => router.push('/games/log')} />
      </DialogActions>
      {error && <Body muted>Couldn’t load your games: {error}</Body>}
      {data && data.games.length === 0 && (
        <Card>
          <Body>No games yet.</Body>
          <Body muted>
            When a game ends in the tracker, it’s saved here with who played which deck and your notes. Use Log game for a game you played
            without the tracker.
          </Body>
        </Card>
      )}
      {record.played > 0 && (
        <Card>
          <View style={styles.record}>
            <Text style={[styles.count, { color: colors.text }]}>{record.played} played</Text>
            <Text style={[styles.count, { color: winColor }]}>{record.wins} won</Text>
            <Text style={[styles.count, { color: lossColor }]}>{record.losses} lost</Text>
            {record.other > 0 && <Text style={[styles.count, { color: colors.textMuted }]}>{record.other} drawn</Text>}
          </View>
          <Body muted>{describeWinRate(record)}</Body>
        </Card>
      )}
      <View style={styles.list}>
        {data?.games.map((game) => (
          <GameTile key={game.id} game={game} art={data.art} onPress={() => router.push(`/games/${game.id}`)} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  record: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  count: { fontSize: 20, fontWeight: '700' },
  list: { gap: spacing.sm },
});
