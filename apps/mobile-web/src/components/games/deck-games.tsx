import { deckGameRecord, listGames } from '@cluestone/db';
import { winRate } from '@cluestone/domain';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/games/chip';
import { GameTile } from '@/components/games/game-tile';
import { describeWinRate, loadSeatArt, lossColor, winColor } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { spacing } from '@/theme/colors';
import { FoldSection } from '@/components/fold-section';
import { usePalette } from '@/theme/use-palette';

/** How many of a deck's games its page lists. */
const recentCount = 4;

/**
 * A deck's games, in its sidebar: the record and win rate with its sample
 * size, the same for each revision of the list that was played, and the
 * latest games.
 */
export function DeckGames({ deckId, onLogGame }: { deckId: string; onLogGame: () => void }) {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = usePalette();
  const { data } = useQuery(async () => {
    const [record, games] = await Promise.all([deckGameRecord(db, deckId), listGames(db, { deckId, limit: recentCount })]);
    return { ...record, games, art: await loadSeatArt(db, games) };
  }, `deck-games-${deckId}`);

  return (
    <FoldSection title="Games" count={data?.record.played ?? ''}>
      {data && data.record.played === 0 && (
        <Text style={{ color: colors.textMuted }}>No games yet. Choose this deck for your seat in the tracker, or log a game.</Text>
      )}
      {data && data.record.played > 0 && (
        <>
          <View style={styles.counts}>
            <Text style={[styles.count, { color: winColor }]}>{data.record.wins} won</Text>
            <Text style={[styles.count, { color: lossColor }]}>{data.record.losses} lost</Text>
            {data.record.other > 0 && <Text style={[styles.count, { color: colors.textMuted }]}>{data.record.other} drawn</Text>}
          </View>
          <Text style={{ color: colors.textMuted }}>{describeWinRate(data.record)}</Text>
          {data.revisions.length > 1 &&
            data.revisions.map((revision) => {
              const rate = winRate(revision.record);
              return (
                <View key={revision.number} style={styles.revision}>
                  <Text style={[styles.revisionName, { color: colors.text }]}>Revision {revision.number}</Text>
                  <Text style={{ color: colors.textMuted }}>
                    {revision.record.wins}–{revision.record.losses}
                    {revision.record.other ? `–${revision.record.other}` : ''}
                    {rate === undefined ? '' : ` · ${rate}% of ${revision.record.wins + revision.record.losses}`}
                  </Text>
                </View>
              );
            })}
        </>
      )}
      {data?.games.map((game) => (
        <GameTile key={game.id} game={game} art={data.art} compact onPress={() => router.push(`/games/${game.id}`)} />
      ))}
      <View style={styles.actions}>
        <Chip label="Log game" onPress={onLogGame} />
        {data && data.games.length > 0 && <Chip label="All games" onPress={() => router.push('/games')} />}
      </View>
    </FoldSection>
  );
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', gap: spacing.md },
  count: { fontSize: 18, fontWeight: '700' },
  revision: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  revisionName: { fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
