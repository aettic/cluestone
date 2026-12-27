import 'react-native-url-polyfill/auto';

import { type SupabaseClient, createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { readSyncConfig } from './config';
import { installCryptoPolyfill } from './crypto-polyfill';
import { sessionStorage } from './session-storage';

installCryptoPolyfill();

let client: SupabaseClient | null | undefined;

/**
 * The connection to Cluestone's sync server. The signed-in session is saved on
 * the device and renewed automatically. (Returns null only if the server
 * settings are blank, in which case the app works on this device only.)
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const config = readSyncConfig();
  if (!config.url || !config.publishableKey) return (client = null);
  const supabase = createClient(config.url, config.publishableKey, {
    auth: {
      storage: sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      // The web app finishes Apple and Google sign-ins when the page comes back from them
      // (?code=… in the address). Email sign-in is by code, never by a link.
      flowType: 'pkce',
      detectSessionInUrl: Platform.OS === 'web',
    },
  });
  if (Platform.OS !== 'web') {
    // Phones suspend the app in the background: only renew the session while it's on screen.
    AppState.addEventListener('change', (state) => {
      if (state === 'active') void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    });
    void supabase.auth.startAutoRefresh();
  }
  return (client = supabase);
}
