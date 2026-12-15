import type { SupabaseClient } from '@supabase/supabase-js';

import { readEnabledProviders } from './enabled-providers';
import { type SocialProvider, type SocialResult, describeSocialError } from './sign-in-methods';

/**
 * Sign in with Apple and Google in the web app. The page goes to Apple or Google
 * and comes back to Settings signed in: full-page redirects, because the web
 * app's strict cross-origin headers (needed for its database) break sign-in
 * pop-ups. Supabase finishes the sign-in when the page loads again
 * (detectSessionInUrl in supabase.ts).
 */

export async function offeredProviders(): Promise<SocialProvider[]> {
  return readEnabledProviders();
}

const providerKey = 'cluestone.signInProvider';

export async function continueWith(supabase: SupabaseClient, provider: SocialProvider, mode: 'sign-in' | 'link'): Promise<SocialResult> {
  const redirectTo = `${window.location.origin}/settings`;
  // Remembered across the trip, to name the right company if it comes back with a problem.
  window.sessionStorage.setItem(providerKey, provider);
  const { error } =
    mode === 'link'
      ? await supabase.auth.linkIdentity({ provider, options: { redirectTo } })
      : await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
  if (error) return { status: 'failed', message: describeSocialError(error, provider, mode === 'link') };
  return { status: 'redirecting' };
}

/** The web can't show Apple's sheet, so deleting here can't revoke Apple's access (the person is told how). */
export const canRevokeApple = false;

export async function appleCodeForDeletion(): Promise<{ code: string } | { cancelled: true } | { problem: string }> {
  return { problem: 'unsupported' };
}

// When Apple or Google sends the page back with a problem (for example, that
// identity already belongs to another account), the reason is in the address.
// It's read once, as the app starts, and the address is tidied up.
let redirectProblem: string | undefined;
if (typeof window !== 'undefined') {
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const description = params.get('error_description') ?? hash.get('error_description');
  const code = params.get('error_code') ?? hash.get('error_code') ?? undefined;
  if (description) {
    const provider: SocialProvider = window.sessionStorage.getItem(providerKey) === 'apple' ? 'apple' : 'google';
    redirectProblem = code ? describeSocialError({ code, message: description }, provider, true) : description;
  }
}

/** A problem Apple or Google reported when the page came back, once. */
export function takeRedirectProblem(): string | undefined {
  const problem = redirectProblem;
  redirectProblem = undefined;
  return problem;
}

/**
 * The sign-in leftovers (?code=… or ?error=…) still in the address, for the
 * Settings screen to remove once Supabase has read them. (Expo Router keeps its
 * own copy of the address, so it has to be changed through the router.)
 */
export function signInLeftovers(): string[] {
  if (typeof window === 'undefined') return [];
  const params = new URLSearchParams(window.location.search);
  return ['code', 'error', 'error_code', 'error_description', 'state'].filter((key) => params.has(key));
}
