import { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { Body, Card } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/colors';
import { cleanCode, describeSignInError, isEmailAddress, maxCodeLength, minCodeLength, resendSeconds } from '@/sync/email-code';
import { getSupabase } from '@/sync/supabase';
import { useSync } from '@/sync/sync-provider';
import { useSession } from '@/sync/use-session';

/**
 * Settings › Sync. Sign-in is optional and only needed to sync: you type your
 * email, get a code by email, and type it in. There are no passwords.
 * (Apple and Google sign-in, and the syncing itself, come in later steps.)
 */
export function SyncCard() {
  const session = useSession();
  // Starts over when the person signs in or out, so a cancelled or ended session doesn't keep an old code form.
  return <SyncCardContent key={session?.user.id ?? 'signed-out'} />;
}

function SyncCardContent() {
  const supabase = getSupabase();
  const session = useSession();
  const sync = useSync();
  const [askingSignOut, setAskingSignOut] = useState(false);
  const [email, setEmail] = useState('');
  // The address a code was sent to, once it has been.
  const [sentTo, setSentTo] = useState<string>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (resendAt <= now) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [resendAt, now]);

  if (!supabase) {
    return (
      <Card>
        <Body>Sync</Body>
        <Body muted>This build isn&apos;t connected to a sync server, so everything stays on this device.</Body>
      </Card>
    );
  }
  if (session === undefined) return null;

  if (session) {
    const signOut = async (choice: 'keep' | 'remove') => {
      setBusy(true);
      try {
        await sync.signOut(choice);
      } finally {
        setBusy(false);
        setAskingSignOut(false);
        setSentTo(undefined);
        setCode('');
        setEmail('');
      }
    };
    if (askingSignOut) {
      return (
        <Card>
          <Body>Sign out of {session.user.email}?</Body>
          <Body muted>
            Everything stays safe in your account. Choose what to do with the copy on this device.
            {sync.status.pending > 0
              ? ` ${sync.status.pending} recent changes haven't reached your account yet: stay online for a moment first, or they won't be saved.`
              : ''}
          </Body>
          <DialogActions>
            <DialogButton label="Keep a copy here" kind="primary" disabled={busy} onPress={() => signOut('keep')} />
            <DialogButton label="Remove from this device" disabled={busy} onPress={() => signOut('remove')} />
            <DialogButton label="Cancel" disabled={busy} onPress={() => setAskingSignOut(false)} />
          </DialogActions>
        </Card>
      );
    }
    return (
      <Card>
        <Body>Signed in as {session.user.email}</Body>
        <Body muted>{describeSync(sync)}</Body>
        {sync.notice ? (
          <>
            <Body muted>Merged this device into your account: {sync.notice}</Body>
            <DialogActions>
              <DialogButton label="OK" onPress={sync.dismissNotice} />
            </DialogActions>
          </>
        ) : null}
        {sync.status.refused > 0 ? (
          <Body muted>
            {sync.status.refused} {sync.status.refused === 1 ? 'change was' : 'changes were'} refused by the server and not saved to your account.
          </Body>
        ) : null}
        <DialogActions>
          {sync.phase === 'error' ? <DialogButton label="Try again" kind="primary" onPress={sync.retry} /> : null}
          <DialogButton label="Sign out" disabled={busy} onPress={() => setAskingSignOut(true)} />
        </DialogActions>
      </Card>
    );
  }

  const send = async (address: string) => {
    setProblem(undefined);
    if (!isEmailAddress(address)) {
      setProblem('Type your email address, like name@example.com.');
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: address.trim(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) {
      setProblem(describeSignInError(error, 'send'));
      return;
    }
    setSentTo(address.trim());
    setCode('');
    setResendAt(Date.now() + resendSeconds * 1000);
    setNow(Date.now());
  };

  const verify = async () => {
    if (!sentTo) return;
    setProblem(undefined);
    if (code.length < minCodeLength) {
      setProblem('Type the whole code from the email.');
      return;
    }
    // Put the keyboard away before the screen changes: iOS's keyboard code crashed when it was still
    // open as the card switched to the signed-in view.
    Keyboard.dismiss();
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: sentTo, token: code, type: 'email' });
    setBusy(false);
    if (error) setProblem(describeSignInError(error, 'verify'));
    // On success the session hook switches this card to the signed-in view.
  };

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  if (!sentTo) {
    return (
      <Card>
        <Body>Sync</Body>
        <Body muted>
          Sign in to sync your decks and games across your devices. Cluestone works fine without an account. We&apos;ll email you a
          code; there is no password.
        </Body>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="name@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => send(email)}
          error={problem}
        />
        <DialogActions>
          <DialogButton label="Send code" kind="primary" disabled={busy} onPress={() => send(email)} />
        </DialogActions>
      </Card>
    );
  }

  return (
    <Card>
      <Body>Check your email</Body>
      <Body muted>We sent a code to {sentTo}. It can take a minute to arrive; check your spam folder too.</Body>
      <TextField
        label="Code from the email"
        value={code}
        onChangeText={(text) => setCode(cleanCode(text))}
        placeholder="Digits from the email"
        // A plain numeric keyboard, and no "fill from email" hook: on iPad the number-pad keyboard
        // and one-time-code autofill left the box without a keyboard and crashed when coming back from Mail.
        keyboardType="numbers-and-punctuation"
        autoComplete="off"
        autoCorrect={false}
        autoCapitalize="none"
        maxLength={maxCodeLength + 4}
        returnKeyType="done"
        onSubmitEditing={verify}
        error={problem}
      />
      <View style={styles.actions}>
        <DialogActions>
          <DialogButton label="Sign in" kind="primary" disabled={busy} onPress={verify} />
        </DialogActions>
        <DialogActions>
          <DialogButton
            label={wait > 0 ? `Send a new code (${wait})` : 'Send a new code'}
            accessibilityLabel="Send a new code"
            disabled={busy || wait > 0}
            onPress={() => send(sentTo)}
          />
          <DialogButton
            label="Use a different email"
            disabled={busy}
            onPress={() => {
              setSentTo(undefined);
              setProblem(undefined);
              setCode('');
            }}
          />
        </DialogActions>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ actions: { gap: spacing.sm } });

/** One plain sentence about how sync is going. */
function describeSync(sync: ReturnType<typeof useSync>): string {
  const { phase, status, message } = sync;
  if (phase === 'setting-up') return 'Setting up sync…';
  if (phase === 'merge-review') return 'Choose what to do with the decks this account and this device both have.';
  if (phase === 'error') return message ?? 'Sync hit a problem.';
  if (phase === 'off') return 'Not syncing.';
  if (status.problem && !status.connected) return `Can't reach the sync server right now (${status.problem}). Changes are saved here and will upload when it's back.`;
  if (!status.connected) return 'Connecting…';
  if (!status.hasSynced || status.downloading) return 'Syncing…';
  if (status.uploading || status.pending > 0) return `Uploading ${status.pending} ${status.pending === 1 ? 'change' : 'changes'}…`;
  return status.lastSyncedAt ? `Synced ${status.lastSyncedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'Synced.';
}
