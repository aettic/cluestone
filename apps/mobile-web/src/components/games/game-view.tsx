import { type GameSeatDetail, deleteGame, getCards, getGame, listEntries, setGameSeat, setSeatJournal, updateGame } from '@cluestone/db';
import type { GameEnding } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { type ReactNode, useState } from 'react';
import { ChevronLeft, ClipboardPen, NotebookPen, Trash2 } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { ConfirmDialog, Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { LinkedNote, type NoteCard } from '@/components/linked-note';
import { journalPrompt } from '@/components/games/game-record-dialog';
import { GameBanner, SeatGrid } from '@/components/games/game-log';
import { ResultDialog } from '@/components/games/result-dialog';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { Body, Screen } from '@/components/screen';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { type ToolbarAction, useToolbarActions, useToolbarBack } from '@/components/toolbar-actions';
import { isNativeChrome } from '@/components/use-small-screen';
import { describeLength, formatPlayedOn, loadSeatArt, seatTitle } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { describeError } from '@/components/error-details';

type Editing = { kind: 'result' } | { kind: 'seat'; seat: number } | { kind: 'notes'; seat: number } | { kind: 'delete' };

const message = (reason: unknown) => describeError(reason);

/**
 * One game: its result, who played which deck, each player's notes, and a
 * turn-by-turn replay for games tracked in the app. The result, date, players
 * and notes can all be corrected here. A page of its own, or, `beside` the
 * Games timeline, the content of the pane next to it, which then holds the
 * game's buttons itself: they stay with the pane they affect.
 */
export function GameView({
  id,
  beside = false,
  version = 0,
  onClose,
  onChanged,
  onDeleted,
}: {
  id: string;
  beside?: boolean;
  /** Changes when the game was changed elsewhere on the page, to load it again. */
  version?: number;
  onClose: () => void;
  /** After the game's result, date, players or notes change. */
  onChanged?: () => void;
  onDeleted: () => void;
}) {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const { data: game, error, reload } = useQuery(() => getGame(db, id), `${id} ${version}`);
  const { data: seatArt } = useQuery(async () => (game ? loadSeatArt(db, [game]) : new Map<string, string>()), `${id} ${game?.seats.map((seat) => seat.cover_printing_id).join(',') ?? ''}`);
  const [editing, setEditing] = useState<Editing>();
  const [problem, setProblem] = useState<string>();
  const close = () => setEditing(undefined);
  const change = (task: () => Promise<void>) =>
    task().then(
      () => {
        setProblem(undefined);
        reload();
        onChanged?.();
      },
      (reason: unknown) => setProblem(message(reason)),
    );
  // iOS has a page for it, as when swiping a game in the list.
  const changeResult = () => (isNativeChrome ? router.push(`/games/result?id=${id}`) : setEditing({ kind: 'result' }));
  // On iPhone Duo Change result and Delete are buttons in the side bar, under Back.
  const finished = !!game && game.status !== 'in_progress' && game.status !== 'paused';
  // Back is where every page has it: in the system's bar on iOS (iPhone Duo's side strip), else before the title.
  const backLabel = beside ? 'Back to stats' : 'Back to Games';
  useToolbarBack(isNativeChrome && beside ? { label: backLabel, onPress: onClose } : undefined);
  const toolbar = !beside && (
    <GameToolbar
      name={`${!!game} ${finished}`}
      actions={
        isNativeChrome && game
          ? [
              ...(finished
                ? [{ key: 'result', label: 'Change result', Icon: ClipboardPen, sfSymbol: 'pencil.and.list.clipboard' as const, onPress: changeResult }]
                : []),
              { key: 'delete', label: 'Delete game', Icon: Trash2, sfSymbol: 'trash', destructive: true, onPress: () => setEditing({ kind: 'delete' }) },
            ]
          : []
      }
    />
  );
  const frame = (title: string, children: ReactNode) =>
    beside ? (
      <View style={styles.pane}>
        <View style={styles.paneHeader}>
          {!isNativeChrome && (
            <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onClose} hitSlop={8}>
              <ChevronLeft size={26} color={colors.text} />
            </Pressable>
          )}
          <Text accessibilityRole="header" style={[styles.paneTitle, { color: colors.text }]}>
            {title}
          </Text>
        </View>
        {children}
      </View>
    ) : (
      <Screen title={title} back={{ label: backLabel, onPress: onClose }}>
        {toolbar}
        {children}
      </Screen>
    );

  if (error) {
    return frame('Game', <Body muted>Couldn’t load this game: {error}</Body>);
  }
  if (game === null) {
    return frame(
      'Game',
      <>
        <Body muted>This game was deleted.</Body>
        <DialogActions>
          <DialogButton label={backLabel} onPress={onDeleted} />
        </DialogActions>
      </>,
    );
  }
  if (!game) return frame('Game', null);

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

  return frame(
    formatPlayedOn(game.played_on),
    <>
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
      {/* On a page of its own on iOS these are in the system's bar; elsewhere they sit side by side, centered. */}
      {(!isNativeChrome || beside) && (
        <View style={styles.buttons}>
          {!unfinished && <DialogButton label="Change result" icon={NotebookPen} fit onPress={changeResult} />}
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
        <ConfirmDialog
          title="Delete game"
          message="Delete this game, its notes and its replay? Decks’ records won’t count it any more. This can’t be undone."
          confirmLabel="Delete game"
          onConfirm={() => {
            close();
            void deleteGame(db, game.id).then(onDeleted, (reason: unknown) => setProblem(message(reason)));
          }}
          onClose={close}
        />
      )}
    </>,
  );
}

/** The page's buttons in the toolbar. A component, so that beside the timeline nothing takes the place of the Games page's own. */
function GameToolbar({ actions, name }: { actions: readonly ToolbarAction[]; name: string }) {
  useToolbarActions(actions, name);
  return null;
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
  pane: { gap: spacing.md, width: '100%', maxWidth: 860, alignSelf: 'center' },
  paneHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  paneTitle: { flex: 1, fontSize: 24, fontWeight: '700' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  notes: { gap: 6 },
  notesTitle: { fontSize: 17, fontWeight: '700' },
  peek: { width: '100%', aspectRatio: 488 / 680 },
});
