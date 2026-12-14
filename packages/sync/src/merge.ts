/**
 * First sign-in when the account already has data and this device has its own (docs/accounts-and-sync-plan.md,
 * "First sign-in on a device", case B). The account wins; this device's data is matched to it where it
 * can be and added where it can't, so nothing doubles up and nothing is lost:
 *
 * | What | How it merges |
 * | Your profile | The account's profile; this device's rows move onto it. |
 * | Friends | Same name (letter case, spacing and curly quotes ignored) = same friend. |
 * | Friend's-deck shortcuts | Same friend and same deck name = same shortcut. |
 * | Card tags | A custom status or role with the same label is the same one. |
 * | Settings | The account's value is kept. |
 * | Decks | Same name = a pair the person chooses to merge or keep both. Merging keeps the account's list, moves this device's games onto the account's latest list, and combines notes and tags. |
 * | Games | Same id = same game. Others are added. |
 *
 * The merge changes only this device's database (ids are rewritten to the account's) and the few
 * account rows it combines; everything else reaches the account through `uploadEverything`.
 */
import { type SqlDatabase, booleanColumns, syncTables } from '@cluestone/db';
import type { SupabaseClient } from '@supabase/supabase-js';

/** A name for matching: case, extra spaces and curly quotes don't matter. */
export function matchName(name: string): string {
  return name
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

interface Named {
  id: string;
  name: string;
}

export interface DeckPair {
  localId: string;
  accountId: string;
  name: string;
  /** Games on this device played with the local deck. */
  localGames: number;
  localCards: number;
  accountCards: number;
}

export interface MergePlan {
  /** Decks with the same name on both sides, for the person to decide on. */
  pairs: DeckPair[];
}

export type DeckChoice = 'merge' | 'keep-both';

export interface MergeReport {
  gamesAdded: number;
  decksMerged: number;
  decksAdded: number;
  friendsMatched: number;
  friendsAdded: number;
}

interface AccountSnapshot {
  selfId: string;
  guests: Named[];
  opponentDecks: { id: string; guest_profile_id: string; name: string }[];
  decks: Named[];
  /** The account's rows for decks and lists, in full, so merged decks can be present on this device before the download. */
  deckRows: Map<string, Record<string, unknown>>;
  revisionRows: Map<string, Record<string, unknown>>;
  /** Each deck's newest revision. */
  latestRevision: Map<string, string>;
  statusLabels: Set<string>;
  roleLabels: Set<string>;
  settingKeys: Set<string>;
  gameIds: Set<string>;
  annotations: { id: string; deck_id: string; oracle_id: string; statuses: string; added_roles: string; removed_roles: string; note: string | null }[];
  categories: { id: string; deck_id: string; name: string }[];
}

/** The rows a query returns, or an error saying what couldn't be read. */
async function rows<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>, what: string): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(`Could not read ${what}: ${error.message}`);
  return (data ?? []) as T[];
}

async function readAccount(supabase: SupabaseClient, userId: string): Promise<AccountSnapshot> {
  const own = (table: string, columns: string) => supabase.from(table).select(columns).eq('owner_id', userId);
  const profiles = await rows<{ id: string; kind: string; display_name: string }>(own('profile', 'id, kind, display_name'), 'profiles');
  const self = profiles.find((profile) => profile.kind === 'account');
  if (!self) throw new Error('The account has no profile yet.');
  const columnsOf = (table: string) => syncTables.find((candidate) => candidate.name === table)!.columns.join(', ');
  const deckRows = await rows<Record<string, unknown> & Named>(own('deck', columnsOf('deck')), 'decks');
  const decks = deckRows;
  const revisionList = await rows<Record<string, unknown> & { id: string; deck_id: string; number: number }>(own('deck_revision', columnsOf('deck_revision')), 'deck lists');
  const revisions = revisionList;
  const latestRevision = new Map<string, string>();
  const latestNumber = new Map<string, number>();
  for (const revision of revisions) {
    if (revision.number > (latestNumber.get(revision.deck_id) ?? 0)) {
      latestNumber.set(revision.deck_id, revision.number);
      latestRevision.set(revision.deck_id, revision.id);
    }
  }
  const labels = async (table: string) =>
    new Set((await rows<{ label: string }>(own(table, 'label'), table)).map((row) => matchName(row.label)));
  return {
    selfId: self.id,
    guests: profiles.filter((profile) => profile.kind === 'guest').map((profile) => ({ id: profile.id, name: profile.display_name })),
    opponentDecks: await rows<{ id: string; guest_profile_id: string; name: string }>(own('opponent_deck', 'id, guest_profile_id, name'), 'friends’ decks'),
    decks,
    deckRows: new Map(deckRows.map((row) => [row.id, row])),
    revisionRows: new Map(revisionList.map((row) => [row.id, row])),
    latestRevision,
    statusLabels: await labels('custom_card_status'),
    roleLabels: await labels('custom_card_role'),
    settingKeys: new Set((await rows<{ key: string }>(own('app_setting', 'key'), 'settings')).map((row) => row.key)),
    gameIds: new Set((await rows<{ id: string }>(supabase.from('game').select('id'), 'games')).map((row) => row.id)),
    annotations: await rows<AccountSnapshot['annotations'][number]>(own('deck_card_annotation', 'id, deck_id, oracle_id, statuses, added_roles, removed_roles, note'), 'card notes'),
    categories: await rows<AccountSnapshot['categories'][number]>(own('deck_maybeboard_category', 'id, deck_id, name'), 'maybeboard groups'),
  };
}

