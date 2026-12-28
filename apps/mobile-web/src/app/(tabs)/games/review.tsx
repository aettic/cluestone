import { useRouter } from 'expo-router';

import { ReviewGames } from '@/components/games/pending-games';
import { Screen } from '@/components/screen';

/** Games friends logged with you, waiting for your approval, and the decks they saved for you. */
export default function ReviewScreen() {
  const router = useRouter();
  return (
    <Screen title="Review" showTitle={false} back={{ label: 'Back to games', onPress: () => (router.canGoBack() ? router.back() : router.replace('/games')) }}>
      <ReviewGames />
    </Screen>
  );
}
