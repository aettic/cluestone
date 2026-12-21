import { deckGameRecord, listGames } from '@cluestone/db';
import { winRate } from '@cluestone/domain';
import { useRouter } from 'expo-router';
import { ChessKnight, NotebookPen } from 'lucide-react-native';
import { useDatabase } from '@/data/database';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FoldSection } from '@/components/fold-section';
import { Chip } from '@/components/games/chip';
import { DeckGameTile } from '@/components/games/deck-game-tile';
import { WinRing } from '@/components/games/win-ring';
import { lossColor, winColor } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** How many of a deck's games its page lists. */
const recentCount = 4;
/** Fewer, with a smaller ring, beside the commander on a small phone. */
const compactCount = 2;

/**
 * A deck's games, in its sidebar: a ring of wins and losses with the win
 * rate, the record for each revision of the list that was played, and the
 * latest games by date and opponents. The
 * ring sits to the left of the games, at any width.
 */
export function DeckGames({ deckId, compact, onLogGame }: { deckId: string; compact?: boolean; onLogGame: () => void }) {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  // The ring grows with the sidebar, from 96px up to 160px.
  const [ringSize, setRingSize] = useState(110);
  const { data } = useQuery(async () => {
    const [record, games] = await Promise.all([deckGameRecord(db, deckId), listGames(db, { deckId, limit: compact ? compactCount : recentCount })]);
    return { ...record, games };
  }, `deck-games-${deckId}-${compact ? 'compact' : 'full'}`);
  const played = !!data && data.record.played > 0;
  const actions = (
    <View style={styles.actions}>
      <Chip label="Log game" icon={NotebookPen} onPress={onLogGame} />
      {played && <Chip label="All games" icon={ChessKnight} onPress={() => router.push(`/games?deck=${deckId}`)} />}
    </View>
  );

  return (
    <FoldSection title="Games" count={data?.record.played ?? ''} compact={compact}>
      {data && data.record.played === 0 && (
        <Text style={{ color: colors.textMuted }}>No games yet. Choose this deck for your seat in the tracker, or log a game.</Text>
      )}
      {data && data.record.played > 0 && (
        <View style={styles.columns} onLayout={(event) => {
            const width = event.nativeEvent.layout.width;
            setRingSize(Math.round(compact ? Math.min(88, Math.max(64, width * 0.22)) : Math.min(160, Math.max(96, width * 0.34))));
          }}>
          <View style={[styles.chart, { width: ringSize }]}>
            <WinRing wins={data.record.wins} losses={data.record.losses} size={ringSize} />
            <View style={styles.legend}>
              <Legend color={winColor} label={plural(data.record.wins, 'win', 'wins')} compact={compact} />
              <Legend color={lossColor} label={plural(data.record.losses, 'loss', 'losses')} compact={compact} />
              {data.record.other > 0 && <Legend color={colors.border} label={`${data.record.other} other`} compact={compact} />}
            </View>
          </View>
          <View style={styles.games}>
            {data.games.map((game) => (
              <DeckGameTile key={game.id} game={game} compact={compact} onPress={() => router.push(`/games/${game.id}`)} />
            ))}
            {/* On a small phone the buttons sit right under the latest games, beside the ring. */}
            {compact && actions}
          </View>
        </View>
      )}
      {data &&
        data.revisions.length > 1 &&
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
      {!(compact && played) && actions}
    </FoldSection>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function Legend({ color, label, compact }: { color: string; label: string; compact?: boolean }) {
  const colors = usePalette();
  return (
    <View style={styles.legendRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.legendText, compact && styles.compactLegendText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  chart: { flexShrink: 0, alignItems: 'center', gap: spacing.sm },
  legend: { gap: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 14 },
  compactLegendText: { fontSize: 12 },
  games: { flex: 1, minWidth: 0, gap: spacing.sm },
  revision: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  revisionName: { fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
