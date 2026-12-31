import { useLocalSearchParams } from 'expo-router';

import { SharedDeckView } from '@/components/deck/shared-deck';
import { Body, Screen } from '@/components/screen';
import { deckShareToken } from '@/sync/deck-share';

/** The page a deck's share link opens: https://cluestone.app/deck/<secret>. The deck page, read-only, no sign-in needed. */
export default function SharedDeckScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const secret = deckShareToken(String(token ?? ''));
  if (secret) return <SharedDeckView token={secret} />;
  return (
    <Screen title="Shared deck" showTitle={false}>
      <Body muted>This link isn’t valid. Ask whoever sent it for a new one.</Body>
    </Screen>
  );
}
