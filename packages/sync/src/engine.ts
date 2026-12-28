/**
 * Turning sync on and off for this device, and the first-sign-in decisions (docs/accounts-and-sync-plan.md,
 * "First sign-in on a device"). The pieces are plain functions so each can be tested alone.
 */
import {
  type ProfileRow,
  type SqlDatabase,
  ensureSelfProfile,
  removeSharedData,
  startRecordingChanges,
  stopRecordingChanges,
  syncTableNames,
  syncTables,
} from '@cluestone/db';
import { Schema } from '@powersync/common';
import type { CommonPowerSyncDatabase, PowerSyncBackendConnector } from '@powersync/common';
import type { SupabaseClient } from '@supabase/supabase-js';

import { type DeckChoice, type MergeReport, applyMerge } from './merge';
import { toServerRow } from './upload';

const userKey = 'sync_user';

/**
 * What this build tells the sync service when it connects. `shared_games` says it can handle other
 * accounts' games and friends (powersync/sync-config.yaml sends those only to builds that say so), so an
 * older build that can't is never sent them. It only protects older builds; it isn't a permission.
 */
export const syncConnectionOptions = { params: { shared_games: 'yes' } } as const;

/** The account this device is syncing with, or null when sync is off. */
export async function readSyncUser(db: SqlDatabase): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [userKey]);
  return row?.value ?? null;
}

async function writeSyncUser(db: SqlDatabase, userId: string | null): Promise<void> {
  if (userId === null) await db.runAsync('DELETE FROM sync_state WHERE key = ?', [userKey]);
  else await db.runAsync('INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [userKey, userId]);
}

/** True when anything besides "you" and the settings is on this device: decks, games, friends or card tags. */
export async function hasLocalContent(db: SqlDatabase): Promise<boolean> {
  const row = await db.getFirstAsync<{ found: number }>(
    `SELECT 1 AS found WHERE EXISTS (SELECT 1 FROM deck) OR EXISTS (SELECT 1 FROM game) OR EXISTS (SELECT 1 FROM opponent_deck)
       OR EXISTS (SELECT 1 FROM custom_card_status) OR EXISTS (SELECT 1 FROM custom_card_role)
       OR EXISTS (SELECT 1 FROM profile WHERE kind <> 'self')`,
    [],
  );
  return row !== null;
}

export type SetupPlan =
  /** The account is new: everything on this device goes up. */
  | { kind: 'upload' }
  /** This device was part of the account before: send what the account doesn't have yet. */
  | { kind: 'upload-missing' }
  /** This device has nothing yet: just download the account. */
  | { kind: 'download' }
  /** Both have data that must be merged by hand (a later step). */
  | { kind: 'merge-needed' };

/** Decides what first sign-in should do, from what is on the account and on this device. */
export async function planSetup(db: SqlDatabase, supabase: SupabaseClient, userId: string): Promise<SetupPlan> {
  const { data, error } = await supabase.from('profile').select('id').eq('owner_id', userId).eq('kind', 'account').maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { kind: 'upload' };
  const self = await db.getFirstAsync<ProfileRow>("SELECT * FROM profile WHERE kind = 'self'", []);
  if (self?.id === data.id) return { kind: 'upload-missing' };
  return (await hasLocalContent(db)) ? { kind: 'merge-needed' } : { kind: 'download' };
}

const chunkSize = 200;

/** Sends every row on this device to the account, parents first. With `onlyMissing`, rows the account already has are left alone. */
export async function uploadEverything(db: SqlDatabase, supabase: SupabaseClient, userId: string, onlyMissing: boolean): Promise<void> {
  for (const table of syncTables.filter((candidate) => !candidate.downloadOnly)) {
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT ${table.columns.join(', ')} FROM ${table.name}`, []);
    for (let start = 0; start < rows.length; start += chunkSize) {
      const chunk = rows.slice(start, start + chunkSize).map((row) => toServerRow(table.name, row, userId));
      const { error } = await supabase.from(table.name).upsert(chunk, { onConflict: 'id', ignoreDuplicates: onlyMissing });
      if (error) throw new Error(`Could not upload ${table.name}: ${error.message}`);
    }
  }
}

export interface SyncParts {
  powersync: CommonPowerSyncDatabase;
  sql: SqlDatabase;
  supabase: SupabaseClient;
  connector: PowerSyncBackendConnector;
}

const toJson = (table: { name: string; schema: unknown }) => Schema.rawTableToJson(table as never);

/** Starts syncing with the account: from now on local changes are recorded, uploaded, and the account's rows come down. */
export async function connectSync({ powersync, sql, connector }: SyncParts, userId: string): Promise<void> {
  await startRecordingChanges(sql, toJson);
  await writeSyncUser(sql, userId);
  await powersync.connect(connector, syncConnectionOptions);
}

/**
 * First sign-in on this device. Resolves once this device is ready to use (on a fresh device, once the account's data has been downloaded), or with
 * 'merge-needed' (nothing was changed) when this device and the account both have data.
 */
export async function turnOnSync(parts: SyncParts, userId: string, signal?: AbortSignal): Promise<'done' | 'merge-needed'> {
  const { sql, supabase, powersync } = parts;
  const plan = await planSetup(sql, supabase, userId);
  if (plan.kind === 'merge-needed') return 'merge-needed';
  if (plan.kind === 'upload' || plan.kind === 'upload-missing') {
    await uploadEverything(sql, supabase, userId, plan.kind === 'upload-missing');
  } else {
    // A fresh device: the account's profile and settings replace this device's empty ones.
    await sql.transaction(async (tx) => {
      await tx.runAsync('DELETE FROM app_setting', []);
      await tx.runAsync("DELETE FROM profile WHERE kind = 'self'", []);
    });
  }
  await connectSync(parts, userId);
  // A fresh device has to wait for the account's data (it has no "you" until it arrives). Otherwise
  // everything needed is already here and the account's other changes arrive in the background.
  if (plan.kind === 'download') await powersync.waitForFirstSync(signal);
  return 'done';
}

/**
 * Finishes first sign-in on a device that and the account both have data for: merges this
 * device into the account (see merge.ts), sends what the account lacks, and connects.
 */
export async function finishMerge(parts: SyncParts, userId: string, choices: Record<string, DeckChoice>, signal?: AbortSignal): Promise<MergeReport> {
  const { sql, supabase, powersync } = parts;
  const report = await applyMerge(sql, supabase, userId, choices);
  await uploadEverything(sql, supabase, userId, true);
  await connectSync(parts, userId);
  await powersync.waitForFirstSync(signal);
  return report;
}

/** What a sign-out does with this device's copy of the data. */
export type SignOutChoice = 'keep' | 'remove';

/** Stops syncing. The account keeps everything; `remove` also empties this device. */
export async function turnOffSync({ powersync, sql }: SyncParts, choice: SignOutChoice, newId: () => string): Promise<void> {
  await powersync.disconnect();
  await stopRecordingChanges(sql);
  await powersync.disconnectAndClear();
  // Other people's games and friends go before the account is forgotten (what counts as theirs depends on it).
  if (choice === 'keep') await removeSharedData(sql);
  await sql.transaction(async (tx) => {
    await writeSyncUser(tx, null);
    if (choice === 'remove') {
      for (const name of [...syncTableNames].reverse()) await tx.runAsync(`DELETE FROM ${name}`, []);
    } else {
      await tx.runAsync("UPDATE profile SET account_id = NULL WHERE kind = 'self'", []);
    }
  });
  // "You" always exists on a device (a fresh one that was cancelled part-way has none yet).
  await ensureSelfProfile(sql, newId);
}
