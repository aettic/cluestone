import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

import { getSupabase } from './supabase';

/**
 * The signed-in session, or null when signed out; undefined while it is being
 * read from the device. Updates when the person signs in or out, here or (on
 * the web) in another tab.
 */
export function useSession(): Session | null | undefined {
  // With no sync server there is never a session, so there is nothing to wait for.
  const [session, setSession] = useState<Session | null | undefined>(() => (getSupabase() ? undefined : null));
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => active && setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return session;
}
