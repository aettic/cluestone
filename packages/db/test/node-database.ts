import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { PowerSyncDatabase, Schema } from '@powersync/node';

import { fromPowerSync, type SqlDatabase, type SqlValue } from '../src';

/**
 * A fresh, empty database for one test. By default it is Node's built-in
 * SQLite; with CLUESTONE_TEST_DB=powersync (`npm run test:powersync`) it is
 * PowerSync's database through `fromPowerSync`, as the app uses it.
 */
export function openTestDatabase(): SqlDatabase & { close(): Promise<void> | void } {
  return process.env.CLUESTONE_TEST_DB === 'powersync' ? openPowerSyncDatabase() : openNodeDatabase();
}

function openPowerSyncDatabase(): SqlDatabase & { close(): Promise<void> } {
  const dbFilename = `cluestone-test-${randomUUID()}.db`;
  const powersync = new PowerSyncDatabase({ schema: new Schema({}), database: { dbFilename, dbLocation: tmpdir() } });
  return {
    ...fromPowerSync(powersync),
    async close() {
      await powersync.close();
      for (const suffix of ['', '-wal', '-shm']) rmSync(`${tmpdir()}/${dbFilename}${suffix}`, { force: true });
    },
  };
}

function openNodeDatabase(): SqlDatabase & { close(): void } {
  const db = new DatabaseSync(':memory:');
  const bind = (params: SqlValue[]) => params as SQLInputValue[];
  let depth = 0;
  const wrapper: SqlDatabase & { close(): void } = {
    async execAsync(source) {
      db.exec(source);
    },
    async getFirstAsync<T>(source: string, params: SqlValue[]) {
      return (db.prepare(source).get(...bind(params)) as T | undefined) ?? null;
    },
    async getAllAsync<T>(source: string, params: SqlValue[]) {
      return db.prepare(source).all(...bind(params)) as T[];
    },
    async runAsync(source, params) {
      return db.prepare(source).run(...bind(params));
    },
    async transaction<T>(task: (tx: SqlDatabase) => Promise<T>): Promise<T> {
      if (depth > 0) return task(wrapper);
      depth++;
      db.exec('BEGIN');
      try {
        const result = await task(wrapper);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      } finally {
        depth--;
      }
    },
    close() {
      db.close();
    },
  };
  return wrapper;
}
