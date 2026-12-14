import type { AbstractPowerSyncDatabase } from '@powersync/common';

/**
 * The older expo-sqlite database only ever existed in the browser (iPhone and
 * iPad builds start with PowerSync's database), so there is nothing to copy.
 * The browser version is in legacy-database.web.ts.
 */
export async function copyLegacyDatabase(_powersync: AbstractPowerSyncDatabase): Promise<number> {
  return 0;
}
