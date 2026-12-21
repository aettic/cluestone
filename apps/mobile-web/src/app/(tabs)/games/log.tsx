import { type SeatPlayer, logGame, today } from '@cluestone/db';
import { type GameEnding, seatCounts } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { Chip } from '@/components/games/chip';
import { journalPrompt } from '@/components/games/game-record-dialog';
import { DateField } from '@/components/date-field';
import { type LogSeat, LogSeats } from '@/components/games/log-seats';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { Body, Card, Screen } from '@/components/screen';
import { saveAction, useToolbarActions } from '@/components/toolbar-actions';
import { isNativeChrome } from '@/components/use-small-screen';
import { SelectField } from '@/components/select-field';
import { TextField } from '@/components/text-field';
import { type TableOptions, loadTableOptions } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

const message = (reason: unknown) => describeError(reason);

/** Who sits at a seat being logged: their name, their deck and its art. */
function describeSeat(options: TableOptions | undefined, player: SeatPlayer | null | undefined, seat: number): LogSeat {
  const fallback = `Player ${seat + 1}`;
  if (!player || !options) return { player: fallback };
  const profile = [options.self, ...options.friends].find((entry) => entry.id === player.profileId);
  const deckId = player.deckId ?? player.opponentDeckId ?? undefined;
  const deck = player.deckId
    ? options.decks.find((entry) => entry.id === player.deckId)?.name
    : player.opponentDeckId
      ? options.opponentDecks.find((entry) => entry.id === player.opponentDeckId)?.name
      : undefined;
  return { player: profile?.display_name ?? fallback, deck, art: deckId ? options.art.get(deckId) : undefined };
}

/**
 * Log game: record a game played without the tracker. From a deck's menu,
 * your seat starts with that deck.
 */
export default function LogGameScreen() {
  const { deck } = useLocalSearchParams<{ deck?: string }>();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const { data: options, reload } = useQuery(() => loadTableOptions(db), 'table-options');
  const [playedOn, setPlayedOn] = useState(() => today());
  const [seatCount, setSeatCount] = useState(4);
  const [chosenSeats, setSeats] = useState<(SeatPlayer | null)[]>();
  const [ending, setEnding] = useState<GameEnding | undefined>();
  const [journal, setJournal] = useState('');
  const [picking, setPicking] = useState<number>();
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);

  // From a deck's menu: you, with that deck, in the first seat, until seats are chosen.
  const seats = chosenSeats ?? (deck && options ? [{ profileId: options.self.id, deckId: deck }] : []);

  const seatInfo = Array.from({ length: seatCount }, (_, seat) => describeSeat(options, seats[seat], seat));
  const yours = Array.from({ length: seatCount }, (_, seat) => seat).filter((seat) => seats[seat]?.profileId === options?.self.id);

  const save = async () => {
    if (!ending) return;
    setSaving(true);
    try {
      const id = await logGame(
        db,
        {
          playedOn: playedOn.trim(),
          seatCount,
          ending,
          seats: seats.slice(0, seatCount),
          journals: Object.fromEntries(yours.map((seat) => [seat, journal])),
        },
        { newId: randomUUID },
      );
      router.replace(`/games/${id}`);
    } catch (reason) {
      setProblem(message(reason));
      setSaving(false);
    }
  };

  const cancel = () => (router.canGoBack() ? router.back() : router.replace('/games'));
  // On iPhone Duo Back (cancel) and a teal Save check are buttons in the side bar.
  useToolbarActions(isNativeChrome ? [saveAction(() => void save(), !ending || saving, 'Save game')] : [], `${!!ending} ${saving}`);

  return (
    <Screen title="Log game" back={isNativeChrome ? { label: 'Cancel', onPress: cancel } : undefined}>
      <Body muted>For a game played without the tracker. Choose who played which deck, and the result.</Body>
      {/* Above the seats, so the open Players list covers them on every platform. */}
      <View style={styles.raised}>
        <Card>
          <View style={styles.top}>
            <DateField label="Played on" value={playedOn} onChange={setPlayedOn} />
            <SelectField
              label="Players"
              value={seatCount}
              options={seatCounts.map((count) => ({ value: count, label: `${count} players` }))}
              onChange={(count) => {
                setSeatCount(count);
                if (ending?.kind === 'win' && ending.seat >= count) setEnding(undefined);
              }}
            />
          </View>
        </Card>
      </View>
      <Card>
        <Text style={[styles.hint, { color: colors.textMuted }]}>Tap a seat to choose who played it. Check the box to indicate the winner.</Text>
        <LogSeats seats={seatInfo} ending={ending} onChoose={setPicking} onEnding={setEnding} />
        <View style={styles.otherEndings}>
          <Chip label="Draw" selected={ending?.kind === 'draw'} onPress={() => setEnding(ending?.kind === 'draw' ? undefined : { kind: 'draw' })} />
          <Chip
            label="Abandoned"
            selected={ending?.kind === 'abandon'}
            onPress={() => setEnding(ending?.kind === 'abandon' ? undefined : { kind: 'abandon' })}
          />
          <Text style={[styles.hint, styles.flex, { color: colors.textMuted }]}>Draws and abandoned games don’t count toward win rate.</Text>
        </View>
      </Card>
      {yours.length > 0 && (
        <Card>
          <TextField
            label="Your notes"
            placeholder={journalPrompt}
            multiline
            numberOfLines={4}
            style={styles.journal}
            value={journal}
            onChangeText={setJournal}
          />
        </Card>
      )}
      {problem && <Body muted>{problem}</Body>}
      {!isNativeChrome && (
        <DialogActions>
          <DialogButton label="Cancel" onPress={cancel} />
          <DialogButton label="Save game" kind="primary" disabled={!ending || saving} onPress={() => void save()} />
        </DialogActions>
      )}

      {picking !== undefined && (
        <SeatPlayerDialog
          title={`Seat ${picking + 1}`}
          current={seats[picking]}
          onChoose={(player) => {
            const next = Array.from({ length: Math.max(seats.length, picking + 1) }, (_, seat) => seats[seat] ?? null);
            next[picking] = player;
            setSeats(next);
            setPicking(undefined);
            // A friend or deck added while choosing needs its name here too.
            reload();
          }}
          onClose={() => setPicking(undefined)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // The date and the number of players side by side; the open drop-down sits above the seats.
  top: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, zIndex: 10 },
  raised: { zIndex: 10 },
  hint: { fontSize: 14 },
  flex: { flex: 1, minWidth: 180 },
  otherEndings: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  journal: { minHeight: 96, textAlignVertical: 'top' },
});
