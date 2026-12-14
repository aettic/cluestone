#!/usr/bin/env node
/**
 * Checks powersync/sync-config.yaml against the real database tables, the same
 * way the PowerSync dashboard's Validate button does, so a typo or a renamed
 * column fails CI instead of failing on deploy.
 *
 * Needs a database with the migrations applied (`supabase db start`) and psql.
 * Usage: npm run check:sync-config [-- database-url]
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// PowerSync's checker uses `using` declarations, which Node 22 only understands
// behind a flag. Run again with the flag when needed.
try {
  new Function('{ using nothing = null; }');
} catch {
  const result = spawnSync(process.execPath, ['--js-explicit-resource-management', ...process.argv.slice(1)], { stdio: 'inherit' });
  process.exit(result.status ?? 1);
}
const { SqlSyncRules, StaticSchema } = await import('@powersync/service-sync-rules');

const databaseUrl = process.argv[2] ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const configPath = fileURLToPath(new URL('../powersync/sync-config.yaml', import.meta.url));

const columnsJson = execFileSync(
  'psql',
  [
    databaseUrl,
    '--no-align',
    '--tuples-only',
    '--command',
    `select json_object_agg(table_name, columns) from (
       select table_name, json_agg(json_build_array(column_name, udt_name) order by ordinal_position) as columns
       from information_schema.columns where table_schema = 'public' group by table_name
     ) as tables`,
  ],
  { encoding: 'utf8' },
);
/** @type {Record<string, [string, string][]>} */
const columns = JSON.parse(columnsJson);
const tables = Object.entries(columns).map(([name, list]) => ({
  name,
  columns: list.map(([column, type]) => ({ name: column, internal_type: type, pg_type: type })),
}));
if (tables.length === 0) {
  console.error('No tables found. Start the local database first: npx supabase db start');
  process.exit(1);
}

const schema = new StaticSchema([{ tag: 'default', schemas: [{ name: 'public', tables }] }]);
const { errors } = SqlSyncRules.fromYaml(readFileSync(configPath, 'utf8'), {
  defaultSchema: 'public',
  schema,
  throwOnError: false,
});

for (const error of errors) {
  console.error(`${error.type ?? 'error'}: ${error.message}`);
}
if (errors.length > 0) {
  console.error(`powersync/sync-config.yaml has ${errors.length} problem(s).`);
  process.exit(1);
}
console.log(`powersync/sync-config.yaml is valid against ${tables.length} tables.`);
