/**
 * Lets the db package run on PowerSync's SQLite database (iPhone, iPad and the
 * web), by giving it the same few calls as `SqlDatabase`.
 *
 * The types below describe only the parts of PowerSync's database this uses,
 * so the package doesn't depend on PowerSync itself. Pass in a
 * `PowerSyncDatabase` from `@powersync/react-native`, `@powersync/web` or
 * `@powersync/node`.
 */
import type { SqlDatabase, SqlValue } from './migrate';
import { splitStatements } from './sql-statements';

export interface PowerSyncExecutor {
  execute(sql: string, params?: unknown[]): Promise<unknown>;
  getAll<T>(sql: string, params?: unknown[]): Promise<T[]>;
  getOptional<T>(sql: string, params?: unknown[]): Promise<T | null>;
}

export interface PowerSyncLike extends PowerSyncExecutor {
  writeTransaction<T>(task: (tx: PowerSyncExecutor) => Promise<T>): Promise<T>;
}

function wrap(executor: PowerSyncExecutor, transaction: SqlDatabase['transaction']): SqlDatabase {
  return {
    async execAsync(source: string) {
      for (const statement of splitStatements(source)) {
        await executor.execute(statement);
      }
    },
    getFirstAsync<T>(source: string, params: SqlValue[]) {
      return executor.getOptional<T>(source, params);
    },
    getAllAsync<T>(source: string, params: SqlValue[]) {
      return executor.getAll<T>(source, params);
    },
    runAsync(source: string, params: SqlValue[]) {
      return executor.execute(source, params);
    },
    transaction,
  };
}

export function fromPowerSync(db: PowerSyncLike): SqlDatabase {
  return wrap(db, (task) =>
    db.writeTransaction((tx) => {
      // Inside a transaction, a nested `transaction` call joins it.
      const inner: SqlDatabase = wrap(tx, (nested) => nested(inner));
      return task(inner);
    }),
  );
}
