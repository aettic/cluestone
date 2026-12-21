import type { Session, UserIdentity } from '@supabase/supabase-js';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { ErrorDetails } from '@/components/error-details';
import { Body, Card } from '@/components/screen';
import { SocialButton } from '@/components/sync/social-button';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/colors';
import { cleanCode, describeSignInError, isEmailAddress, maxCodeLength, minCodeLength, resendSeconds } from '@/sync/email-code';
import { type SocialProvider, describeSocialError, methodsToAdd, providerName } from '@/sync/sign-in-methods';
import { appleCodeForDeletion, canRevokeApple, continueWith, offeredProviders, signInLeftovers, takeRedirectProblem } from '@/sync/social-sign-in';
import { getSupabase } from '@/sync/supabase';
import { type AppleRevoke, useSync } from '@/sync/sync-provider';
import { useSession } from '@/sync/use-session';

/**
 * Settings › Sync. Sign-in is optional and only needed to sync: with Apple,
 * Google, or an email code (type your email, get a code, type it in). There are
 * no passwords. Signed in, it shows how sync is going and the account's sign-in
 * methods (with a way to add more), and offers sign out and delete account.
 */
let lastDeletion: AppleRevoke | undefined;

export function SyncCard() {
  const session = useSession();
  // A problem Apple or Google reported when the web page came back from them, shown once.
  const [redirectProblem] = useState(takeRedirectProblem);
  const [offered, setOffered] = useState<SocialProvider[]>([]);
  // What happened when an account was just deleted here. Kept outside the card too, because
  // deleting starts the screens over (and this card with them).
  const [deleted, setDeletedState] = useState<AppleRevoke | undefined>(() => lastDeletion);
  const setDeleted = (apple: AppleRevoke | undefined) => {
    lastDeletion = apple;
    setDeletedState(apple);
  };
  useEffect(() => {
    let active = true;
    void offeredProviders().then((providers) => active && setOffered(providers));
    return () => {
      active = false;
    };
  }, []);
  // Once the session is known, Supabase has read the web sign-in's ?code=… from the address: tidy it away.
  const known = session !== undefined;
  useEffect(() => {
    const leftovers = known ? signInLeftovers() : [];
    if (leftovers.length > 0) router.setParams(Object.fromEntries(leftovers.map((key) => [key, undefined])));
  }, [known]);
  // Starts over when the person signs in or out, so a cancelled or ended session doesn't keep an old code form.
  return (
    <SyncCardContent
      key={session?.user.id ?? 'signed-out'}
      offered={offered}
      initialProblem={redirectProblem}
      deleted={deleted}
      onDeleted={setDeleted}
    />
  );
}

