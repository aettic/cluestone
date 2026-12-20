import { type GameSeatDetail, deleteGame, getCards, getGame, listEntries, setGameSeat, setSeatJournal, updateGame } from '@cluestone/db';
import type { GameEnding } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { useState } from 'react';
import { ClipboardPen, Trash2, Trophy } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { Chip } from '@/components/games/chip';
import { LinkedNote, type NoteCard } from '@/components/linked-note';
import { journalPrompt } from '@/components/games/game-record-dialog';
import { Replay } from '@/components/games/replay';
import { ResultBar } from '@/components/games/result-bar';
import { ResultDialog } from '@/components/games/result-dialog';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { Body, Card, Screen } from '@/components/screen';
import { useToolbarActions } from '@/components/toolbar-actions';
import { isNativeChrome } from '@/components/use-small-screen';
import { describeLength, formatPlayedOn, seatTitle, winColor } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

type Editing = { kind: 'result' } | { kind: 'seat'; seat: number } | { kind: 'delete' };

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
  const colors = usePalette();
  const { data: game, error, reload } = useQuery(() => getGame(db, id), id);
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
      <Card>
        <ResultBar
          status={game.status}
          winnerSeat={game.winner_seat}
          seatCount={seatCount}
          life={game.final?.life}
          seats={game.seats}
          colors={game.colors}
          onPickSeat={(seat) => setEditing({ kind: 'seat', seat })}
        />
        <Body muted>{[game.status === 'completed' && game.winner_seat === null ? 'Winner not recorded' : undefined, describeLength(game), game.snapshots.length === 0 ? 'Logged by hand' : 'Played with the tracker'].filter(Boolean).join(' · ')}</Body>
        {unfinished ? (
          <Body muted>This game is still going in the tracker.</Body>
        ) : isNativeChrome ? null : (
          <DialogActions>
            <DialogButton label="Change result" onPress={() => setEditing({ kind: 'result' })} />
          </DialogActions>
        )}
        <PlayedOn date={game.played_on} onSave={(date) => change(() => updateGame(db, game.id, { playedOn: date }))} />
      </Card>

      <Card>
        <Text style={[styles.heading, { color: colors.text }]}>Players</Text>
        {seatNumbers.map((seat) => (
          <SeatRow
            key={seat}
            seat={seat}
            detail={bySeat.get(seat)}
            color={seatColorValues[game.colors[seat] ?? 'red']}
            won={game.status === 'completed' && game.winner_seat === seat}
            onPick={() => setEditing({ kind: 'seat', seat })}
            onOpenDeck={(deckId) => router.push(`/decks/${deckId}`)}
            onJournal={(text) => change(() => setSeatJournal(db, game.id, seat, text))}
          />
        ))}
      </Card>

      {game.snapshots.length > 0 && (
        <Card>
          <Text style={[styles.heading, { color: colors.text }]}>Replay</Text>
          <Replay game={game} />
        </Card>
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

function SeatRow({
  seat,
  detail,
  color,
  won,
  onPick,
  onOpenDeck,
  onJournal,
}: {
  seat: number;
  detail?: GameSeatDetail;
  color: string;
  won: boolean;
  onPick: () => void;
  onOpenDeck: (deckId: string) => void;
  onJournal: (text: string) => void;
}) {
  const colors = usePalette();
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
  const notesLabel = detail ? (detail.player_kind === 'self' ? 'Your notes' : `${detail.player_name}’s notes`) : '';
  // Other players' notes stay folded away until there's something in them.
  const [writing, setWriting] = useState(false);
  const showNotes = detail && (detail.player_kind === 'self' || detail.journal || writing);
  return (
    <View style={styles.seat}>
      <View style={styles.seatLine}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Chip label={seatTitle(detail, seat)} icon={won ? Trophy : undefined} accessibilityLabel={`Change seat ${seat + 1}`} onPress={onPick} />
        {detail?.deck_id && (
          <Chip label={`Open deck${detail.revision_number ? ` (v${detail.revision_number})` : ''}`} onPress={() => onOpenDeck(detail.deck_id!)} />
        )}
        {detail && !showNotes && <Chip label="Add notes" onPress={() => setWriting(true)} />}
        {won && <Text style={{ color: winColor, fontWeight: '700' }}>Winner</Text>}
      </View>
      {detail && showNotes && (
        <View style={styles.notes}>
          <Text style={[styles.notesLabel, { color: colors.textMuted }]}>{notesLabel}</Text>
          <LinkedNote
            value={detail.journal ?? ''}
            onSave={(text) => {
              if (text.trim() !== (detail.journal ?? '')) onJournal(text);
            }}
            cards={cards ?? []}
            onOpenCard={(key) => setPeeking(cards?.find((card) => card.key === key))}
            label={notesLabel}
            placeholder={journalPrompt}
            autoFocus={writing}
          />
        </View>
      )}
      {peeking && (
        <Dialog title={peeking.name} onClose={() => setPeeking(undefined)} maxWidth={380}>
          {peeking.image ? (
            <Image source={{ uri: peeking.image }} style={styles.peek} contentFit="contain" cachePolicy="disk" accessibilityLabel={`${peeking.name} card image`} />
          ) : (
            <DialogText>{peeking.name}</DialogText>
          )}
          <DialogActions>
            <DialogButton label="Close" onPress={() => setPeeking(undefined)} />
          </DialogActions>
        </Dialog>
      )}
      {!detail && <Text style={{ color: colors.textMuted }}>Nobody chosen. Tap the seat to add who played and their deck.</Text>}
    </View>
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
  heading: { fontSize: 18, fontWeight: '700' },
  seat: { gap: spacing.sm, paddingVertical: spacing.xs },
  seatLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  dot: { width: 14, height: 14, borderRadius: 7 },
  notes: { gap: spacing.xs },
  notesLabel: { fontSize: 14, fontWeight: '600' },
  peek: { width: '100%', aspectRatio: 488 / 680 },
});
