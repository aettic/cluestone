import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';

import { GameView } from '@/components/games/game-view';
import { besideFrom } from '@/components/use-small-screen';

/**
 * A game on a page of its own. Opened from the Games timeline (`from=games`), it moves in beside the
 * timeline when the window gets wide enough for both, as when iPhone Duo is unfolded.
 */
export default function GameScreen() {
  const { id, from, deck } = useLocalSearchParams<{ id: string; from?: string; deck?: string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const beside = from === 'games' && width >= besideFrom;
  useEffect(() => {
    if (beside && focused) router.dismissTo({ pathname: '/games', params: { game: id, ...(deck ? { deck } : {}) } });
  }, [beside, focused, router, id, deck]);
  return <GameView id={id} onClose={() => (router.canGoBack() ? router.back() : router.replace('/games'))} onDeleted={() => router.replace('/games')} />;
}
