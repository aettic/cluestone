import { rawTables } from '@cluestone/db';
import { PowerSyncDatabase, Schema } from '@powersync/react-native';
import { LogBox } from 'react-native';

import { databaseFile } from './database-file';

/**
 * Opens PowerSync's SQLite database on iPhone and iPad (OP-SQLite underneath).
 * Cluestone keeps its own tables (packages/db migrations), so PowerSync's own
 * schema only lists which tables sync.
 */
export function openPowerSync(): PowerSyncDatabase {
  // The phone drops the sync connection whenever it locks or changes network, and PowerSync reconnects by
  // itself. Its log line for that shows as a red box in development builds, so keep it out of the way.
  // The same goes for "JWT has expired" (PSYNC_S2103) when the phone wakes after the sign-in token's hour
  // is up: PowerSync asks the connector for a fresh token and reconnects.
  // (Real problems still show in the Sync card, which reads PowerSync's status.)
  LogBox.ignoreLogs(['[PowerSync]: Sync error', 'JWT has expired', 'PSYNC_S2103']);
  return new PowerSyncDatabase({ schema: syncSchema(), database: { dbFilename: databaseFile } });
}

/**
 * PowerSync's schema holds no tables of its own: Cluestone keeps its own tables (packages/db
 * migrations) and only tells PowerSync which of them sync and how to store a row that arrives.
 */
function syncSchema(): Schema {
  const schema = new Schema({});
  schema.withRawTables(rawTables() as never);
  return schema;
}
