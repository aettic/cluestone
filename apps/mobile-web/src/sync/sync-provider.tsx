import { randomUUID } from 'expo-crypto';
import { createContext, Fragment, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { errorText } from '@/components/error-details';
import { notifyDataChanged } from '@/data/data-changes';
import { scryfall } from '@/data/scryfall';
import { useDatabaseConnection } from '@/data/database';
import { palette, spacing } from '@/theme/colors';
import { fillColorIdentities } from '@cluestone/db';

import { CluestoneConnector } from './connector';
import {
  type DeckChoice,
  type MergePlan,
  type SignOutChoice,
  connectSync,
  describeMerge,
  fillCardCache,
  finishMerge,
  planMerge,
  syncConnectionOptions,
  readSyncUser,
  turnOffSync,
  turnOnSync,
} from '@cluestone/sync';
import { getSupabase } from './supabase';
import { useSession } from './use-session';
import { useScheme } from '@/theme/color-scheme';

export type SyncPhase =
  /** Not syncing: signed out, or this build has no sync server. */
  | 'off'
  /** First sign-in on this device: uploading or downloading everything. */
  | 'setting-up'
  | 'on'
  /** The account and this device both have decks: the person picks what to do with the ones that match. */
  | 'merge-review'
  | 'error';

export interface SyncStatus {
  connected: boolean;
  /** The account's data has been downloaded at least once. */
  hasSynced: boolean;
  lastSyncedAt?: Date;
  uploading: boolean;
  downloading: boolean;
  /** Changes made here that haven't reached the account yet. */
  pending: number;
  /** Changes the server refused for good (they were dropped). */
  refused: number;
  /** The latest connection problem, in the server's words. */
  problem?: string;
}

interface SyncContextValue {
  phase: SyncPhase;
  /** A plain sentence about what went wrong, for the person. */
  message?: string;
  /** The technical text behind `message`, shown only under "Show details". */
  detail?: string;
  /** What the last first-sign-in merge did, to tell the person once. */
  notice?: string;
  dismissNotice: () => void;
  status: SyncStatus;
  signOut: (choice: SignOutChoice) => Promise<void>;
  /**
   * Deletes the account on the server, then stops syncing like signing out does. `appleCode`
   * (from Apple's sheet) lets the server revoke Cluestone's access to the Apple ID. Throws with a
   * plain-language message if the server refused; returns what happened with Apple.
   */
  deleteAccount: (choice: SignOutChoice, appleCode?: string) => Promise<AppleRevoke>;
  cancelSetup: () => Promise<void>;
  retry: () => void;
  /** Reconnects right away, so pending changes go up and the account's latest comes down. */
  syncNow: () => Promise<void>;
}

/** What the server did about Apple when deleting: revoked access, didn't need to, or couldn't. */
export type AppleRevoke = 'revoked' | 'not-needed' | 'not-set-up' | 'no-code' | 'failed';

const emptyStatus: SyncStatus = { connected: false, hasSynced: false, uploading: false, downloading: false, pending: 0, refused: 0 };

const SyncContext = createContext<SyncContextValue>({
  phase: 'off',
  dismissNotice: () => {},
  status: emptyStatus,
  signOut: async () => {},
  deleteAccount: async () => 'not-needed',
  cancelSetup: async () => {},
  retry: () => {},
  syncNow: async () => {},
});

export function useSync(): SyncContextValue {
  return useContext(SyncContext);
}

/**
 * Keeps this device in step with the signed-in account. Signing in for the first time sets sync
 * up (uploading this device's data, or downloading the account's); signing in again later just
 * reconnects. Everything below it starts over when setup or sign-out changes what's on the device.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { powersync, sql } = useDatabaseConnection();
  const session = useSession();
  const userId = session?.user.id;
  /** Signed in or out (undefined while the device reads its saved session). */
  const signedIn = session === undefined ? undefined : session !== null;
  const supabase = getSupabase();

  const [phase, setPhase] = useState<SyncPhase>('off');
  const [message, setMessage] = useState<string>();
  const [detail, setDetail] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [mergePlan, setMergePlan] = useState<MergePlan>();
  const [status, setStatus] = useState<SyncStatus>(emptyStatus);
  const [generation, setGeneration] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState(0);
  const setupAbort = useRef<AbortController | null>(null);
  const cardsTried = useRef(new Set<string>());
  const fillingCards = useRef(false);
  const [cardsBusy, setCardsBusy] = useState(false);
  const [hidden, setHidden] = useState(false);

  const connector = useMemo(() => (supabase ? new CluestoneConnector(supabase, () => setRefused((count) => count + 1)) : null), [supabase]);
  const parts = useMemo(() => (supabase && connector ? { powersync, sql, supabase, connector } : null), [powersync, sql, supabase, connector]);

  // Mirror PowerSync's status.
  useEffect(() => {
    const read = async () => {
      const current = powersync.currentStatus;
      const queue = await powersync.getUploadQueueStats().catch(() => ({ count: 0 }));
      setStatus({
        connected: current.connected,
        hasSynced: Boolean(current.hasSynced),
        lastSyncedAt: current.lastSyncedAt,
        uploading: Boolean(current.dataFlowStatus.uploading),
        downloading: Boolean(current.dataFlowStatus.downloading),
        pending: queue.count,
        refused: 0,
        problem: (current.dataFlowStatus.downloadError ?? current.dataFlowStatus.uploadError)?.message,
      });
    };
    void read();
    return powersync.registerListener({ statusChanged: () => void read() });
  }, [powersync]);

  useEffect(() => {
    if (!parts || signedIn === undefined || !userId) {
      if (parts && signedIn === false) {
        // Signed out: stop talking to the server. Changes keep being recorded and upload at the next sign-in.
        void powersync.disconnect().catch(() => {});
      }
      return;
    }
    let active = true;
    const controller = new AbortController();
    setupAbort.current = controller;
    void (async () => {
      try {
        const syncUser = await readSyncUser(sql);
        if (!active) return;
        if (syncUser === userId) {
          await connectSync(parts, userId);
          if (active) setPhase('on');
          return;
        }
        if (syncUser) {
          setMessage('This device is syncing with a different account. Sign out of that one first (Settings › Sync).');
          setDetail(undefined);
          setPhase('error');
          return;
        }
        setMessage(undefined);
        setDetail(undefined);
        setPhase('setting-up');
        const result = await turnOnSync(parts, userId, controller.signal);
        if (controller.signal.aborted || !active) return;
        if (result === 'merge-needed') {
          const plan = await planMerge(sql, parts.supabase, userId);
          if (controller.signal.aborted || !active) return;
          if (plan.pairs.length === 0) {
            const report = await finishMerge(parts, userId, {}, controller.signal);
            if (controller.signal.aborted || !active) return;
            setNotice(describeMerge(report));
            setGeneration((value) => value + 1);
            setPhase('on');
            return;
          }
          setMergePlan(plan);
          setPhase('merge-review');
          return;
        }
        setGeneration((value) => value + 1);
        setPhase('on');
      } catch (error) {
        if (!active) return;
        console.warn('Sync could not start', error);
        setMessage("Sync couldn't start. Everything on this device is safe; tap Try again.");
        setDetail(errorText(error));
        setPhase('error');
      }
    })();
    return () => {
      active = false;
    };
    // `attempt` lets "Try again" rerun this.
    // Not `session` itself: it's replaced every time the sign-in token renews (hourly, and on waking),
    // which would set sync up again each time.
  }, [parts, signedIn, userId, sql, powersync, attempt]);

  // Each time a download finishes, changes from other devices may have landed: screens read again.
  const wasDownloading = useRef(false);
  useEffect(() => {
    if (wasDownloading.current && !status.downloading) notifyDataChanged();
    wasDownloading.current = status.downloading;
  }, [status.downloading]);

  // Once the account's data is here, fetch the card data decks need (art, names) from Scryfall.
  // Screens start over when something was added, so they show it.
  const syncedAndIdle = phase === 'on' && status.hasSynced && !status.downloading;
  useEffect(() => {
    if (!syncedAndIdle || fillingCards.current) return;
    fillingCards.current = true;
    fillCardCache(sql, scryfall, cardsTried.current, () => {
      setCardsBusy(true);
      setHidden(false);
    })
      .then(async (added) => {
        const filled = await fillColorIdentities(sql);
        if (added > 0 || filled > 0) setGeneration((value) => value + 1);
      })
      .catch(() => {})
      .finally(() => {
        fillingCards.current = false;
        setCardsBusy(false);
      });
  }, [syncedAndIdle, sql]);

  const signOut = useCallback(
    async (choice: SignOutChoice) => {
      if (!parts || !supabase) return;
      setupAbort.current?.abort();
      if (phase === 'on' || phase === 'error') await turnOffSync(parts, choice, randomUUID);
      await supabase.auth.signOut();
      setPhase('off');
      setMessage(undefined);
      setDetail(undefined);
      if (choice === 'remove') setGeneration((value) => value + 1);
    },
    [parts, phase, supabase],
  );

  const deleteAccount = useCallback(
    async (choice: SignOutChoice, appleCode?: string): Promise<AppleRevoke> => {
      if (!parts || !supabase) throw new Error('This build isn\'t connected to a sync server.');
      const { data, error } = await supabase.functions.invoke<{ deleted?: boolean; apple?: AppleRevoke; error?: string }>('delete-account', {
        body: appleCode ? { appleAuthorizationCode: appleCode } : {},
      });
      if (error || !data?.deleted) {
        const context = (error as { context?: Response } | null)?.context;
        const reason = context ? ((await context.json().catch(() => null)) as { error?: string } | null)?.error : undefined;
        throw new Error(reason ?? 'Could not reach the sync server. Check your connection and try again.');
      }
      // The account is gone: stop syncing and forget the session, without asking the server again.
      setupAbort.current?.abort();
      await turnOffSync(parts, choice, randomUUID).catch(() => {});
      await supabase.auth.signOut({ scope: 'local' });
      setPhase('off');
      setMessage(undefined);
      setDetail(undefined);
      setNotice(undefined);
      setGeneration((value) => value + 1);
      return data.apple ?? 'not-needed';
    },
    [parts, supabase],
  );

  const confirmMerge = useCallback(
    async (choices: Record<string, DeckChoice>) => {
      if (!parts || !userId) return;
      setPhase('setting-up');
      try {
        const report = await finishMerge(parts, userId, choices);
        setNotice(describeMerge(report));
        setMergePlan(undefined);
        setGeneration((value) => value + 1);
        setPhase('on');
      } catch (error) {
        console.warn('Merge failed', error);
        setMessage("The merge didn't finish. Nothing was lost; tap Try again.");
        setDetail(errorText(error));
        setPhase('error');
      }
    },
    [parts, userId],
  );

  const cancelSetup = useCallback(async () => {
    setupAbort.current?.abort();
    if (!parts || !supabase) return;
    await turnOffSync(parts, 'keep', randomUUID).catch(() => {});
    await supabase.auth.signOut();
    setPhase('off');
  }, [parts, supabase]);

  const syncNow = useCallback(async () => {
    if (!parts || !userId || phase !== 'on') return;
    // Starting the connection over makes PowerSync upload what's queued and fetch right away.
    await powersync.disconnect().catch(() => {});
    await parts.powersync.connect(parts.connector, syncConnectionOptions);
    // Wait (up to 15 seconds) for the connection to settle; changes stay safe here if it doesn't.
    const settled = powersync.waitForStatus((current) => current.connected && !current.dataFlowStatus.uploading && !current.dataFlowStatus.downloading);
    await Promise.race([settled, new Promise<void>((resolve) => setTimeout(resolve, 15000))]).catch(() => {});
    notifyDataChanged();
  }, [parts, userId, phase, powersync]);

  const value = useMemo<SyncContextValue>(
    () => ({
      phase,
      message,
      detail,
      notice,
      dismissNotice: () => setNotice(undefined),
      status: { ...status, refused },
      signOut,
      deleteAccount,
      cancelSetup,
      retry: () => setAttempt((count) => count + 1),
      syncNow,
    }),
    [phase, message, detail, notice, status, refused, signOut, deleteAccount, cancelSetup, syncNow],
  );

  return (
    <SyncContext value={value}>
      <Fragment key={generation}>{children}</Fragment>
      {phase === 'setting-up' ? <SettingUp onCancel={cancelSetup} downloading={status.downloading} /> : null}
      {phase === 'merge-review' && mergePlan ? <MergeReview plan={mergePlan} onConfirm={confirmMerge} onCancel={cancelSetup} /> : null}
      {phase !== 'setting-up' && cardsBusy && !hidden ? <GettingCards onHide={() => setHidden(true)} /> : null}
    </SyncContext>
  );
}

