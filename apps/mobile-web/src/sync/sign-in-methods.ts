/** Plain-language names and messages for the ways to sign in (Settings › Sync). */

export type SocialProvider = 'apple' | 'google';

/** What came of pressing an Apple or Google button. */
export type SocialResult =
  | { status: 'done' }
  /** The web page is going to Apple or Google and will come back signed in. */
  | { status: 'redirecting' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

export function providerName(provider: string): string {
  if (provider === 'apple') return 'Apple';
  if (provider === 'google') return 'Google';
  if (provider === 'email') return 'Email code';
  return provider;
}

/** Sign-in methods the account doesn't have yet, out of the ones this build offers. */
export function methodsToAdd(linked: readonly string[], offered: readonly SocialProvider[]): SocialProvider[] {
  return offered.filter((provider) => !linked.includes(provider));
}

interface AuthFailure {
  status?: number;
  code?: string;
  message?: string;
}

/** A plain-language message for a failed Apple or Google sign-in, or for adding one to the account. */
export function describeSocialError(error: AuthFailure | null | undefined, provider: SocialProvider, linking = false): string {
  const name = providerName(provider);
  const code = error?.code ?? '';
  const message = error?.message ?? '';
  if (code === 'identity_already_exists' || /already (linked|exists)/i.test(message)) {
    return `That ${name} account is already used by another Cluestone account. Sign in with it there, or delete that account first.`;
  }
  if (code === 'manual_linking_disabled' || /manual linking/i.test(message)) {
    return 'Adding sign-in methods is turned off on the sync server.';
  }
  if (code === 'provider_disabled' || /provider is not enabled|unsupported provider/i.test(message)) {
    return `${name} sign-in isn't set up on the sync server yet.`;
  }
  if (code === 'single_identity_not_deletable') return 'An account needs at least one way to sign in.';
  if (/fetch|network|failed to/i.test(message)) return 'Could not reach the sync server. Check your connection and try again.';
  return linking ? `Could not add ${name}. Try again in a moment.` : `Could not sign in with ${name}. Try again in a moment.`;
}
