import type { GameSeatDetail } from '@cluestone/db';
import { type TrackerGame, turnOrder } from '@cluestone/domain';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { Chip } from '@/components/games/chip';
import { TextField } from '@/components/text-field';
import { seatTitle } from '@/data/games';
import { seatColorValues, spacing } from '@/theme/colors';

export const journalPrompt = 'How did it go? What did you learn? Any changes needed?';

/**
 * The end of a tracked game: who played which deck, and your notes on how it
 * went. This is the moment a game gets recorded (docs/obsidian-plugin/lessons.md),
 * so it opens as soon as the game ends. Everything is saved as it changes.
 */
export function GameRecordDialog({
  game,
  seats,
  onPickSeat,
  onJournal,
  onOpenHistory,
  onNewGame,
  onClose,
}: {
  game: TrackerGame;
  seats: readonly GameSeatDetail[];
  onPickSeat: (seat: number) => void;
  onJournal: (seat: number, journal: string) => void;
  onOpenHistory: () => void;
  onNewGame: () => void;
  onClose: () => void;
}) {
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const yours = seats.filter((seat) => seat.player_kind === 'self');
  // What's been typed, by seat; a seat not typed in shows its saved journal.
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const journalOf = (seat: GameSeatDetail) => drafts[seat.seat] ?? seat.journal ?? '';
  const saveJournals = () => {
    for (const seat of yours) {
      const text = drafts[seat.seat];
      if (text !== undefined && text.trim() !== (seat.journal ?? '')) onJournal(seat.seat, text);
    }
  };
  const close = (then: () => void) => {
    saveJournals();
    then();
  };
  const result =
    game.status === 'completed' && game.winnerSeat !== undefined
      ? `${bySeat.get(game.winnerSeat)?.player_name ?? `Seat ${game.winnerSeat + 1}`} won. Everyone else lost.`
      : game.status === 'drawn'
        ? 'The game was a draw.'
        : 'The game was abandoned.';

  return (
    <Dialog title="Game over" onClose={() => close(onClose)}>
      <DialogText>{result} The game is saved in Games.</DialogText>
      <DialogText muted>Who played which deck? Tap a seat to choose. Your decks’ records and win rates come from these.</DialogText>
      {turnOrder(game.seatCount).map((seat) => (
        <View key={seat} style={styles.seatRow}>
          <View style={[styles.dot, { backgroundColor: seatColorValues[game.colors[seat]!] }]} />
          <Chip
            label={`${game.status === 'completed' && game.winnerSeat === seat ? '🏆 ' : ''}${seatTitle(bySeat.get(seat), seat)}`}
            accessibilityLabel={`Choose the player and deck for seat ${seat + 1}`}
            onPress={() => close(() => onPickSeat(seat))}
          />
        </View>
      ))}
      {yours.length === 0 && <DialogText muted>Choose yourself for your seat to add your notes on the game.</DialogText>}
      {yours.map((seat) => (
        <TextField
          key={seat.seat}
          label={yours.length > 1 ? `Your notes (${seatTitle(seat, seat.seat)})` : 'Your notes'}
          placeholder={journalPrompt}
          multiline
          numberOfLines={4}
          style={styles.journal}
          value={journalOf(seat)}
          onChangeText={(text) => setDrafts((current) => ({ ...current, [seat.seat]: text }))}
          onBlur={saveJournals}
        />
      ))}
      <DialogActions>
        <DialogButton label="See in Games" onPress={() => close(onOpenHistory)} />
        <DialogButton label="New game" onPress={() => close(onNewGame)} />
        <DialogButton label="Done" kind="primary" onPress={() => close(onClose)} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  seatRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 14, height: 14, borderRadius: 7 },
  journal: { minHeight: 96, textAlignVertical: 'top' },
});
