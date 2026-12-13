import { loadRoleLists, saveRoleLists } from '@cluestone/db';
import { CardRoleIndex, type CardRoleLists, cardRoles } from '@cluestone/domain';
import { useSQLiteContext } from 'expo-sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { scryfall } from '@/data/scryfall';

/** Role lists are downloaded again after a month, as in the plugin. */
const maxAge = 30 * 24 * 60 * 60 * 1000;

let refreshing: Promise<CardRoleIndex | undefined> | undefined;

function toIndex(lists: Record<string, string[]>): CardRoleIndex | undefined {
  if (cardRoles.some(({ id }) => !lists[id]?.length)) return undefined;
  return new CardRoleIndex(lists as unknown as CardRoleLists);
}

async function download(db: SQLiteDatabase): Promise<CardRoleIndex | undefined> {
  const lists: Record<string, string[]> = {};
  for (const { id } of cardRoles) {
    const names = await scryfall.cardNamesWithRole(id);
    if (names.length === 0) throw new Error('Scryfall returned an empty role list.');
    lists[id] = names;
  }
  await saveRoleLists(db, lists, new Date().toISOString());
  return toIndex(lists);
}

/**
 * The default card roles from Scryfall Tagger. The saved lists show right
 * away; when they're missing or a month old, new ones download in the
 * background (about a minute, once a month) and replace them.
 */
export function useCardRoleIndex(): CardRoleIndex | undefined {
  const db = useSQLiteContext();
  const [index, setIndex] = useState<CardRoleIndex>();
  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await loadRoleLists(db);
      const current = saved && toIndex(saved.lists);
      if (current && active) setIndex(current);
      if (current && saved && Date.now() - Date.parse(saved.updatedAt) < maxAge) return;
      refreshing ??= download(db).finally(() => (refreshing = undefined));
      const fresh = await refreshing;
      if (fresh && active) setIndex(fresh);
    })().catch(() => {
      // Offline or Scryfall unavailable: cards show without default roles until the next try.
    });
    return () => {
      active = false;
    };
  }, [db]);
  return index;
}
