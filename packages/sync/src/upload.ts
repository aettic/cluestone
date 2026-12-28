/**
 * Sending this device's changes to the account (the "upload" half of sync).
 *
 * PowerSync keeps a queue of local changes (see startRecordingChanges in the db package). Each
 * change is one row being added (PUT), changed (PATCH) or removed (DELETE), and arrives here to be
 * sent to Supabase. The server's security rules decide what is allowed.
 */
import { booleanColumns } from '@cluestone/db';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Change {
  op: 'PUT' | 'PATCH' | 'DELETE';
  table: string;
  id: string;
  opData?: Record<string, unknown>;
}

/** A row as the server wants it: 0/1 become true/false, and the device's "self" profile becomes the account's. */
export function toServerRow(table: string, row: Record<string, unknown>, userId: string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  for (const column of booleanColumns[table] ?? []) {
    if (column in out && out[column] !== null && out[column] !== undefined) out[column] = Boolean(Number(out[column]));
  }
  if (table === 'profile') {
    // The account fills these in: whose profile it is, and the account a friend accepted an invite from.
    delete out.owner_id;
    delete out.linked_account_id;
    if (out.kind === 'self' || out.kind === 'account') {
      out.kind = 'account';
      out.account_id = userId;
    } else if ('account_id' in out && out.account_id === null) {
      delete out.account_id;
    }
  }
  return out;
}

interface Failure {
  code?: string;
  message?: string;
}

/**
 * Whether a failure is the server refusing this change for good (a rule, a missing parent, bad
 * data) as opposed to a network problem worth retrying. A refused change is dropped so it can't
 * hold up every change behind it; the sync status then says some changes couldn't be saved.
 *
 * PGRST204 (the server has no such column) is not a refusal: the app is newer than the server's
 * tables, so the change waits until the server's migration has run instead of being lost.
 */
export function isRefusal(error: Failure | null | undefined): boolean {
  const code = error?.code ?? '';
  return /^(22|23|42)/.test(code) || (code.startsWith('PGRST') && code !== 'PGRST204');
}

/** Sends one change. Throws if it should be retried; returns an error if the server refused it for good. */
export async function sendChange(supabase: SupabaseClient, change: Change, userId: string): Promise<Failure | null> {
  const table = supabase.from(change.table);
  if (change.op === 'DELETE') {
    const { error } = await table.delete().eq('id', change.id);
    return finish(error);
  }
  const row = toServerRow(change.table, change.opData ?? {}, userId);
  if (change.op === 'PATCH') {
    const { error } = await table.update(row).eq('id', change.id);
    return finish(error);
  }
  const { error } = await table.insert({ ...row, id: change.id });
  // The row is already there (an earlier attempt got through before the connection dropped).
  if (error?.code === '23505') {
    const { error: updateError } = await table.update(row).eq('id', change.id);
    return finish(updateError);
  }
  return finish(error);
}

function finish(error: Failure | null): Failure | null {
  if (!error) return null;
  if (isRefusal(error)) return error;
  throw new Error(error.message ?? 'The change could not be sent.');
}
