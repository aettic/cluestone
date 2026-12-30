import {
  type CustomCardRole,
  deleteBuiltInRole,
  deleteCustomRole,
  type RoleScope,
  addDeckRole,
  addScryfallTagRole,
  loadRoleScope,
  setRoleUniversal,
  loadRoleSettings,
  removeScryfallTagRole,
  saveBuiltInRole,
  saveCustomRole,
} from '@cluestone/db';
import { type DeckCard, type RoleSettings, roleDefinitions, rolesUsedIn } from '@cluestone/domain';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { readSelfProfile, useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';

interface CardRoles {
  settings: Required<RoleSettings>;
  /** Counts changes, so screens showing cards can reload after a rename or delete. */
  revision: number;
  scope: RoleScope;
  /** Every role in your library, with your labels: defaults, Scryfall tags and custom roles. */
  define: (cards: readonly Pick<DeckCard, 'addedRoles'>[]) => Map<string, string>;
  /**
   * The roles that show in one deck: those for all decks, those added to this deck, and any a card in it has by hand.
   * Without a deck id, every role.
   */
  defineFor: (deckId: string | undefined) => (cards: readonly Pick<DeckCard, 'addedRoles' | 'removedRoles'>[]) => Map<string, string>;
  setUniversal: (id: string, on: boolean) => Promise<void>;
  /** Adds a role to a deck, so it shows there. */
  addToDeck: (deckId: string, id: string) => Promise<void>;
  /** `previousLabel`: the label cards use now, when renaming a custom role. */
  saveCustom: (role: CustomCardRole, previousLabel?: string) => Promise<void>;
  removeCustom: (label: string) => Promise<void>;
  saveBuiltIn: (id: string, label: string) => Promise<void>;
  removeBuiltIn: (id: string) => Promise<void>;
  /** Makes a Scryfall oracle tag a role. */
  addTag: (tag: { slug: string; label: string; tagId?: string }) => Promise<void>;
}

const empty: Required<RoleSettings> = { changes: {}, custom: [], tags: [] };
const noScope: RoleScope = { universal: [], decks: {} };

const CardRolesContext = createContext<CardRoles>({
  settings: empty,
  scope: noScope,
  revision: 0,
  define: (cards) => roleDefinitions(cards),
  defineFor: () => (cards) => roleDefinitions(cards),
  setUniversal: async () => {},
  addToDeck: async () => {},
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
  const [scope, setScope] = useState(noScope);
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
    const loadScope = () => loadRoleScope(db).then(setScope, () => {});
    load();
    loadScope();
    return onDataChanged(() => {
      void load();
      void loadScope();
    });
  }, [db, profileId, revision]);
  const bump = () => setRevision((count) => count + 1);
  const value = useMemo<CardRoles>(
    () => ({
      settings,
      scope,
      revision,
      define: (cards) => roleDefinitions(cards, settings),
      defineFor: (deckId) => (cards) => {
        const all = roleDefinitions(cards, settings);
        if (!deckId) return all;
        const shown = new Set([...scope.universal, ...(scope.decks[deckId] ?? []), ...rolesUsedIn(cards)]);
        return new Map([...all].filter(([id]) => shown.has(id)));
      },
      setUniversal: async (id, on) => {
        await setRoleUniversal(db, id, on);
        bump();
      },
      addToDeck: async (deckId, id) => {
        await addDeckRole(db, deckId, id);
        bump();
      },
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
    [db, profileId, settings, scope, revision],
  );
  return <CardRolesContext.Provider value={value}>{children}</CardRolesContext.Provider>;
}

export function useCardRoles(): CardRoles {
  return useContext(CardRolesContext);
}
