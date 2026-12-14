import { PowerSyncDatabase, Schema } from '@powersync/react-native';

import { databaseFile } from './database-file';

/**
 * Opens PowerSync's SQLite database on iPhone and iPad (OP-SQLite underneath).
 * Cluestone keeps its own tables (packages/db migrations), so PowerSync's own
 * schema is empty until sync arrives.
 */
export function openPowerSync(): PowerSyncDatabase {
  return new PowerSyncDatabase({ schema: new Schema({}), database: { dbFilename: databaseFile } });
}
