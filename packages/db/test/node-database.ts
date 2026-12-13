import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type { SqlDatabase, SqlValue } from '../src';

/** Wraps Node's built-in SQLite in the same shape as expo-sqlite, for tests. */
export function openTestDatabase(): SqlDatabase & { close(): void } {
  const db = new DatabaseSync(':memory:');
  const bind = (params: SqlValue[]) => params as SQLInputValue[];
  return {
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
    close() {
      db.close();
    },
  };
}
