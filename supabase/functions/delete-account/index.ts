/**
 * Deletes the signed-in person's Cluestone account (Settings › Sync › Delete
 * account). The App Store requires apps that offer accounts to offer this.
 *
 * 1. Checks who is asking, from the session token the app sends.
 * 2. For an account that signs in with Apple, revokes Cluestone's access to the
 *    Apple ID when the app sent a fresh authorization code (see apple.ts).
 * 3. Deletes the sign-in. The database does the rest: every row the account owns
 *    is deleted through its foreign keys, and the trigger in
 *    migrations/20261215160000_delete_account.sql deletes the games nobody else
 *    has and hands shared games over to the other players.
 *
 * Deployed with `--no-verify-jwt` (see config.jsonc): the token is checked here,
 * which works with Supabase's newer signing keys too.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

import { readAppleSettings, revokeAppleAccess } from './apple.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function secretKey(): string | undefined {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // fall back to the legacy key below
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return reply(405, { error: 'Use POST.' });

  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  if (!url || !key) return reply(500, { error: 'The server is missing its settings.' });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'Sign in first.' });
  const { data: found, error: userError } = await admin.auth.getUser(token);
  const user = found?.user;
  if (userError || !user) return reply(401, { error: 'Your session has expired. Sign in again.' });

  const body = (await request.json().catch(() => ({}))) as { appleAuthorizationCode?: unknown };
  const usesApple = (user.identities ?? []).some((identity) => identity.provider === 'apple');
  // 'revoked', 'not-needed', or why it couldn't be done (the deletion goes ahead either way).
  let apple = 'not-needed';
  if (usesApple) {
    const settings = readAppleSettings((name) => Deno.env.get(name));
    const code = typeof body.appleAuthorizationCode === 'string' ? body.appleAuthorizationCode : '';
    if (!settings) apple = 'not-set-up';
    else if (!code) apple = 'no-code';
    else {
      try {
        await revokeAppleAccess(settings, code);
        apple = 'revoked';
      } catch (error) {
        console.error('Apple revoke failed', error);
        apple = 'failed';
      }
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error('Delete failed', deleteError);
    return reply(500, { error: 'The account could not be deleted. Try again in a moment.' });
  }
  return reply(200, { deleted: true, apple });
});
