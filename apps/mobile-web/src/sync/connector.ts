import type { CommonPowerSyncDatabase, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common';
import type { SupabaseClient } from '@supabase/supabase-js';

import { readSyncConfig } from './config';
import { type Change, sendChange } from '@cluestone/sync';

/**
 * Tells PowerSync who is signed in (so it can download that account's rows) and how to send this
 * device's changes up. Changes the server refuses for good are dropped and counted in `refused`,
 * so one bad row can't block everything behind it.
 */
export class CluestoneConnector implements PowerSyncBackendConnector {
  refused = 0;
  lastRefusal: string | undefined;

  constructor(
    private readonly supabase: SupabaseClient,
    private readonly onRefused?: () => void,
  ) {}

  async fetchCredentials(): Promise<PowerSyncCredentials | null> {
    const { data, error } = await this.supabase.auth.getSession();
    if (error) throw error;
    let session = data.session;
    if (!session) return null;
    // A phone that slept past the token's hour wakes with an expired (or nearly expired) token, before
    // Supabase's own renewal timer has run again: renew it here so PowerSync never connects with it.
    if (expiresSoon(session.expires_at)) {
      const renewed = await this.supabase.auth.refreshSession();
      if (renewed.error) throw renewed.error;
      session = renewed.data.session;
      if (!session) return null;
    }
    return {
      endpoint: readSyncConfig().powerSyncUrl,
      token: session.access_token,
      expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : undefined,
    };
  }

  async uploadData(database: CommonPowerSyncDatabase): Promise<void> {
    const { data } = await this.supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) throw new Error('Signed out: changes upload after signing in again.');
    for (let batch = await database.getNextCrudTransaction(); batch; batch = await database.getNextCrudTransaction()) {
      for (const entry of batch.crud) {
        const change: Change = { op: entry.op as Change['op'], table: entry.table, id: entry.id, opData: entry.opData };
        const refusal = await sendChange(this.supabase, change, userId);
        if (refusal) {
          this.refused += 1;
          this.lastRefusal = `${change.table}: ${refusal.message ?? refusal.code ?? 'refused'}`;
          this.onRefused?.();
        }
      }
      await batch.complete();
    }
  }
}

/** How close to expiry a session token is renewed before PowerSync gets it. */
const renewMarginSeconds = 60;

/** Whether a token (its expiry in seconds since 1970, as Supabase gives it) has expired or is about to. */
export function expiresSoon(expiresAt: number | undefined, now = Date.now()): boolean {
  return expiresAt !== undefined && expiresAt * 1000 - now < renewMarginSeconds * 1000;
}
