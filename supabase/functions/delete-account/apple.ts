/**
 * Telling Apple that Cluestone no longer has access to someone's Apple ID, which
 * Apple requires when an account made with Sign in with Apple is deleted:
 * https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens
 *
 * The app sends a fresh authorization code from Apple's sign-in sheet (it asks
 * the person to confirm with Face ID just before deleting). Here it is traded
 * for a refresh token, which is then revoked. Both calls need a "client secret":
 * a short-lived token signed with the Sign in with Apple key (.p8 file), whose
 * details are kept as Edge Function secrets:
 *
 *   APPLE_TEAM_ID      the 10-character Team ID (top right of developer.apple.com)
 *   APPLE_KEY_ID       the key's 10-character Key ID
 *   APPLE_PRIVATE_KEY  the whole text of the .p8 file
 *   APPLE_CLIENT_ID    optional: the app's bundle ID (default com.aettic.cluestone)
 */

export interface AppleSettings {
  teamId: string;
  keyId: string;
  privateKey: string;
  clientId: string;
}

export function readAppleSettings(env: (name: string) => string | undefined): AppleSettings | null {
  const teamId = env('APPLE_TEAM_ID');
  const keyId = env('APPLE_KEY_ID');
  const privateKey = env('APPLE_PRIVATE_KEY');
  if (!teamId || !keyId || !privateKey) return null;
  return { teamId, keyId, privateKey, clientId: env('APPLE_CLIENT_ID') || 'com.aettic.cluestone' };
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** The client secret: an ES256 token Apple accepts for a few minutes. */
export async function makeClientSecret(settings: AppleSettings, now = Math.floor(Date.now() / 1000)): Promise<string> {
  const pem = settings.privateKey.replace(/\\n/g, '\n');
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const unsigned = `${text({ alg: 'ES256', kid: settings.keyId })}.${text({
    iss: settings.teamId,
    iat: now,
    exp: now + 300,
    aud: 'https://appleid.apple.com',
    sub: settings.clientId,
  })}`;
  // Web Crypto's ECDSA signature is the raw r||s form that ES256 tokens use.
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned)));
  return `${unsigned}.${base64url(signature)}`;
}

async function post(url: string, form: Record<string, string>, fetcher: typeof fetch): Promise<Response> {
  return fetcher(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
}

/** Trades the authorization code for a refresh token and revokes it. Throws with Apple's reason on failure. */
export async function revokeAppleAccess(settings: AppleSettings, authorizationCode: string, fetcher: typeof fetch = fetch): Promise<void> {
  const secret = await makeClientSecret(settings);
  const exchange = await post(
    'https://appleid.apple.com/auth/token',
    { client_id: settings.clientId, client_secret: secret, code: authorizationCode, grant_type: 'authorization_code' },
    fetcher,
  );
  const tokens = await exchange.json().catch(() => ({}));
  if (!exchange.ok || (!tokens.refresh_token && !tokens.access_token)) {
    throw new Error(`Apple refused the code: ${tokens.error ?? exchange.status}`);
  }
  const [token, hint] = tokens.refresh_token ? [tokens.refresh_token, 'refresh_token'] : [tokens.access_token, 'access_token'];
  const revoke = await post(
    'https://appleid.apple.com/auth/revoke',
    { client_id: settings.clientId, client_secret: secret, token, token_type_hint: hint },
    fetcher,
  );
  if (!revoke.ok) throw new Error(`Apple refused to revoke: ${revoke.status}`);
}
