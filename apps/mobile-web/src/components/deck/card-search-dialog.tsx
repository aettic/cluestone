import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ArtImage } from '@/components/art-image';
import { TabbedRow } from '@/components/deck/status-icons';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { SearchField } from '@/components/search-field';
import { type CardFound, findCardInDecks } from '@/data/card-search';
import { useDatabase } from '@/data/database';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const finishWords = { nonfoil: '', foil: ' · Foil', etched: ' · Etched foil' } as const;

/**
 * Find a card across your decks: type part of a name, and each card that matches is listed with every deck
 * that has it and the printing and artwork that deck uses. Tapping a deck opens the card there.
 */
export function CardSearchDialog({ profileId, onClose }: { profileId: string; onClose: () => void }) {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const [text, setText] = useState('');
  const [results, setResults] = useState<CardFound[]>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!text.trim()) {
      // Clearing the box clears the list.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResults(undefined);
      return;
    }
    let current = true;
    setBusy(true);
    const timer = setTimeout(() => {
      findCardInDecks(db, profileId, text)
        .then((found) => current && setResults(found))
        .catch(() => current && setResults([]))
        .finally(() => current && setBusy(false));
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [db, profileId, text]);

  return (
    <Dialog title="Find a card" onClose={onClose} maxWidth={560}>
      <SearchField value={text} onChangeText={setText} busy={busy} placeholder="Card name" autoFocus autoCorrect={false} returnKeyType="search" />
      {results?.length === 0 && <DialogText muted>None of your decks has a card with that name.</DialogText>}
      {results === undefined && <DialogText muted>See which of your decks have a card, and which printing each one uses.</DialogText>}
      {results?.map((card) => (
        <View key={card.oracleId} style={styles.card}>
          <Text accessibilityRole="header" style={[styles.cardName, { color: colors.text }]}>
            {card.name}
            <Text style={{ color: colors.textMuted }}>{`  ${card.decks.length} ${card.decks.length === 1 ? 'deck' : 'decks'}`}</Text>
          </Text>
          {card.decks.map((entry) => (
            <TabbedRow key={entry.deckId} statuses={entry.statuses}>
{(rowStyle) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${card.name} in ${entry.deckName}`}
              onPress={() => {
                onClose();
                router.push(`/decks/${entry.deckId}?card=${entry.entryId}&open=1`);
              }}
              style={({ pressed }) => [styles.row, { backgroundColor: colors.surfaceRaised, opacity: pressed ? 0.7 : 1 }, rowStyle]}>
              {entry.printing?.artCrop ? <ArtImage source={entry.printing.artCrop} style={styles.art} contentFit="cover" /> : <View style={[styles.art, { backgroundColor: colors.border }]} />}
              <View style={styles.rowText}>
                <Text numberOfLines={1} style={[styles.deckName, { color: colors.text }]}>
                  {entry.deckName}
                  {entry.commander ? ' · Commander' : ''}
                  {entry.status === 'archived' ? ' · Archived' : ''}
                </Text>
                <Text numberOfLines={2} style={[styles.printing, { color: colors.textMuted }]}>
                  {entry.printing ? `${entry.printing.setName ?? entry.printing.set.toUpperCase()} · #${entry.printing.collectorNumber}${finishWords[entry.finish]}` : 'Printing not loaded yet'}
                  {entry.printing?.artist ? ` · Art by ${entry.printing.artist}` : ''}
                </Text>
              </View>
            </Pressable>
)}
            </TabbedRow>
          ))}
        </View>
      ))}
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  cardName: { fontSize: 17, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md },
  art: { width: 72, height: 52, borderRadius: radius.sm },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  deckName: { fontSize: 16, fontWeight: '600' },
  printing: { fontSize: 13 },
});
