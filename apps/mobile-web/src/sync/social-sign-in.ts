import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

import { readGoogleClientIds } from './config';
import { readEnabledProviders } from './enabled-providers';
import { type SocialProvider, type SocialResult, describeSocialError } from './sign-in-methods';

/**
 * Sign in with Apple and Google on iPhone and iPad, using each company's own
 * sign-in sheet; the web version is social-sign-in.web.ts. The sheet hands back
 * a signed "ID token", which Supabase checks and turns into a Cluestone session
 * (or, when adding a sign-in method, attaches to the account you're signed in to).
 *
 * Both libraries are native code that only exists in a development build made
 * after they were added, so they're loaded only when needed: an older build
 * simply doesn't show the buttons.
 */

type AppleModule = typeof import('expo-apple-authentication');
type GoogleModule = typeof import('@react-native-google-signin/google-signin');

async function loadApple(): Promise<AppleModule | null> {
  if (Platform.OS !== 'ios') return null;
  try {
    const apple = await import('expo-apple-authentication');
    return (await apple.isAvailableAsync()) ? apple : null;
  } catch {
    return null;
  }
}

async function loadGoogle(): Promise<GoogleModule | null> {
  const ids = readGoogleClientIds(Constants.expoConfig?.extra);
  if (Platform.OS !== 'ios' || !ids.iosClientId || !ids.webClientId) return null;
  try {
    const google = await import('@react-native-google-signin/google-signin');
    google.GoogleSignin.configure({ iosClientId: ids.iosClientId, webClientId: ids.webClientId });
    return google;
  } catch {
    return null;
  }
}

/** The Apple and Google buttons to show: what this build can do and the server has turned on. */
export async function offeredProviders(): Promise<SocialProvider[]> {
  const [apple, google, enabled] = await Promise.all([loadApple(), loadGoogle(), readEnabledProviders()]);
  return enabled.filter((provider) => (provider === 'apple' ? apple : google));
}

/** Apple only gives the person's name on their first sign-in: it's saved on the account straight away. */
async function saveAppleName(supabase: SupabaseClient, fullName: { givenName: string | null; middleName?: string | null; familyName: string | null } | null) {
  const parts = [fullName?.givenName, fullName?.middleName, fullName?.familyName].filter(Boolean);
  if (parts.length === 0) return;
  await supabase.auth.updateUser({ data: { full_name: parts.join(' '), given_name: fullName?.givenName, family_name: fullName?.familyName } });
}

/**
 * Signs in with Apple or Google (`mode: 'sign-in'`), or adds it to the account
 * that's signed in (`mode: 'link'`).
 */
export async function continueWith(supabase: SupabaseClient, provider: SocialProvider, mode: 'sign-in' | 'link'): Promise<SocialResult> {
  const linking = mode === 'link';
  if (provider === 'apple') {
    const apple = await loadApple();
    if (!apple) return { status: 'failed', message: 'Sign in with Apple needs a newer build of Cluestone on this device.' };
    // A random value Apple signs into its token, so the token can't be replayed: Apple gets its hash, Supabase the original.
    const nonce = randomUUID();
    let credential;
    try {
      credential = await apple.signInAsync({
        requestedScopes: [apple.AppleAuthenticationScope.FULL_NAME, apple.AppleAuthenticationScope.EMAIL],
        nonce: await digestStringAsync(CryptoDigestAlgorithm.SHA256, nonce),
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { status: 'cancelled' };
      return { status: 'failed', message: 'Apple sign-in did not finish. Try again in a moment.' };
    }
    if (!credential.identityToken) return { status: 'failed', message: 'Apple did not send a sign-in token. Try again.' };
    const request = { provider: 'apple' as const, token: credential.identityToken, nonce };
    const { error } = linking ? await supabase.auth.linkIdentity(request) : await supabase.auth.signInWithIdToken(request);
    if (error) return { status: 'failed', message: describeSocialError(error, 'apple', linking) };
    await saveAppleName(supabase, credential.fullName).catch(() => {});
    return { status: 'done' };
  }

  const google = await loadGoogle();
  if (!google) return { status: 'failed', message: 'Sign in with Google needs a newer build of Cluestone on this device.' };
  try {
    // Start from a clean slate so the sheet asks which Google account to use.
    await google.GoogleSignin.signOut().catch(() => {});
    const response = await google.GoogleSignin.signIn();
    if (!google.isSuccessResponse(response)) return { status: 'cancelled' };
    const token = response.data.idToken;
    if (!token) return { status: 'failed', message: 'Google did not send a sign-in token. Try again.' };
    const request = { provider: 'google' as const, token };
    const { error } = linking ? await supabase.auth.linkIdentity(request) : await supabase.auth.signInWithIdToken(request);
    if (error) return { status: 'failed', message: describeSocialError(error, 'google', linking) };
    return { status: 'done' };
  } catch (error) {
    if (google.isErrorWithCode(error) && (error.code === google.statusCodes.SIGN_IN_CANCELLED || error.code === google.statusCodes.IN_PROGRESS)) {
      return { status: 'cancelled' };
    }
    return { status: 'failed', message: 'Google sign-in did not finish. Try again in a moment.' };
  }
}

/** Whether deleting can tell Apple to remove Cluestone's access here (it needs Apple's sheet, so iPhone and iPad only). */
export const canRevokeApple = true;

/**
 * Asks Apple's sheet for a fresh authorization code before deleting an account
 * that signs in with Apple; the server uses it to revoke Cluestone's access. The
 * sheet doubles as a last "are you sure". `appleUserId` is the account's Apple
 * identity, to catch a different Apple ID being used.
 */
export async function appleCodeForDeletion(appleUserId: string | undefined): Promise<{ code: string } | { cancelled: true } | { problem: string }> {
  const apple = await loadApple();
  if (!apple) return { problem: 'Sign in with Apple needs a newer build of Cluestone on this device.' };
  try {
    const credential = await apple.signInAsync({ requestedScopes: [] });
    if (appleUserId && credential.user !== appleUserId) {
      return { problem: 'That Apple ID is not the one this account signs in with. Use the same Apple ID to confirm.' };
    }
    if (!credential.authorizationCode) return { problem: 'Apple did not confirm. Try again.' };
    return { code: credential.authorizationCode };
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { cancelled: true };
    return { problem: 'Apple did not confirm. Try again in a moment.' };
  }
}

/** Nothing to pick up on iPhone and iPad: native sign-in never leaves the app. */
export function takeRedirectProblem(): string | undefined {
  return undefined;
}

/** Nothing to tidy on iPhone and iPad, which have no address bar. */
export function signInLeftovers(): string[] {
  return [];
}
