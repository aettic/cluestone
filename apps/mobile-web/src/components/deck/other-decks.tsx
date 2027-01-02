import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ArtImage } from '@/components/art-image';
import { TabbedRow } from '@/components/deck/status-icons';
import { findOtherDecksWithCard } from '@/data/card-search';
import { useDatabase } from '@/data/database';
import { useSelfProfileId } from '@/data/profile';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const finishWords = { nonfoil: '', foil: ' · Foil', etched: ' · Etched foil' } as const;

/** The card view's "In your other decks": each other deck with this card, its printing and artwork. Nothing shows when there are none. */
export function OtherDecks({ deckId, oracleId, onLeave, section }: { deckId: string; oracleId: string; onLeave: () => void; section: (list: ReactNode) => ReactNode }) {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const profileId = useSelfProfileId();
  const { data } = useQuery(async () => (profileId ? findOtherDecksWithCard(db, profileId, oracleId, deckId) : []), `${profileId}:${deckId}:${oracleId}`);
  if (!data?.length) return null;
  return section(
    <View style={styles.list}>
      {data.map((entry) => (
        <TabbedRow key={entry.deckId} statuses={entry.statuses}>
{(rowStyle) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open in ${entry.deckName}`}
          onPress={() => {
            onLeave();
            router.push(`/decks/${entry.deckId}?card=${entry.entryId}&open=1`);
          }}
          style={({ pressed }) => [styles.row, { backgroundColor: colors.surfaceRaised, opacity: pressed ? 0.7 : 1 }, rowStyle]}>
          {entry.printing?.artCrop ? <ArtImage source={entry.printing.artCrop} style={styles.art} contentFit="cover" /> : <View style={[styles.art, { backgroundColor: colors.border }]} />}
          <View style={styles.text}>
            <Text numberOfLines={1} style={[styles.deck, { color: colors.text }]}>
              {entry.deckName}
            </Text>
            <Text numberOfLines={2} style={[styles.printing, { color: colors.textMuted }]}>
              {entry.printing ? `${entry.printing.setName ?? entry.printing.set.toUpperCase()} · #${entry.printing.collectorNumber}${finishWords[entry.finish]}` : 'Printing not loaded yet'}
            </Text>
          </View>
        </Pressable>
)}
        </TabbedRow>
      ))}
    </View>,
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md },
  art: { width: 72, height: 52, borderRadius: radius.sm },
  text: { flex: 1, minWidth: 0, gap: 2 },
  deck: { fontSize: 16, fontWeight: '600' },
  printing: { fontSize: 13 },
});
