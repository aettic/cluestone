import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { Body, Card } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/colors';
import { cleanCode, describeSignInError, isEmailAddress, maxCodeLength, minCodeLength, resendSeconds } from '@/sync/email-code';
import { getSupabase } from '@/sync/supabase';
import { useSession } from '@/sync/use-session';

/**
 * Settings › Sync. Sign-in is optional and only needed to sync: you type your
 * email, get a code by email, and type it in. There are no passwords.
 * (Apple and Google sign-in, and the syncing itself, come in later steps.)
 */
export function SyncCard() {
  const supabase = getSupabase();
  const session = useSession();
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
    return (
      <Card>
        <Body>Signed in as {session.user.email}</Body>
        <Body muted>
          Your account is ready. Syncing your decks and games between devices arrives in an upcoming update; until then everything stays on
          this device.
        </Body>
        <DialogActions>
          <DialogButton
            label="Sign out"
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              await supabase.auth.signOut();
              setBusy(false);
              setSentTo(undefined);
              setCode('');
              setEmail('');
            }}
          />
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
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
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
