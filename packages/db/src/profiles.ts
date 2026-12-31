import type { SqlDatabase } from './migrate';
import type { ProfileRow } from './rows';

/**
 * Returns "your" profile, creating it on first run. No account is needed:
 * signing in later only attaches an account to this profile.
 */
export async function ensureSelfProfile(
  db: SqlDatabase,
  newId: () => string,
  now: () => Date = () => new Date(),
): Promise<ProfileRow> {
  const existing = await db.getFirstAsync<ProfileRow>("SELECT * FROM profile WHERE kind = 'self'", []);
  if (existing) return existing;
  const timestamp = now().toISOString();
  const profile: ProfileRow = {
    id: newId(),
    account_id: null,
    kind: 'self',
    display_name: 'You',
    profile_icon: null,
    art: null,
    color: null,
    removed_at: null,
    owner_id: null,
    linked_account_id: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await db.runAsync(
    'INSERT INTO profile (id, account_id, kind, display_name, profile_icon, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [profile.id, profile.account_id, profile.kind, profile.display_name, profile.profile_icon, profile.created_at, profile.updated_at],
  );
  return profile;
}