function SyncCardContent({
  offered,
  initialProblem,
  deleted,
  onDeleted,
}: {
  offered: SocialProvider[];
  initialProblem?: string;
  deleted?: AppleRevoke;
  onDeleted: (apple: AppleRevoke | undefined) => void;
}) {
  const supabase = getSupabase();
  const session = useSession();
  const [email, setEmail] = useState('');
  // The address a code was sent to, once it has been.
  const [sentTo, setSentTo] = useState<string>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  // From Apple or Google, shown under their buttons rather than under the email box.
  const [socialProblem, setSocialProblem] = useState<string | undefined>(initialProblem);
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
  if (session) return <SignedIn session={session} offered={offered} initialProblem={initialProblem} onDeleted={onDeleted} />;

  const social = async (provider: SocialProvider) => {
    setProblem(undefined);
    setSocialProblem(undefined);
    onDeleted(undefined);
    Keyboard.dismiss();
    setBusy(true);
    const result = await continueWith(supabase, provider, 'sign-in');
    // A web redirect leaves the page: the buttons stay off until it does.
    if (result.status !== 'redirecting') setBusy(false);
    if (result.status === 'failed') setSocialProblem(result.message);
    // On success the session hook switches this card to the signed-in view.
  };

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
    const sentAt = currentTime();
    setResendAt(sentAt + resendSeconds * 1000);
    setNow(sentAt);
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
          Sign in to sync your decks and games across your devices. Cluestone works fine without an account. There are no
          passwords: use Apple or Google, or we&apos;ll email you a code.
        </Body>
        {deleted ? <Body muted>{describeDeleted(deleted)}</Body> : null}
        {offered.map((provider) => (
          <SocialButton
            key={provider}
            provider={provider}
            label={`Sign in with ${providerName(provider)}`}
            disabled={busy}
            onPress={() => social(provider)}
          />
        ))}
        {socialProblem ? <Body muted>{socialProblem}</Body> : null}
        {offered.length > 0 ? <Body muted>Or get a code by email:</Body> : null}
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


type Asking = 'sign-out' | 'delete' | { remove: UserIdentity } | undefined;

function SignedIn({
  session,
  offered,
  initialProblem,
  onDeleted,
}: {
  session: Session;
  offered: SocialProvider[];
  initialProblem?: string;
  onDeleted: (apple: AppleRevoke) => void;
}) {
  const supabase = getSupabase()!;
  const sync = useSync();
  const [asking, setAsking] = useState<Asking>();
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(initialProblem);
  const [identities, setIdentities] = useState<UserIdentity[]>(session.user.identities ?? []);

  const loadIdentities = useCallback(async () => {
    const { data } = await supabase.auth.getUserIdentities();
    if (data) setIdentities(data.identities);
  }, [supabase]);
  // Read again when the session changes (adding a method on iPhone and iPad renews it).
  useEffect(() => {
    let active = true;
    void supabase.auth.getUserIdentities().then(({ data }) => {
      if (active && data) setIdentities(data.identities);
    });
    return () => {
      active = false;
    };
  }, [supabase, session]);

  const linked = identities.map((identity) => identity.provider);
  const toAdd = methodsToAdd(linked, offered);
  const apple = identities.find((identity) => identity.provider === 'apple');

  const signOut = async (choice: 'keep' | 'remove') => {
    setBusy(true);
    try {
      await sync.signOut(choice);
    } finally {
      setBusy(false);
      setAsking(undefined);
    }
  };

  const add = async (provider: SocialProvider) => {
    setProblem(undefined);
    setBusy(true);
    const result = await continueWith(supabase, provider, 'link');
    if (result.status !== 'redirecting') setBusy(false);
    if (result.status === 'failed') setProblem(result.message);
    if (result.status === 'done') await loadIdentities();
  };

  const remove = async (identity: UserIdentity) => {
    setProblem(undefined);
    setBusy(true);
    const { error } = await supabase.auth.unlinkIdentity(identity);
    setBusy(false);
    setAsking(undefined);
    if (error) setProblem(describeSocialError(error, identity.provider as SocialProvider, true));
    await loadIdentities();
  };

  const deleteAccount = async (choice: 'keep' | 'remove') => {
    setProblem(undefined);
    let appleCode: string | undefined;
    if (apple && canRevokeApple) {
      // Apple's sheet confirms it's you, and lets the server remove Cluestone's access to the Apple ID.
      const answer = await appleCodeForDeletion(apple.id);
      if ('cancelled' in answer) return;
      if ('problem' in answer) {
        setProblem(answer.problem);
        return;
      }
      appleCode = answer.code;
    }
    setBusy(true);
    try {
      const result = await sync.deleteAccount(choice, appleCode);
      onDeleted(result);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The account could not be deleted. Try again in a moment.');
      setBusy(false);
    }
  };

  if (asking === 'sign-out') {
    return (
      <Card>
        <Body>Sign out of {session.user.email ?? 'your account'}?</Body>
        <Body muted>
          Everything stays safe in your account. Choose what to do with the copy on this device.
          {sync.status.pending > 0
            ? ` ${sync.status.pending} recent changes haven't reached your account yet: stay online for a moment first, or they won't be saved.`
            : ''}
        </Body>
        <DialogActions>
          <DialogButton label="Keep a copy here" kind="primary" disabled={busy} onPress={() => signOut('keep')} />
          <DialogButton label="Remove from this device" disabled={busy} onPress={() => signOut('remove')} />
          <DialogButton label="Cancel" disabled={busy} onPress={() => setAsking(undefined)} />
        </DialogActions>
      </Card>
    );
  }

  if (asking === 'delete') {
    return (
      <Card>
        <Body>Delete your Cluestone account?</Body>
        <Body muted>
          This deletes your account and everything synced to it (decks, friends, games and settings) from Cluestone&apos;s server and from every
          device where you&apos;re signed in. Games you played with friends who have their own accounts stay in their history, with your name and
          deck. This can&apos;t be undone.
        </Body>
        {apple && canRevokeApple ? <Body muted>Apple will ask you to confirm, and Cluestone&apos;s access to your Apple ID is removed.</Body> : null}
        <Body muted>Choose what to do with the copy on this device. A copy you keep works like it did before you signed in.</Body>
        {problem ? <Body muted>{problem}</Body> : null}
        <View style={styles.actions}>
          <DialogActions>
            <DialogButton label="Delete, keep a copy here" kind="warning" disabled={busy} onPress={() => deleteAccount('keep')} />
            <DialogButton label="Delete and remove from this device" kind="warning" disabled={busy} onPress={() => deleteAccount('remove')} />
          </DialogActions>
          <DialogActions>
            <DialogButton
              label="Cancel"
              disabled={busy}
              onPress={() => {
                setAsking(undefined);
                setProblem(undefined);
              }}
            />
          </DialogActions>
        </View>
      </Card>
    );
  }

  const removing = typeof asking === 'object' ? asking.remove : undefined;

  return (
    <Card>
      <Body>Signed in as {session.user.email ?? describeIdentities(linked)}</Body>
      <Body muted>{describeSync(sync)}</Body>
      <ErrorDetails detail={syncDetail(sync)} />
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

      <Body>Sign-in methods</Body>
      {identities.map((identity) =>
        removing?.identity_id === identity.identity_id ? (
          <View key={identity.identity_id} style={styles.actions}>
            <Body muted>Stop signing in with {providerName(identity.provider)}? You can add it again later.</Body>
            <DialogActions>
              <DialogButton label={`Remove ${providerName(identity.provider)}`} kind="warning" disabled={busy} onPress={() => remove(identity)} />
              <DialogButton label="Cancel" disabled={busy} onPress={() => setAsking(undefined)} />
            </DialogActions>
          </View>
        ) : (
          <View key={identity.identity_id} style={styles.method}>
            <View style={styles.methodText}>
              <Body>{providerName(identity.provider)}</Body>
              {identityEmail(identity) ? <Body muted>{identityEmail(identity)}</Body> : null}
            </View>
            {identities.length > 1 ? (
              <DialogButton
                label="Remove"
                accessibilityLabel={`Remove ${providerName(identity.provider)}`}
                fit
                disabled={busy}
                onPress={() => setAsking({ remove: identity })}
              />
            ) : null}
          </View>
        ),
      )}
      {session.user.email && !linked.includes('email') ? (
        <Body muted>You can also sign in with a code emailed to {session.user.email}.</Body>
      ) : null}
      {toAdd.map((provider) => (
        <SocialButton key={provider} provider={provider} label={`Add ${providerName(provider)}`} disabled={busy} onPress={() => add(provider)} />
      ))}
      {toAdd.length > 0 ? (
        <Body muted>Add another way to sign in to this same account, so you can use it on any device.</Body>
      ) : null}
      {problem ? <Body muted>{problem}</Body> : null}

      <DialogActions equalHeight>
        {sync.phase === 'error' ? <DialogButton label="Try again" kind="primary" onPress={sync.retry} /> : null}
        {sync.phase === 'on' ? (
          <DialogButton
            label={syncing ? 'Syncing…' : 'Sync now'}
            disabled={busy || syncing}
            onPress={() => {
              setSyncing(true);
              sync.syncNow().catch(() => {}).finally(() => setSyncing(false));
            }}
          />
        ) : null}
        <DialogButton label="Sign out" disabled={busy} onPress={() => setAsking('sign-out')} />
        <DialogButton
          label="Delete account"
          disabled={busy}
          onPress={() => {
            setProblem(undefined);
            setAsking('delete');
          }}
        />
      </DialogActions>
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  method: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  methodText: { flex: 1 },
});

/** The time now, read in event handlers (kept out of render, where the clock would make it impure). */
function currentTime(): number {
  return Date.now();
}

function identityEmail(identity: UserIdentity): string | undefined {
  const email = identity.identity_data?.email;
  return typeof email === 'string' ? email : undefined;
}

function describeIdentities(providers: string[]): string {
  return providers.length > 0 ? providers.map(providerName).join(' and ') : 'your account';
}

/** Said once after deleting an account here. */
function describeDeleted(apple: AppleRevoke): string {
  const done = 'Your account was deleted.';
  if (apple === 'revoked' || apple === 'not-needed') return done;
  return `${done} To also remove Cluestone from your Apple ID, open Settings on an iPhone, iPad or Mac, tap your name, then Sign in with Apple, and choose Cluestone.`;
}

/** The technical text behind what describeSync says, if anything went wrong. */
function syncDetail(sync: ReturnType<typeof useSync>): string | undefined {
  if (sync.phase === 'error') return sync.detail;
  if (sync.phase === 'on' && sync.status.problem && !sync.status.connected) return sync.status.problem;
  return undefined;
}

/** One plain sentence about how sync is going. */
function describeSync(sync: ReturnType<typeof useSync>): string {
  const { phase, status, message } = sync;
  if (phase === 'setting-up') return 'Setting up sync…';
  if (phase === 'merge-review') return 'Choose what to do with the decks this account and this device both have.';
  if (phase === 'error') return message ?? 'Sync hit a problem.';
  if (phase === 'off') return 'Not syncing.';
  if (status.problem && !status.connected) return "Can't reach the sync server right now. Changes are saved here and will upload when it's back.";
  if (!status.connected) return 'Connecting…';
  if (!status.hasSynced || status.downloading) return 'Syncing…';
  if (status.uploading || status.pending > 0) return `Uploading ${status.pending} ${status.pending === 1 ? 'change' : 'changes'}…`;
  return status.lastSyncedAt ? `Synced ${status.lastSyncedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'Synced.';
}
