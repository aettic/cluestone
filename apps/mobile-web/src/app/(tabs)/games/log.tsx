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
import { ResultChoices } from '@/components/games/result-dialog';
import { SeatPlayerDialog } from '@/components/games/seat-player-dialog';
import { Body, Card, Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { type TableOptions, loadTableOptions } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { defaultSeatColorValue, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const message = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/** "Sam · Elves" for a seat being logged. */
function describePlayer(options: TableOptions | undefined, player: SeatPlayer | null | undefined, seat: number): string {
  if (!player || !options) return `Seat ${seat + 1}`;
  const profile = [options.self, ...options.friends].find((entry) => entry.id === player.profileId);
  const deck = player.deckId
    ? options.decks.find((entry) => entry.id === player.deckId)?.name
    : player.opponentDeckId
      ? options.opponentDecks.find((entry) => entry.id === player.opponentDeckId)?.name
      : undefined;
  return [profile?.display_name ?? `Seat ${seat + 1}`, deck].filter(Boolean).join(' · ');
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
  const [ending, setEnding] = useState<GameEnding>();
  const [journal, setJournal] = useState('');
  const [picking, setPicking] = useState<number>();
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);

  // From a deck's menu: you, with that deck, in the first seat, until seats are chosen.
  const seats = chosenSeats ?? (deck && options ? [{ profileId: options.self.id, deckId: deck }] : []);

  const names = Array.from({ length: seatCount }, (_, seat) => describePlayer(options, seats[seat], seat));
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

  return (
    <Screen title="Log game">
      <Body muted>For a game played without the tracker. Choose who played which deck, and the result.</Body>
      <Card>
        <DateField label="Played on" value={playedOn} onChange={setPlayedOn} />
        <Text style={[styles.label, { color: colors.textMuted }]}>Number of players</Text>
        <View style={styles.wrap}>
          {seatCounts.map((count) => (
            <Chip
              key={count}
              label={String(count)}
              accessibilityLabel={`${count} players`}
              selected={seatCount === count}
              onPress={() => {
                setSeatCount(count);
                if (ending?.kind === 'win' && ending.seat >= count) setEnding(undefined);
              }}
            />
          ))}
        </View>
      </Card>
      <Card>
        <Text style={[styles.heading, { color: colors.text }]}>Players</Text>
        {names.map((name, seat) => (
          <View key={seat} style={styles.seat}>
            <View style={[styles.dot, { backgroundColor: defaultSeatColorValue(seat) }]} />
            <Chip label={name} accessibilityLabel={`Choose the player and deck for seat ${seat + 1}`} onPress={() => setPicking(seat)} />
          </View>
        ))}
      </Card>
      <Card>
        <Text style={[styles.heading, { color: colors.text }]}>Result</Text>
        <ResultChoices names={names} ending={ending} onChange={setEnding} />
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
      <DialogActions>
        <DialogButton label="Cancel" onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} />
        <DialogButton label="Save game" kind="primary" disabled={!ending || saving} onPress={() => void save()} />
      </DialogActions>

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
  label: { fontSize: 14, fontWeight: '600' },
  heading: { fontSize: 18, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  seat: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 14, height: 14, borderRadius: 7 },
  journal: { minHeight: 96, textAlignVertical: 'top' },
});
