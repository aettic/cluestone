import { deckGameRecord, listRevisions } from '@cluestone/db';
import { winRate } from '@cluestone/domain';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FoldSection } from '@/components/fold-section';
import { useSmallScreen } from '@/components/use-small-screen';
import { useDatabase } from '@/data/database';
import { formatPlayedDate, lossColor, winColor } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A deck's revisions, newest first: each is a button with its win-loss record and win rate that
 * opens a snapshot of that card list. Open on desktop and iPad, folded on a phone.
 */
export function DeckRevisions({ deckId, compact }: { deckId: string; compact?: boolean }) {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const phone = useSmallScreen();
  const { data } = useQuery(async () => {
    const [revisions, record] = await Promise.all([listRevisions(db, deckId), deckGameRecord(db, deckId)]);
    return revisions
      .map((revision) => ({ ...revision, record: record.revisions.find((entry) => entry.number === revision.number)?.record }))
      .reverse();
  }, `deck-revisions-${deckId}`);
  if (!data || data.length === 0) return null;
  return (
    <FoldSection title="Revisions" count={data.length} compact={compact} startOpen={!phone}>
      {data.map((revision, index) => {
        const rate = revision.record ? winRate(revision.record) : undefined;
        const record = revision.record;
        const edge = rate === undefined ? colors.border : rate >= 50 ? winColor : lossColor;
        return (
          <Pressable
            key={revision.id}
            accessibilityRole="button"
            accessibilityLabel={`Revision ${revision.number}${index === 0 ? ', current' : ''}`}
            onPress={() => router.push(`/decks/${deckId}/revision?n=${revision.number}`)}
            style={({ pressed }) => [
              styles.tile,
              { backgroundColor: withAlpha(colors.surface, 0.8), borderColor: colors.border, borderLeftColor: edge },
              pressed && styles.pressed,
            ]}>
            <View style={styles.info}>
              <Text style={[styles.name, { color: colors.text }]}>
                v{revision.number}
                {index === 0 ? ' · current' : ''}
              </Text>
              <Text numberOfLines={1} style={[styles.detail, { color: colors.textMuted }]}>
                {revision.created_at ? formatPlayedDate(revision.created_at.slice(0, 10)) : ''}
              </Text>
              {!!revision.note && (
                <Text numberOfLines={2} style={[styles.detail, { color: colors.text }]}>
                  {revision.note}
                </Text>
              )}
            </View>
            <View style={styles.result}>
              <Text style={[styles.record, { color: colors.text }]}>
                {record ? `${record.wins}–${record.losses}${record.other ? `–${record.other}` : ''}` : 'No games'}
              </Text>
              {rate !== undefined && record && (
                <Text style={[styles.detail, { color: colors.textMuted }]}>
                  {rate}% of {record.wins + record.losses}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </FoldSection>
  );
}

const styles = StyleSheet.create({
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
  },
  pressed: { opacity: 0.75 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  result: { alignItems: 'flex-end', gap: 2 },
  name: { fontSize: 15, fontWeight: '700' },
  record: { fontSize: 15, fontWeight: '700' },
  detail: { fontSize: 13 },
});
