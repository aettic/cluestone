import { rawTables } from '@cluestone/db';
import { PowerSyncDatabase, Schema } from '@powersync/web';

import { databaseFile } from './database-file';

/**
 * Opens PowerSync's SQLite database in the browser. It runs as WebAssembly in a
 * worker and is kept in the browser's storage for this site. The worker files
 * are copied into public/@powersync when the project's libraries are installed
 * (the postinstall script).
 */
export function openPowerSync(): PowerSyncDatabase {
  return new PowerSyncDatabase({
    schema: syncSchema(),
    database: { dbFilename: databaseFile, worker: '/@powersync/worker.js' },
    sync: { worker: '/@powersync/worker.js' },
  });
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
