# @cluestone/db

The on-device SQLite database: tables (`src/migrations.ts`), the migration runner (`src/migrate.ts`), row types and JSON helpers (`src/rows.ts`), and first-run setup (`src/profiles.ts`).

It works with any database object that has `execAsync`, `getFirstAsync`, `getAllAsync` and `runAsync`. In the app that is expo-sqlite; in the tests it is Node's built-in SQLite. See [docs/getting-started.md](../../docs/getting-started.md#how-the-database-works) for how migrations work.
