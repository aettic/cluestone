import type { SupabaseClient } from '@supabase/supabase-js';

import { readSyncConfig } from './config';

/**
 * Sharing a deck by link: a read-only page at cluestone.app/deck/<secret> that anyone can open, signed in or
 * not. The server functions are in supabase/migrations/20261231210000_deck_share_links.sql. The page shows the
 * deck's current card list, so it follows the deck as it changes.
 */

export function deckShareLink(token: string, base = readSyncConfig().inviteBaseUrl): string {
  return `${base}/deck/${token}`;
}

/** The secret in a pasted link, or in the address's last part. */
export function deckShareToken(text: string): string | undefined {
  return /\b([0-9a-f]{64})\b/i.exec(text)?.[1]?.toLowerCase();
}

/** One card line of a shared deck. */
export interface SharedEntry {
  printingId: string;
  quantity: number;
  finish: 'nonfoil' | 'foil' | 'etched';
  section: 'main' | 'maybeboard' | 'tokens';
  commander: boolean;
}

export interface SharedDeck {
  name: string;
  owner: string;
  artwork: string | null;
  bracket: number | null;
  colorIdentity: string[] | null;
  overview: string | null;
  primer: string | null;
  /** The card roles added or removed by hand, by Oracle card. */
  annotations: { oracleId: string; addedRoles: string[]; removedRoles: string[] }[];
  /** The owner's role settings that matter here, by setting name (`builtin-role:<id>`, `otag-roles`, `universal-roles`, `deck-roles:<deck>`). */
  roleSettings: Record<string, unknown>;
  tags: string[];
  updatedAt: string;
  entries: SharedEntry[];
}

function need(supabase: SupabaseClient | null): SupabaseClient {
  if (!supabase) throw new Error('Sync isn’t set up in this build, so decks can’t be shared.');
  return supabase;
}

/** A plain sentence for a server error from the share functions. */
export function describeShareError(reason: unknown): string {
  const text = reason instanceof Error ? reason.message : typeof reason === 'object' && reason && 'message' in reason ? String((reason as { message: unknown }).message) : String(reason);
  if (text.includes('deck_not_synced')) return 'This deck hasn’t reached your account yet. Wait a moment for sync to finish, then try again.';
  if (text.includes('Sign in first')) return 'Sign in first.';
  return text || 'Something went wrong.';
}

async function call<T>(supabase: SupabaseClient | null, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await need(supabase).rpc(name, args);
  if (error) throw new Error(describeShareError(error));
  return data as T;
}

/** The link's secret for a deck, or null while it isn't shared. */
export function currentShareToken(supabase: SupabaseClient | null, deckId: string): Promise<string | null> {
  return call<string | null>(supabase, 'deck_share_token', { deck: deckId });
}

/** Starts sharing a deck (or returns its existing secret). */
export function startSharing(supabase: SupabaseClient | null, deckId: string): Promise<string> {
  return call<string>(supabase, 'share_deck', { deck: deckId });
}

/** Stops sharing: the link stops working at once. */
export async function stopSharing(supabase: SupabaseClient | null, deckId: string): Promise<void> {
  await call<void>(supabase, 'unshare_deck', { deck: deckId });
}

/** What the shared page shows; null when the link isn't valid (any more). */
export async function fetchSharedDeck(supabase: SupabaseClient | null, token: string): Promise<SharedDeck | null> {
  return call<SharedDeck | null>(supabase, 'get_shared_deck', { token });
}
