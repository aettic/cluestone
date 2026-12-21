import { type GameSeatDetail, deleteGame, getCards, getGame, listEntries, setGameSeat, setSeatJournal, updateGame } from '@cluestone/db';
import type { GameEnding } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { useState } from 'react';
import { ClipboardPen, Trash2 } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { DateField } from '@/components/date-field';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { LinkedNote, type NoteCard } from '@/components/linked-note';
import { journalPrompt } from '@/components/games/game-record-dialog';
import { GameBanner, SeatGrid } from '@/components/games/game-log';
import { ResultDialog } from '@/components/games/result-dialog';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { Body, Screen } from '@/components/screen';
import { useToolbarActions } from '@/components/toolbar-actions';
import { isNativeChrome } from '@/components/use-small-screen';
import { describeLength, formatPlayedOn, loadSeatArt, seatTitle } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { describeError } from '@/components/error-details';

type Editing = { kind: 'result' } | { kind: 'seat'; seat: number } | { kind: 'notes'; seat: number } | { kind: 'delete' };

const message = (reason: unknown) => describeError(reason);

/**
 * One game: its result, who played which deck, each player's notes, and a
 * turn-by-turn replay for games tracked in the app. The result, date, players
 * and notes can all be corrected here.
 */
export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDatabase();
  const router = useRouter();
  const { data: game, error, reload } = useQuery(() => getGame(db, id), id);
  const { data: seatArt } = useQuery(async () => (game ? loadSeatArt(db, [game]) : new Map<string, string>()), `${id} ${game?.seats.map((seat) => seat.cover_printing_id).join(',') ?? ''}`);
  const [editing, setEditing] = useState<Editing>();
  const [problem, setProblem] = useState<string>();
  const close = () => setEditing(undefined);
  const change = (task: () => Promise<void>) =>
    task().then(
      () => {
        setProblem(undefined);
        reload();
      },
      (reason: unknown) => setProblem(message(reason)),
    );
  const back = () => (router.canGoBack() ? router.back() : router.replace('/games'));
  // On iPhone Duo Change result and Delete are buttons in the side bar, under Back.
  const finished = !!game && game.status !== 'in_progress' && game.status !== 'paused';
  useToolbarActions(
    isNativeChrome && game
      ? [
          ...(finished
            ? [{ key: 'result', label: 'Change result', Icon: ClipboardPen, sfSymbol: 'pencil.and.list.clipboard' as const, onPress: () => router.push(`/games/result?id=${id}`) }]
            : []),
          { key: 'delete', label: 'Delete game', Icon: Trash2, sfSymbol: 'trash', destructive: true, onPress: () => setEditing({ kind: 'delete' }) },
        ]
      : [],
    `${!!game} ${finished}`,
  );

  if (error) {
    return (
      <Screen title="Game">
        <Body muted>Couldn’t load this game: {error}</Body>
      </Screen>
    );
  }
  if (game === null) {
    return (
      <Screen title="Game">
        <Body muted>This game was deleted.</Body>
        <DialogActions>
          <DialogButton label="Back to Games" onPress={() => router.replace('/games')} />
        </DialogActions>
      </Screen>
    );
  }
  if (!game) return <Screen title="Game">{null}</Screen>;

  const seatCount = game.seat_count ?? game.final?.life.length ?? 4;
  const seatNumbers = Array.from({ length: seatCount }, (_, seat) => seat);
  const bySeat = new Map(game.seats.map((seat) => [seat.seat, seat]));
  const names = seatNumbers.map((seat) => bySeat.get(seat)?.player_name ?? `Seat ${seat + 1}`);
  const ending: GameEnding | undefined =
    game.status === 'completed' && game.winner_seat !== null
      ? { kind: 'win', seat: game.winner_seat }
      : game.status === 'drawn'
        ? { kind: 'draw' }
        : game.status === 'abandoned'
          ? { kind: 'abandon' }
          : undefined;
  const unfinished = game.status === 'in_progress' || game.status === 'paused';

  return (
    <Screen title={formatPlayedOn(game.played_on)} back={{ label: 'Back to Games', onPress: back }}>
      {problem && <Body muted>{problem}</Body>}
      <GameBanner game={game} />
      <SeatGrid game={game} art={seatArt ?? new Map()} onOpenSeat={(seat) => setEditing({ kind: 'notes', seat })} />
      <PlayedOn date={game.played_on} onSave={(date) => change(() => updateGame(db, game.id, { playedOn: date }))} />
      <Body muted>{[describeLength(game), game.snapshots.length === 0 ? 'Logged by hand' : 'Played with the tracker'].filter(Boolean).join(' · ')}</Body>
      {unfinished ? (
        <Body muted>This game is still going in the tracker.</Body>
      ) : isNativeChrome ? null : (
        <DialogActions>
          <DialogButton label="Change result" onPress={() => setEditing({ kind: 'result' })} />
        </DialogActions>
      )}

      {!isNativeChrome && (
        <DialogActions>
          <DialogButton label="Delete game" kind="warning" onPress={() => setEditing({ kind: 'delete' })} />
        </DialogActions>
      )}

      {editing?.kind === 'result' && (
        <ResultDialog
          names={names}
          current={ending}
          onSave={(next) => {
            close();
            void change(() => updateGame(db, game.id, { ending: next }));
          }}
          onClose={close}
        />
      )}
      {editing?.kind === 'seat' && (
        <SeatPlayerDialog
          title={`Seat ${editing.seat + 1}`}
          current={(() => {
            const detail = bySeat.get(editing.seat);
            return detail ? { profileId: detail.profile_id, deckId: detail.deck_id, opponentDeckId: detail.opponent_deck_id } : undefined;
          })()}
          onChoose={(player) => {
            const seat = editing.seat;
            close();
            void change(() =>
              setGameSeat(db, game.id, seat, player, randomUUID, { color: game.colors[seat], partner: game.partner[seat] }),
            );
          }}
          onClose={close}
        />
      )}
      {editing?.kind === 'notes' && (
        <SeatNotesDialog
          seat={editing.seat}
          detail={bySeat.get(editing.seat)}
          onPick={() => setEditing({ kind: 'seat', seat: editing.seat })}
          onOpenDeck={(deckId) => {
            close();
            router.push(`/decks/${deckId}`);
          }}
          onJournal={(text) => change(() => setSeatJournal(db, game.id, editing.seat, text))}
          onClose={close}
        />
      )}
      {editing?.kind === 'delete' && (
        <Dialog title="Delete game" onClose={close}>
          <DialogText>Delete this game, its notes and its replay? Decks’ records won’t count it any more. This can’t be undone.</DialogText>
          <DialogActions>
            <DialogButton label="Cancel" onPress={close} />
            <DialogButton
              label="Delete game"
              kind="warning"
              onPress={() => {
                close();
                void deleteGame(db, game.id).then(() => router.replace('/games'), (reason: unknown) => setProblem(message(reason)));
              }}
            />
          </DialogActions>
        </Dialog>
      )}
    </Screen>
  );
}

