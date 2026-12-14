/**
 * Where the sync server is. Both values are public by design: the key is
 * Supabase's "publishable" key, which only identifies the project, and the
 * security rules in supabase/migrations decide what anyone can do with it.
 * Secret keys never go in the app.
 *
 * The defaults name the development project (`cluestone-dev`). A build can
 * point at another project, such as the production one later, by setting
 * EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY (for the web app, in a
 * `.env.local` file; for iPhone and iPad builds, in eas.json).
 */
export interface SyncConfig {
  url: string;
  publishableKey: string;
}

const developmentProject: SyncConfig = {
  url: 'https://ckuwnpxjzmmwdndlbbdi.supabase.co',
  publishableKey: 'sb_publishable_t8JO2XdAfKVKYJuBF2Q2hg__jxUmarH',
};

export function readSyncConfig(
  env: Record<string, string | undefined> = {
    // Written out in full: Expo only fills in EXPO_PUBLIC_ variables it can see by name.
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_KEY: process.env.EXPO_PUBLIC_SUPABASE_KEY,
  },
): SyncConfig {
  return {
    url: env.EXPO_PUBLIC_SUPABASE_URL || developmentProject.url,
    publishableKey: env.EXPO_PUBLIC_SUPABASE_KEY || developmentProject.publishableKey,
  };
}