/** Puts a row from the account into this device's table (as the download would), unless it is there already. */
async function ensureRow(db: SqlDatabase, table: string, row: Record<string, unknown> | undefined): Promise<void> {
  if (!row) return;
  const columns = syncTables.find((candidate) => candidate.name === table)!.columns;
  const booleans = booleanColumns[table] ?? [];
  const values = columns.map((column) => {
    const value = row[column] ?? null;
    return booleans.includes(column) && typeof value === 'boolean' ? (value ? 1 : 0) : value;
  });
  await db.runAsync(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ON CONFLICT (id) DO NOTHING`,
    values as never[],
  );
}

/** Pairs each local deck with the account deck of the same name (each account deck is used once). */
function pairDecks(local: Named[], account: Named[]): { local: Named; account: Named }[] {
  const free = new Map<string, Named[]>();
  for (const deck of account) free.set(matchName(deck.name), [...(free.get(matchName(deck.name)) ?? []), deck]);
  const pairs: { local: Named; account: Named }[] = [];
  for (const deck of local) {
    const match = free.get(matchName(deck.name))?.shift();
    if (match) pairs.push({ local: deck, account: match });
  }
  return pairs;
}

async function countCards(supabase: SupabaseClient, revisionId: string | undefined): Promise<number> {
  if (!revisionId) return 0;
  const { count } = await supabase.from('deck_entry').select('id', { count: 'exact', head: true }).eq('revision_id', revisionId);
  return count ?? 0;
}

const localDecks = (db: SqlDatabase) => db.getAllAsync<Named>('SELECT id, name FROM deck ORDER BY name, id', []);

/** What the person has to decide: the decks that exist on both sides. */
export async function planMerge(db: SqlDatabase, supabase: SupabaseClient, userId: string): Promise<MergePlan> {
  const account = await readAccount(supabase, userId);
  const pairs = pairDecks(await localDecks(db), account.decks);
  const result: DeckPair[] = [];
  for (const pair of pairs) {
    const games = await db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(DISTINCT game_seat.game_id) AS count FROM game_seat JOIN deck_revision ON deck_revision.id = game_seat.deck_revision_id WHERE deck_revision.deck_id = ?`,
      [pair.local.id],
    );
    const cards = await db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM deck_entry WHERE revision_id = (SELECT id FROM deck_revision WHERE deck_id = ? ORDER BY number DESC LIMIT 1)`,
      [pair.local.id],
    );
    result.push({
      localId: pair.local.id,
      accountId: pair.account.id,
      name: pair.local.name,
      localGames: games?.count ?? 0,
      localCards: cards?.count ?? 0,
      accountCards: await countCards(supabase, account.latestRevision.get(pair.account.id)),
    });
  }
  return { pairs: result };
}

function list(json: string | null): string[] {
  try {
    const value: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

/** Both notes, one after the other, unless they are the same. */
function joinNotes(account: string | null, local: string | null): string | null {
  if (!local || local === account) return account;
  if (!account) return local;
  return `${account}\n\n${local}`;
}

/**
 * Makes this device's database line up with the account (see the table at the top). Afterwards run
 * `uploadEverything(…, true)` to send what the account doesn't have, then connect.
 */
export async function applyMerge(
  db: SqlDatabase,
  supabase: SupabaseClient,
  userId: string,
  choices: Record<string, DeckChoice>,
): Promise<MergeReport> {
  const account = await readAccount(supabase, userId);
  const report: MergeReport = { gamesAdded: 0, decksMerged: 0, decksAdded: 0, friendsMatched: 0, friendsAdded: 0 };
  const accountUpdates: { id: string; fields: Record<string, unknown> }[] = [];

  await db.transaction(async (tx) => {
    // Your profile: this device's rows move onto the account's.
    const self = await tx.getFirstAsync<{ id: string }>("SELECT id FROM profile WHERE kind = 'self'", []);
    if (self && self.id !== account.selfId) {
      for (const [table, column] of [['deck', 'profile_id'], ['custom_card_status', 'profile_id'], ['custom_card_role', 'profile_id'], ['game_seat', 'profile_id']] as const) {
        await tx.runAsync(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, [account.selfId, self.id]);
      }
      await tx.runAsync('UPDATE profile SET id = ? WHERE id = ?', [account.selfId, self.id]);
    }

    // Friends, by name.
    const guests = await tx.getAllAsync<{ id: string; display_name: string }>("SELECT id, display_name FROM profile WHERE kind = 'guest' ORDER BY display_name, id", []);
    const freeGuests = new Map<string, Named[]>();
    for (const guest of account.guests) freeGuests.set(matchName(guest.name), [...(freeGuests.get(matchName(guest.name)) ?? []), guest]);
    for (const guest of guests) {
      const match = freeGuests.get(matchName(guest.display_name))?.shift();
      if (!match) {
        report.friendsAdded += 1;
        continue;
      }
      report.friendsMatched += 1;
      if (match.id === guest.id) continue;
      await tx.runAsync('UPDATE game_seat SET profile_id = ? WHERE profile_id = ?', [match.id, guest.id]);
      await tx.runAsync('UPDATE opponent_deck SET guest_profile_id = ? WHERE guest_profile_id = ?', [match.id, guest.id]);
      await tx.runAsync('UPDATE profile SET id = ? WHERE id = ?', [match.id, guest.id]);
    }

    // Friends' decks: same friend and name.
    const freeShortcuts = new Map<string, string[]>();
    for (const deck of account.opponentDecks) {
      const key = `${deck.guest_profile_id}|${matchName(deck.name)}`;
      freeShortcuts.set(key, [...(freeShortcuts.get(key) ?? []), deck.id]);
    }
    const shortcuts = await tx.getAllAsync<{ id: string; guest_profile_id: string; name: string }>('SELECT id, guest_profile_id, name FROM opponent_deck ORDER BY id', []);
    for (const shortcut of shortcuts) {
      const match = freeShortcuts.get(`${shortcut.guest_profile_id}|${matchName(shortcut.name)}`)?.shift();
      if (!match || match === shortcut.id) continue;
      await tx.runAsync('UPDATE game_seat SET opponent_deck_id = ? WHERE opponent_deck_id = ?', [match, shortcut.id]);
      await tx.runAsync('UPDATE opponent_deck SET id = ? WHERE id = ?', [match, shortcut.id]);
    }

    // Card tags: tags are stored on cards by label, so a label the account has already is simply dropped here.
    for (const [table, labels] of [['custom_card_status', account.statusLabels], ['custom_card_role', account.roleLabels]] as const) {
      for (const row of await tx.getAllAsync<{ id: string; label: string }>(`SELECT id, label FROM ${table}`, [])) {
        if (labels.has(matchName(row.label))) await tx.runAsync(`DELETE FROM ${table} WHERE id = ?`, [row.id]);
      }
    }

    // Settings: the account's value is kept.
    for (const key of account.settingKeys) await tx.runAsync('DELETE FROM app_setting WHERE key = ?', [key]);

    // Decks with the same name on both sides.
    const before = await localDecks(tx);
    const pairs = pairDecks(before, account.decks);
    const pairedLocal = new Set(pairs.map((pair) => pair.local.id));
    for (const pair of pairs) {
      if ((choices[pair.local.id] ?? 'merge') === 'keep-both') {
        report.decksAdded += 1;
        continue;
      }
      report.decksMerged += 1;
      const accountDeck = pair.account.id;
      const latest = account.latestRevision.get(accountDeck);
      // The account's deck and its latest list are put in place here, so this device's games and notes can point at them.
      await ensureRow(tx, 'deck', account.deckRows.get(accountDeck));
      if (latest) await ensureRow(tx, 'deck_revision', account.revisionRows.get(latest));
      if (latest) {
        await tx.runAsync(
          'UPDATE game_seat SET deck_revision_id = ? WHERE deck_revision_id IN (SELECT id FROM deck_revision WHERE deck_id = ?)',
          [latest, pair.local.id],
        );
      }
      // Maybeboard groups: the account's group of the same name, else this device's group moves across.
      const accountCategories = account.categories.filter((category) => category.deck_id === accountDeck);
      const categoryMap = new Map<string, string>();
      for (const category of await tx.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM deck_maybeboard_category WHERE deck_id = ?', [pair.local.id])) {
        const match = accountCategories.find((candidate) => matchName(candidate.name) === matchName(category.name));
        if (match) {
          categoryMap.set(category.id, match.id);
          await tx.runAsync('DELETE FROM deck_maybeboard_category WHERE id = ?', [category.id]);
        } else {
          await tx.runAsync('UPDATE deck_maybeboard_category SET deck_id = ? WHERE id = ?', [accountDeck, category.id]);
        }
      }
      // Notes and tags: combined where both sides have them, moved across otherwise.
      const accountNotes = account.annotations.filter((annotation) => annotation.deck_id === accountDeck);
      const localNotes = await tx.getAllAsync<{ id: string; oracle_id: string; statuses: string; added_roles: string; removed_roles: string; note: string | null; maybeboard_category_id: string | null }>(
        'SELECT id, oracle_id, statuses, added_roles, removed_roles, note, maybeboard_category_id FROM deck_card_annotation WHERE deck_id = ?',
        [pair.local.id],
      );
      for (const annotation of localNotes) {
        const category = annotation.maybeboard_category_id ? (categoryMap.get(annotation.maybeboard_category_id) ?? annotation.maybeboard_category_id) : null;
        const existing = accountNotes.find((candidate) => candidate.oracle_id === annotation.oracle_id);
        if (!existing) {
          await tx.runAsync('UPDATE deck_card_annotation SET deck_id = ?, maybeboard_category_id = ? WHERE id = ?', [accountDeck, category, annotation.id]);
          continue;
        }
        accountUpdates.push({
          id: existing.id,
          fields: {
            statuses: JSON.stringify(union(list(existing.statuses), list(annotation.statuses))),
            added_roles: JSON.stringify(union(list(existing.added_roles), list(annotation.added_roles))),
            removed_roles: JSON.stringify(union(list(existing.removed_roles), list(annotation.removed_roles))),
            note: joinNotes(existing.note, annotation.note),
          },
        });
        await tx.runAsync('DELETE FROM deck_card_annotation WHERE id = ?', [annotation.id]);
      }
      await tx.runAsync('DELETE FROM deck WHERE id = ?', [pair.local.id]);
    }
    report.decksAdded += before.filter((deck) => !pairedLocal.has(deck.id)).length;

    const games = await tx.getAllAsync<{ id: string }>('SELECT id FROM game', []);
    report.gamesAdded = games.filter((game) => !account.gameIds.has(game.id)).length;
  });

  for (const update of accountUpdates) {
    const { error } = await supabase.from('deck_card_annotation').update(update.fields).eq('id', update.id);
    if (error) throw new Error(`Could not combine card notes: ${error.message}`);
  }
  return report;
}

/** A short plain sentence for the merge report: "12 games added, 2 decks merged, 1 friend added". */
export function describeMerge(report: MergeReport): string {
  const parts: string[] = [];
  const count = (number: number, one: string, many: string) => `${number} ${number === 1 ? one : many}`;
  if (report.gamesAdded) parts.push(`${count(report.gamesAdded, 'game', 'games')} added`);
  if (report.decksAdded) parts.push(`${count(report.decksAdded, 'deck', 'decks')} added`);
  if (report.decksMerged) parts.push(`${count(report.decksMerged, 'deck', 'decks')} merged`);
  if (report.friendsAdded) parts.push(`${count(report.friendsAdded, 'friend', 'friends')} added`);
  if (report.friendsMatched) parts.push(`${count(report.friendsMatched, 'friend', 'friends')} matched`);
  return parts.length ? parts.join(', ') : 'Nothing needed adding.';
}
