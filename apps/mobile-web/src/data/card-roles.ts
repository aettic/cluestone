import { loadRoleLists, saveRoleLists } from '@cluestone/db';
import type { SqlDatabase } from '@cluestone/db';
import { CardRoleIndex, type CardRoleLists, type RoleSettings, cardRoles } from '@cluestone/domain';
import { useEffect, useMemo, useState } from 'react';

import { useCardRoles } from '@/components/card-roles';
import { useDatabase } from '@/data/database';
import { scryfall } from '@/data/scryfall';

/** Role lists are downloaded again after a month, as in the plugin. */
const maxAge = 30 * 24 * 60 * 60 * 1000;

/** One role whose card list comes from Scryfall Tagger: its id, and the otag to search for. */
interface TagList {
  id: string;
  slug: string;
}

let refreshing: Promise<void> | undefined;

/** The index, once every wanted role has a list. */
function toIndex(lists: Record<string, string[]>, wanted: readonly TagList[]): CardRoleIndex | undefined {
  if (wanted.some(({ id }) => !lists[id]?.length)) return undefined;
  return new CardRoleIndex(Object.fromEntries(wanted.map(({ id }) => [id, lists[id]!])) as CardRoleLists);
}

async function download(db: SqlDatabase, missing: readonly TagList[]): Promise<void> {
  const lists: Record<string, string[]> = {};
  for (const { id, slug } of missing) {
    const names = await scryfall.cardNamesWithRole(slug);
    if (names.length === 0) throw new Error('Scryfall returned an empty role list.');
    lists[id] = names;
  }
  await saveRoleLists(db, lists, new Date().toISOString());
}

/**
 * The default card roles from Scryfall Tagger, plus any Scryfall tags you added as roles in Settings. The saved
 * lists show right away; when they're missing or a month old, new ones download in the background
 * (about ten seconds per role) and replace them.
 */
export function useCardRoleIndex(roleSettings?: Required<RoleSettings>): CardRoleIndex | undefined {
  const db = useDatabase();
  const own = useCardRoles().settings;
  // A shared deck's page uses its owner's roles (renamed, deleted and added ones), not the visitor's.
  const settings = roleSettings ?? own;
  const wanted = useMemo<TagList[]>(
    () => [
      ...cardRoles.filter(({ id }) => !settings.changes[id]?.deleted).map(({ id }) => ({ id: id as string, slug: id as string })),
      ...settings.tags.filter(({ id }) => !settings.changes[id]?.deleted).map(({ id, slug }) => ({ id, slug })),
    ],
    [settings],
  );
  const [index, setIndex] = useState<CardRoleIndex>();
  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await loadRoleLists(db);
      const current = saved && toIndex(saved.lists, wanted);
      if (current && active) setIndex(current);
      const missing = wanted.filter(({ id }) => !saved?.lists[id]?.length);
      const stale = !saved || Date.now() - Date.parse(saved.updatedAt) >= maxAge;
      if (missing.length === 0 && !stale) return;
      // Only the roles without a list download now; a month-old set downloads again in full.
      refreshing ??= download(db, stale ? wanted : missing).finally(() => (refreshing = undefined));
      await refreshing;
      const fresh = toIndex((await loadRoleLists(db))?.lists ?? {}, wanted);
      if (fresh && active) setIndex(fresh);
    })().catch(() => {
      // Offline or Scryfall unavailable: cards show without default roles until the next try.
    });
    return () => {
      active = false;
    };
  }, [db, wanted]);
  return index;
}