/** A seat's notes, opened by tapping it in the seat grid, with who sat there and their deck. */
function SeatNotesDialog({
  seat,
  detail,
  onPick,
  onOpenDeck,
  onJournal,
  onClose,
}: {
  seat: number;
  detail?: GameSeatDetail;
  onPick: () => void;
  onOpenDeck: (deckId: string) => void;
  onJournal: (text: string) => void;
  onClose: () => void;
}) {
  const db = useDatabase();
  // The cards of the deck this seat played, as its list stood for this game, so the notes link them.
  const revisionId = detail?.deck_revision_id ?? null;
  const { data: cards } = useQuery(async (): Promise<NoteCard[]> => {
    if (!revisionId) return [];
    const entries = await listEntries(db, revisionId);
    const printings = await getCards(
      db,
      entries.map((entry) => entry.printing_id),
    );
    return entries.flatMap((entry) => {
      const card = printings.get(entry.printing_id);
      return card ? [{ key: entry.id, name: card.name, image: card.images[0]?.normal }] : [];
    });
  }, `seat-cards-${revisionId ?? 'none'}`);
  const [peeking, setPeeking] = useState<NoteCard>();
  // The note saves itself as it's typed, when it loses focus, and when the dialog closes.
  const done = onClose;
  return (
    <Dialog title={seatTitle(detail, seat)} onClose={done}>
      {detail ? (
        <LinkedNote
          value={detail.journal ?? ''}
          onSave={(text) => {
            if (text.trim() !== (detail.journal ?? '')) onJournal(text);
          }}
          cards={cards ?? []}
          onOpenCard={(key) => setPeeking(cards?.find((card) => card.key === key))}
          label="Notes"
          placeholder={journalPrompt}
          saveDelay={800}
        />
      ) : (
        <DialogText muted>Nobody chosen for this seat yet.</DialogText>
      )}
      <DialogActions>
        <DialogButton label={detail ? 'Change player' : 'Choose player'} onPress={onPick} />
        {detail?.deck_id && (
          <DialogButton label={`Open deck${detail.revision_number ? ` (v${detail.revision_number})` : ''}`} onPress={() => onOpenDeck(detail.deck_id!)} />
        )}
        <DialogButton label="Done" kind="primary" onPress={done} />
      </DialogActions>
      {peeking && (
        <Dialog title={peeking.name} onClose={() => setPeeking(undefined)} maxWidth={380}>
          {peeking.image ? (
            <Image source={{ uri: peeking.image }} style={styles.peek} contentFit="contain" cachePolicy="memory-disk" accessibilityLabel={`${peeking.name} card image`} />
          ) : (
            <DialogText>{peeking.name}</DialogText>
          )}
          <DialogActions>
            <DialogButton label="Close" onPress={() => setPeeking(undefined)} />
          </DialogActions>
        </Dialog>
      )}
    </Dialog>
  );
}

function PlayedOn({ date, onSave }: { date: string; onSave: (date: string) => Promise<void> }) {
  const [value, setValue] = useState(date);
  return (
    <DateField
      label="Played on"
      value={value}
      onChange={(day) => {
        setValue(day);
        if (day !== date) void onSave(day).then(undefined, () => setValue(date));
      }}
    />
  );
}

const styles = StyleSheet.create({
  peek: { width: '100%', aspectRatio: 488 / 680 },
});
