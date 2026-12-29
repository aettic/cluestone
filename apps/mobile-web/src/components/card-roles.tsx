import {
  type CustomCardRole,
  deleteBuiltInRole,
  deleteCustomRole,
  addScryfallTagRole,
  loadRoleSettings,
  removeScryfallTagRole,
  saveBuiltInRole,
  saveCustomRole,
} from '@cluestone/db';
import { type DeckCard, type RoleSettings, roleDefinitions } from '@cluestone/domain';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { readSelfProfile, useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';

interface CardRoles {
  settings: Required<RoleSettings>;
  /** Counts changes, so screens showing cards can reload after a rename or delete. */
  revision: number;
  /** The roles to offer for these cards: your defaults and custom roles, with your labels. */
  define: (cards: readonly Pick<DeckCard, 'addedRoles'>[]) => Map<string, string>;
  /** `previousLabel`: the label cards use now, when renaming a custom role. */
  saveCustom: (role: CustomCardRole, previousLabel?: string) => Promise<void>;
  removeCustom: (label: string) => Promise<void>;
  saveBuiltIn: (id: string, label: string) => Promise<void>;
  removeBuiltIn: (id: string) => Promise<void>;
  /** Makes a Scryfall oracle tag a role. */
  addTag: (tag: { slug: string; label: string; tagId?: string }) => Promise<void>;
}

const empty: Required<RoleSettings> = { changes: {}, custom: [], tags: [] };

const CardRolesContext = createContext<CardRoles>({
  settings: empty,
  revision: 0,
  define: (cards) => roleDefinitions(cards),
  saveCustom: async () => {},
  removeCustom: async () => {},
  saveBuiltIn: async () => {},
  removeBuiltIn: async () => {},
  addTag: async () => {},
});

/** Your card roles (the default ones renamed or deleted, and your own), shared by every deck. */
export function CardRolesProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const [settings, setSettings] = useState(empty);
  const [revision, setRevision] = useState(0);
  const profileId = useCallback(async () => {
    const profile = await readSelfProfile(db);
    if (!profile) throw new Error('Your profile is missing.');
    return profile.id;
  }, [db]);
  useEffect(() => {
    const load = () =>
      profileId()
        .then((id) => loadRoleSettings(db, id))
        .then(setSettings, () => {});
    load();
    return onDataChanged(() => void load());
  }, [db, profileId, revision]);
  const bump = () => setRevision((count) => count + 1);
  const value = useMemo<CardRoles>(
    () => ({
      settings,
      revision,
      define: (cards) => roleDefinitions(cards, settings),
      saveCustom: async (role, previousLabel) => {
        await saveCustomRole(db, await profileId(), role, previousLabel);
        bump();
      },
      removeCustom: async (label) => {
        const id = (await db.getFirstAsync<{ id: string }>('SELECT id FROM custom_card_role WHERE lower(label) = lower(?)', [label]))?.id;
        await deleteCustomRole(db, id, label);
        bump();
      },
      saveBuiltIn: async (id, label) => {
        await saveBuiltInRole(db, await profileId(), id, label);
        bump();
      },
      removeBuiltIn: async (id) => {
        if (id.startsWith('otag:')) await removeScryfallTagRole(db, id);
        else await deleteBuiltInRole(db, id);
        bump();
      },
      addTag: async (tag) => {
        await addScryfallTagRole(db, await profileId(), tag);
        bump();
      },
    }),
    [db, profileId, settings, revision],
  );
  return <CardRolesContext.Provider value={value}>{children}</CardRolesContext.Provider>;
}

export function useCardRoles(): CardRoles {
  return useContext(CardRolesContext);
}