function MergeReview({
  plan,
  onConfirm,
  onCancel,
}: {
  plan: MergePlan;
  onConfirm: (choices: Record<string, DeckChoice>) => void;
  onCancel: () => void;
}) {
  const colors = palette[useScheme() === 'light' ? 'light' : 'dark'];
  const [choices, setChoices] = useState<Record<string, DeckChoice>>({});
  return (
    <View style={[styles.cover, { backgroundColor: colors.background }]} accessibilityLabel="Merge decks">
      <Text style={[styles.title, { color: colors.text }]}>Your account already has these decks</Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        These decks have the same name on this device and in your account. Merge keeps the account&apos;s card list, moves this device&apos;s games onto it and
        combines notes and tags. Keep both leaves two decks. Everything else on this device is added to your account.
      </Text>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {plan.pairs.map((pair) => {
          const choice = choices[pair.localId] ?? 'merge';
          return (
            <View key={pair.localId} style={[styles.pair, { borderColor: colors.border }]}>
              <Text style={[styles.pairName, { color: colors.text }]}>{pair.name}</Text>
              <Text style={[styles.body, { color: colors.textMuted }]}>
                This device: {pair.localCards} cards, {pair.localGames} {pair.localGames === 1 ? 'game' : 'games'}. Account: {pair.accountCards} cards.
              </Text>
              <DialogActions>
                <DialogButton
                  label="Merge"
                  accessibilityLabel={`Merge ${pair.name}`}
                  kind={choice === 'merge' ? 'primary' : undefined}
                  onPress={() => setChoices({ ...choices, [pair.localId]: 'merge' })}
                />
                <DialogButton
                  label="Keep both"
                  accessibilityLabel={`Keep both ${pair.name}`}
                  kind={choice === 'keep-both' ? 'primary' : undefined}
                  onPress={() => setChoices({ ...choices, [pair.localId]: 'keep-both' })}
                />
              </DialogActions>
            </View>
          );
        })}
      </ScrollView>
      <DialogActions>
        <DialogButton label="Merge and sync" kind="primary" onPress={() => onConfirm(choices)} />
        <DialogButton label="Cancel" onPress={onCancel} />
      </DialogActions>
    </View>
  );
}

