import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { syncConnectionOptions } from '../src';

const config = readFileSync(new URL('../../../powersync/sync-config.yaml', import.meta.url), 'utf8');

describe('the shared-games flag', () => {
  it('is what the sync streams ask for, so builds that send it get shared games', () => {
    const asked = [...config.matchAll(/connection\.parameter\('([a-z_]+)'\) = '([a-z]+)'/g)].map((match) => [match[1], match[2]]);
    expect(asked.length).toBeGreaterThan(0);
    for (const [name, value] of asked) expect(syncConnectionOptions.params).toHaveProperty(name!, value);
  });

  it('keeps your own games flowing to every build', () => {
    const own = config.slice(config.indexOf('my_own_games:'), config.indexOf('my_games:'));
    expect(own).not.toContain('connection.parameter');
  });
});
