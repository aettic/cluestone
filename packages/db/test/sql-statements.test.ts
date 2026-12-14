import { describe, expect, it } from 'vitest';

import { migrations, splitStatements } from '../src';

describe('splitStatements', () => {
  it('splits on semicolons and drops comments and empty statements', () => {
    expect(splitStatements('CREATE TABLE a (id TEXT); -- a note; still a note\n\nCREATE TABLE b (id TEXT);;')).toEqual([
      'CREATE TABLE a (id TEXT);',
      'CREATE TABLE b (id TEXT);',
    ]);
  });

  it('keeps semicolons inside quotes and block comments', () => {
    expect(splitStatements(`INSERT INTO t VALUES ('a;b', "c;d", 'it''s; fine'); /* x; y */ SELECT 1`)).toEqual([
      `INSERT INTO t VALUES ('a;b', "c;d", 'it''s; fine');`,
      'SELECT 1',
    ]);
  });

  it('keeps a trigger body together, including CASE … END inside it', () => {
    const trigger = `CREATE TRIGGER t AFTER INSERT ON a BEGIN
  INSERT INTO log VALUES (CASE WHEN NEW.id IS NULL THEN 'none' ELSE NEW.id END);
  DELETE FROM b;
END;`;
    expect(splitStatements(`${trigger}\nSELECT 2;`)).toEqual([trigger, 'SELECT 2;']);
  });

  it('splits every migration into statements that each start with a keyword', () => {
    for (const migration of migrations) {
      for (const statement of splitStatements(migration.sql)) {
        expect(statement).toMatch(/^(CREATE|DROP|ALTER|UPDATE|INSERT)\b/);
      }
    }
  });
});