function GettingCards({ onHide }: { onHide: () => void }) {
  const colors = palette[useScheme() === 'light' ? 'light' : 'dark'];
  return (
    <View style={[styles.cover, { backgroundColor: colors.background }]} accessibilityLabel="Syncing">
      <ActivityIndicator />
      <Text style={[styles.title, { color: colors.text }]}>Syncing</Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        This may take a few minutes. Your decks are here; Cluestone is now downloading their card art and details from Scryfall, which paces its
        requests. You can hide this and keep using the app.
      </Text>
      <DialogActions>
        <DialogButton label="Hide" onPress={onHide} />
      </DialogActions>
    </View>
  );
}

function SettingUp({ onCancel, downloading }: { onCancel: () => void; downloading: boolean }) {
  const colors = palette[useScheme() === 'light' ? 'light' : 'dark'];
  return (
    <View style={[styles.cover, { backgroundColor: colors.background }]} accessibilityLabel="Setting up sync">
      <ActivityIndicator />
      <Text style={[styles.title, { color: colors.text }]}>Setting up sync</Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        Syncing, this may take a few minutes. {downloading ? 'Downloading your account…' : 'Sending your decks and games to your account…'} Nothing on this device
        is removed.
      </Text>
      <DialogActions>
        <DialogButton label="Cancel" onPress={onCancel} />
      </DialogActions>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  title: { fontSize: 20, fontWeight: '600' },
  body: { fontSize: 15, textAlign: 'center', maxWidth: 420 },
  list: { maxWidth: 520, width: '100%', flexGrow: 0 },
  listContent: { gap: spacing.sm },
  pair: { borderWidth: 1, borderRadius: 12, padding: spacing.md, gap: spacing.sm, alignItems: 'center' },
  pairName: { fontSize: 17, fontWeight: '600' },
});
