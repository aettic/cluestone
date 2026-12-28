import { listFriends, type ProfileRow } from '@cluestone/db';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { DialogButton } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import { Body, Card } from '@/components/screen';
import { SelectField } from '@/components/select-field';
import { SyncCard } from '@/components/sync/sync-card';
import { useDatabase, useDatabaseConnection } from '@/data/database';
import { acceptInvite, type InviteAccepted, type InvitePreview, previewInvite } from '@/sync/invites';
import { getSupabase } from '@/sync/supabase';
import { useSync } from '@/sync/sync-provider';
import { useSession } from '@/sync/use-session';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const pendingKey = 'pending_invite';

/** Remembers an invite while the person signs in (the web's Apple and Google sign-in leave the page and come back to the start). */
export async function readPendingInvite(sql: ReturnType<typeof useDatabaseConnection>['sql']): Promise<string | undefined> {
  return (await sql.getFirstAsync<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [pendingKey]))?.value;
}

export async function clearPendingInvite(sql: ReturnType<typeof useDatabaseConnection>['sql']): Promise<void> {
  await sql.runAsync('DELETE FROM sync_state WHERE key = ?', [pendingKey]);
}

async function rememberInvite(sql: ReturnType<typeof useDatabaseConnection>['sql'], token: string): Promise<void> {
  await sql.runAsync('INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [pendingKey, token]);
}

/**
 * What a friend sees when they open an invite link: who invited them, then sign in (if needed) and accept.
 * Accepting connects the two accounts as friends; the games the inviter logged with them then wait for
 * their approval. If they already have a friend entry for the inviter, they can connect that one instead of
 * adding a new one.
 */
export function AcceptInvite({ token }: { token: string }) {
  const { sql } = useDatabaseConnection();
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const session = useSession();
  const { phase, syncNow } = useSync();
  const [preview, setPreview] = useState<InvitePreview>();
  const [friends, setFriends] = useState<ProfileRow[]>([]);
  const [existing, setExisting] = useState('');
  const [accepted, setAccepted] = useState<InviteAccepted>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    previewInvite(getSupabase(), token).then(
      (found) => active && setPreview(found),
      (reason: unknown) => active && setProblem(describeError(reason)),
    );
    return () => {
      active = false;
    };
  }, [token]);
  useEffect(() => {
    if (session === null) void rememberInvite(sql, token);
    if (session) void clearPendingInvite(sql);
  }, [session, sql, token]);
  useEffect(() => {
    void listFriends(db).then((list) => setFriends(list.filter((friend) => !friend.linked_account_id)));
  }, [db, phase]);

  const accept = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      setAccepted(await acceptInvite(getSupabase(), token, existing || undefined));
      void syncNow();
    } catch (reason) {
      // The first answer may have been lost: if the link is already yours, you're connected.
      const again = await previewInvite(getSupabase(), token).catch(() => undefined);
      if (again?.status === 'accepted') {
        setPreview(again);
        void syncNow();
      } else {
        setProblem(describeError(reason));
      }
    } finally {
      setBusy(false);
    }
  };

  const connectedName = accepted?.inviterName ?? (preview?.status === 'accepted' ? preview.inviterName : undefined);
  if (connectedName) {
    return (
      <Card>
        <Body>You and {connectedName} are connected.</Body>
        <Body muted>
          {connectedName} and their decks are now a friend in your account. Games they logged with you will appear in a moment, and
          wait for your approval before they count in your history. They’ll also have saved decks for you: match them to your own so those games count for
          your decks.
        </Body>
        <View style={styles.actions}>
          <DialogButton label="Review games and decks" kind="primary" onPress={() => router.replace('/games/review' as never)} />
          <DialogButton label="Done" onPress={() => router.replace('/')} />
        </View>
      </Card>
    );
  }
  if (!preview) return problem ? <Body muted>{problem}</Body> : <ActivityIndicator />;
  if (preview.status !== 'ok') {
    const why = {
      accepted: '',
      used: 'This invite was already used. Ask your friend to send a new one.',
      expired: 'This invite has expired (they last 7 days). Ask your friend to send a new one.',
      unknown: 'This invite link isn’t valid. Ask your friend to send a new one.',
    }[preview.status];
    return <Body muted>{why}</Body>;
  }
  return (
    <View style={styles.page}>
      <Card>
        <Text style={[styles.title, { color: colors.text }]}>{preview.inviterName} invited you to Cluestone</Text>
        <Body muted>
          Connect as friends to share games. {preview.inviterName} has logged{' '}
          {preview.games === 0 ? 'no games' : `${preview.games} game${preview.games === 1 ? '' : 's'}`} with you
          {preview.games === 0 ? ' yet' : ': you choose which ones count in your history'}. Nothing is added to your history without your approval.
        </Body>
      </Card>
      {session === null && (
        <>
          <Body>Sign in to accept. Your account keeps your decks and games in sync across your devices.</Body>
          <SyncCard />
        </>
      )}
      {session && phase !== 'on' && phase !== 'off' && <Body muted>Setting up sync…</Body>}
      {session && (phase === 'on' || phase === 'off') && (
        <>
          {friends.length > 0 && (
            <SelectField
              label={`Is ${preview.inviterName} already one of your friends?`}
              value={existing}
              options={[{ value: '', label: `No, add ${preview.inviterName} as a new friend` }, ...friends.map((friend) => ({ value: friend.id, label: `Yes, ${friend.display_name}` }))]}
              onChange={setExisting}
            />
          )}
          {problem && <Body muted>{problem}</Body>}
          <DialogButton label="Accept" kind="primary" fit disabled={busy} onPress={() => void accept()} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.md },
  title: { fontSize: 22, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
