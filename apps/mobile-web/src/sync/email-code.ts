/** Small helpers for the email-code sign-in form. */

/** A loose check, only to catch typos before asking the server: something@something.something. */
export function isEmailAddress(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
}

/**
 * Supabase's code is 6 digits on older projects and 8 on newer ones, so the form accepts anything from
 * 6 to 10 digits and lets the server judge it.
 */
export const minCodeLength = 6;
export const maxCodeLength = 10;

/** What was typed or pasted as a code, reduced to its digits (so "123 456" and "123-456" work). */
export function cleanCode(text: string): string {
  return text.replace(/\D/g, '').slice(0, maxCodeLength);
}

/** How long to wait between requests for a code. Supabase allows one a minute. */
export const resendSeconds = 60;

interface AuthFailure {
  status?: number;
  code?: string;
  message?: string;
}

/** A plain-language message for a failed sign-in step. */
export function describeSignInError(error: AuthFailure | null | undefined, step: 'send' | 'verify'): string {
  const code = error?.code ?? '';
  if (code === 'otp_expired' || (step === 'verify' && error?.status === 403)) {
    return 'That code is wrong or has expired. Check it, or ask for a new one.';
  }
  if (code.includes('rate_limit') || error?.status === 429) {
    return step === 'send'
      ? 'Too many codes were asked for just now. Wait a minute and try again.'
      : 'Too many tries. Wait a minute and try again.';
  }
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'That email address was not accepted.';
  if (error?.message && /fetch|network|failed to/i.test(error.message)) return 'Could not reach the sync server. Check your connection and try again.';
  return step === 'send' ? 'Could not send the code. Try again in a moment.' : 'Could not check the code. Try again in a moment.';
}
