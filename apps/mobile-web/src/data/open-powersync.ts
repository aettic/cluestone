import { rawTables } from '@cluestone/db';
import { PowerSyncDatabase, Schema } from '@powersync/react-native';

import { databaseFile } from './database-file';

/**
 * Opens PowerSync's SQLite database on iPhone and iPad (OP-SQLite underneath).
 * Cluestone keeps its own tables (packages/db migrations), so PowerSync's own
 * schema only lists which tables sync.
 */
export function openPowerSync(): PowerSyncDatabase {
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
