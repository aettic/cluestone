import { type GameSeatDetail, deleteGame, getCards, getGame, listEntries, setGameSeat, setSeatJournal, updateGame } from '@cluestone/db';
import type { GameEnding } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { useState } from 'react';
import { ClipboardPen, NotebookPen, Trash2 } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { LinkedNote, type NoteCard } from '@/components/linked-note';
import { journalPrompt } from '@/components/games/game-record-dialog';
import { GameBanner, SeatGrid } from '@/components/games/game-log';
import { ResultDialog } from '@/components/games/result-dialog';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { Body, Screen } from '@/components/screen';
import { usePalette } from '@/theme/use-palette';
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
      {seatNumbers.map((seat) => {
        const detail = bySeat.get(seat);
        return detail ? <SeatNotes key={seat} seat={seat} detail={detail} onJournal={(text) => change(() => setSeatJournal(db, game.id, seat, text))} /> : null;
      })}
      {unfinished && <Body muted>This game is still going in the tracker.</Body>}
      {/* On iPhone Duo these are in the side bar; elsewhere they sit side by side, centered. */}
      {!isNativeChrome && (
        <View style={styles.buttons}>
          {!unfinished && <DialogButton label="Change result" icon={NotebookPen} fit onPress={() => setEditing({ kind: 'result' })} />}
          <DialogButton label="Delete game" icon={Trash2} kind="warning" fit onPress={() => setEditing({ kind: 'delete' })} />
        </View>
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

/** The cards of the deck a seat played, as its list stood for this game, so notes can link them. */
function useSeatCards(revisionId: string | null) {
  const db = useDatabase();
  const { data } = useQuery(async (): Promise<NoteCard[]> => {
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
  return data;
}

/** A card named in a note, shown large. */
function CardPeek({ card, onClose }: { card?: NoteCard; onClose: () => void }) {
  if (!card) return null;
  return (
    <Dialog title={card.name} onClose={onClose} maxWidth={380}>
      {card.image ? (
        <Image source={{ uri: card.image }} style={styles.peek} contentFit="contain" cachePolicy="memory-disk" accessibilityLabel={`${card.name} card image`} />
      ) : (
        <DialogText>{card.name}</DialogText>
      )}
      <DialogActions>
        <DialogButton label="Close" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

/** One seat's notes at the bottom of the game, for every seated player (an empty one is a box to add a note); they edit in place, saving as typed. */
function SeatNotes({ seat, detail, onJournal }: { seat: number; detail: GameSeatDetail; onJournal: (text: string) => void }) {
  const colors = usePalette();
  const cards = useSeatCards(detail.deck_revision_id ?? null);
  const [peeking, setPeeking] = useState<NoteCard>();
  return (
    <View style={styles.notes}>
      <Text style={[styles.notesTitle, { color: colors.text }]}>{seatTitle(detail, seat)}</Text>
      <LinkedNote
        value={detail.journal ?? ''}
        onSave={(text) => {
          if (text.trim() !== (detail.journal ?? '')) onJournal(text);
        }}
        cards={cards ?? []}
        onOpenCard={(key) => setPeeking(cards?.find((card) => card.key === key))}
        label={`Notes for ${seatTitle(detail, seat)}`}
        placeholder={journalPrompt}
        saveDelay={800}
      />
      <CardPeek card={peeking} onClose={() => setPeeking(undefined)} />
    </View>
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
  const cards = useSeatCards(detail?.deck_revision_id ?? null);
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
      <CardPeek card={peeking} onClose={() => setPeeking(undefined)} />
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
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  notes: { gap: 6 },
  notesTitle: { fontSize: 17, fontWeight: '700' },
  peek: { width: '100%', aspectRatio: 488 / 680 },
});
