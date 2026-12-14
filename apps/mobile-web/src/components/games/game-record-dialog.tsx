import type { GameSeatDetail } from '@cluestone/db';
import type { TrackerGame } from '@cluestone/domain';
import { Check, CirclePlus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { ResultBar } from '@/components/games/result-bar';
import { TextField } from '@/components/text-field';
import { seatTitle } from '@/data/games';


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
  onNewGame,
  onClose,
}: {
  game: TrackerGame;
  seats: readonly GameSeatDetail[];
  onPickSeat: (seat: number) => void;
  onJournal: (seat: number, journal: string) => void;
  onNewGame: () => void;
  onClose: () => void;
}) {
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
  return (
    <Dialog title="Game over" onClose={() => close(onClose)} maxWidth={660}>
      <ResultBar
        status={game.status}
        winnerSeat={game.winnerSeat}
        seatCount={game.seatCount}
        life={game.life}
        seats={seats}
        colors={game.colors}
        onPickSeat={(seat) => close(() => onPickSeat(seat))}
      />
      <DialogText muted>Saved in Games. Tap a seat to change who played which deck.</DialogText>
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
        <DialogButton label="New game" icon={CirclePlus} onPress={() => close(onNewGame)} />
        <DialogButton label="Done" icon={Check} kind="primary" onPress={() => close(onClose)} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  journal: { minHeight: 96, textAlignVertical: 'top' },
});
