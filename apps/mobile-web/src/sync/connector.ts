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
    if (!data.session) return null;
    return { endpoint: readSyncConfig().powerSyncUrl, token: data.session.access_token };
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
