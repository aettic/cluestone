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
    schema: new Schema({}),
    database: { dbFilename: databaseFile, worker: '/@powersync/worker.js' },
    sync: { worker: '/@powersync/worker.js' },
  });
}
