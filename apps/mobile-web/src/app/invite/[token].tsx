import { useLocalSearchParams } from 'expo-router';

import { AcceptInvite } from '@/components/players/accept-invite';
import { Body, Screen } from '@/components/screen';
import { inviteToken } from '@/sync/invites';

/** The page an invite link opens: https://…/invite/<secret> on the web, cluestone://invite/<secret> in the app. */
export default function InviteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const secret = inviteToken(String(token ?? ''));
  return (
    <Screen title="Invite" showTitle={false}>
      {secret ? <AcceptInvite token={secret} /> : <Body muted>This invite link isn’t valid. Ask your friend to send a new one.</Body>}
    </Screen>
  );
}
