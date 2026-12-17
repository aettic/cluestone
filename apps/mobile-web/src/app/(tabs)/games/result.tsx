import { getGame, updateGame } from '@cluestone/db';
import type { GameEnding } from '@cluestone/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/games/chip';
import { LogSeats } from '@/components/games/log-seats';
import { Body, Card, Screen } from '@/components/screen';
import { useToolbarActions } from '@/components/toolbar-actions';
import { useDatabase } from '@/data/database';
import { loadSeatArt } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { describeError } from '@/components/error-details';
import { seatColorValues, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * Change result, a page of its own on iPhone Duo: the game's seats as in Log game (tap a seat to
 * make its player the winner), Draw and Abandoned below. Back and Done are in the side bar.
 */
export default function ChangeResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const { data } = useQuery(async () => {
    const game = await getGame(db, id);
    return game ? { game, art: await loadSeatArt(db, [game]) } : null;
  }, `result:${id}`);
  const [picked, setPicked] = useState<GameEnding | null>();
  const [problem, setProblem] = useState<string>();
  const game = data?.game;
  const current: GameEnding | undefined =
    game?.status === 'completed' && game.winner_seat !== null
      ? { kind: 'win', seat: game.winner_seat }
      : game?.status === 'drawn'
        ? { kind: 'draw' }
        : game?.status === 'abandoned'
          ? { kind: 'abandon' }
          : undefined;
  const ending = picked === undefined ? current : (picked ?? undefined);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/games'));
  const done = async () => {
    if (!ending) return;
    try {
      await updateGame(db, id, { ending });
      back();
    } catch (reason) {
      setProblem(describeError(reason));
    }
  };
  useToolbarActions(
    [{ key: 'done', label: 'Done', Icon: Check, sfSymbol: 'checkmark', primary: true, disabled: !ending, onPress: () => void done() }],
    `${!!ending} ${ending?.kind} ${ending?.kind === 'win' ? ending.seat : ''}`,
  );

  const seatCount = game ? (game.seat_count ?? game.final?.life.length ?? 4) : 0;
  const seats = Array.from({ length: seatCount }, (_, seat) => {
    const detail = game?.seats.find((entry) => entry.seat === seat);
    return {
      player: detail?.player_name ?? `Seat ${seat + 1}`,
      deck: detail?.deck_name ?? undefined,
      art: detail?.cover_printing_id ? data?.art.get(detail.cover_printing_id) : undefined,
      color: seatColorValues[game?.colors[seat] ?? 'red'],
    };
  });

  return (
    <Screen title="Change result" back={{ label: 'Back', onPress: back }}>
      {game === null && <Body muted>This game was deleted.</Body>}
      {game && (
        <Card>
          <Text style={[styles.hint, { color: colors.textMuted }]}>Tap the winner. Everyone else lost.</Text>
          <LogSeats seats={seats} ending={ending} onEnding={setPicked} />
          <View style={styles.other}>
            <Chip label="Draw" selected={ending?.kind === 'draw'} onPress={() => setPicked(ending?.kind === 'draw' ? null : { kind: 'draw' })} />
            <Chip label="Abandoned" selected={ending?.kind === 'abandon'} onPress={() => setPicked(ending?.kind === 'abandon' ? null : { kind: 'abandon' })} />
          </View>
          <Text style={[styles.hint, { color: colors.textMuted }]}>Draws and abandoned games don’t count toward win rate.</Text>
        </Card>
      )}
      {problem && <Body muted>{problem}</Body>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 14 },
  other: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
