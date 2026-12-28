import type { SupabaseClient } from '@supabase/supabase-js';

import { readSyncConfig } from './config';

/**
 * Friends who are accounts: invite links, accepting them, approving games and matching decks. These
 * call the server's functions (supabase/migrations/20261228160000_friends_and_approval.sql), because
 * each one changes something that belongs to two accounts, which the app can't write itself.
 */

/** The link to send a friend. The address comes from one setting (`EXPO_PUBLIC_INVITE_URL`). */
export function inviteLink(token: string, base = readSyncConfig().inviteBaseUrl): string {
  return `${base}/invite/${token}`;
}

/** The secret in a pasted link, or the text itself when it is only the secret. */
export function inviteToken(text: string): string | undefined {
  return /\b([0-9a-f]{64})\b/i.exec(text)?.[1]?.toLowerCase();
}

export type InviteStatus = 'ok' | 'accepted' | 'used' | 'expired' | 'unknown';

export interface InvitePreview {
  status: InviteStatus;
  inviterName: string;
  friendName: string;
  /** Games waiting for approval once this is accepted. */
  games: number;
}

export interface InviteAccepted {
  inviterName: string;
  /** The friend entry made (or connected) in the accepting account. */
  myFriendId: string;
}

/** A plain sentence for a server error, from the code the invite functions raise. */
export function describeInviteError(reason: unknown): string {
  const text = reason instanceof Error ? reason.message : typeof reason === 'object' && reason && 'message' in reason ? String((reason as { message: unknown }).message) : String(reason);
  if (text.includes('invite_unknown')) return 'This invite link isn’t valid. Ask your friend to send a new one.';
  if (text.includes('invite_used')) return 'This invite was already used. Ask your friend to send a new one.';
  if (text.includes('invite_expired')) return 'This invite has expired (they last 7 days). Ask your friend to send a new one.';
  if (text.includes('invite_own')) return 'This is your own invite. Send it to your friend instead.';
  if (text.includes('invite_already_friends')) return 'You’re already connected with this person.';
  if (text.includes('Sign in first')) return 'Sign in first.';
  return text || 'Something went wrong.';
}

function need(supabase: SupabaseClient | null): SupabaseClient {
  if (!supabase) throw new Error('Sync isn’t set up in this build, so friends can’t be connected.');
  return supabase;
}

async function call<T>(supabase: SupabaseClient | null, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await need(supabase).rpc(name, args);
  if (error) throw new Error(describeInviteError(error));
  return data as T;
}

/** Makes (or replaces) a friend's invite link. */
export async function createInviteLink(supabase: SupabaseClient | null, friendId: string): Promise<string> {
  return inviteLink(await call<string>(supabase, 'create_invite', { friend: friendId }));
}

export async function previewInvite(supabase: SupabaseClient | null, token: string): Promise<InvitePreview> {
  const rows = await call<{ status: InviteStatus; inviter_name: string | null; friend_name: string | null; games: number | null }[]>(supabase, 'preview_invite', { token });
  const row = rows[0];
  return { status: row?.status ?? 'unknown', inviterName: row?.inviter_name ?? 'Someone', friendName: row?.friend_name ?? '', games: row?.games ?? 0 };
}

/** Accepts an invite. `existingFriend` connects a friend you already have instead of adding a new one. */
export async function acceptInvite(supabase: SupabaseClient | null, token: string, existingFriend?: string): Promise<InviteAccepted> {
  const result = await call<{ inviter_name: string; my_friend_id: string }>(supabase, 'accept_invite', { token, existing_friend: existingFriend ?? null });
  return { inviterName: result.inviter_name, myFriendId: result.my_friend_id };
}

/** Brings a connected friend's decks up to date (new decks, names, art) as shortcuts in your account. */
export function refreshFriendDecks(supabase: SupabaseClient | null, friendId: string): Promise<void> {
  return call<void>(supabase, 'refresh_friend_decks', { friend: friendId });
}

export function respondToGame(supabase: SupabaseClient | null, gameId: string, approve: boolean): Promise<void> {
  return call<void>(supabase, 'respond_to_game', { game: gameId, approve });
}

export function approveAllGames(supabase: SupabaseClient | null): Promise<number> {
  return call<number>(supabase, 'approve_all_games', {});
}

/**
 * Matches a deck a friend saved for you to one of your real decks. A deck you've just made here
 * may not have reached the account yet, so this tries again for a few seconds.
 */
export async function matchShortcut(supabase: SupabaseClient | null, shortcutId: string, deckId: string | null, wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call<void>(supabase, 'link_opponent_deck', { shortcut: shortcutId, target_deck: deckId });
    } catch (reason) {
      const notThereYet = reason instanceof Error && reason.message.includes('not on your account');
      if (!notThereYet || attempt >= 12) throw reason;
      await wait(1500);
    }
  }
}
