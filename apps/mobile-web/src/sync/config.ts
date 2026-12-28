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
  /** PowerSync's service for this project, which moves rows between devices and the account. */
  powerSyncUrl: string;
  /** The web address invite links start with (no trailing slash). The one place to change when the domain moves. */
  inviteBaseUrl: string;
}

/** Google's OAuth client IDs for the native sign-in sheet, set in app.config.ts. Blank until made in Google Cloud. */
export interface GoogleClientIds {
  iosClientId: string;
  webClientId: string;
}

export function readGoogleClientIds(extra: Record<string, unknown> | undefined): GoogleClientIds {
  const google = (extra?.googleSignIn ?? {}) as Partial<GoogleClientIds>;
  return { iosClientId: google.iosClientId ?? '', webClientId: google.webClientId ?? '' };
}

const developmentProject: SyncConfig = {
  url: 'https://ckuwnpxjzmmwdndlbbdi.supabase.co',
  publishableKey: 'sb_publishable_t8JO2XdAfKVKYJuBF2Q2hg__jxUmarH',
  powerSyncUrl: 'https://6b2015c2819a635a44ffd242.powersync.journeyapps.com',
  inviteBaseUrl: 'https://cluestoneapp.com',
};

export function readSyncConfig(
  env: Record<string, string | undefined> = {
    // Written out in full: Expo only fills in EXPO_PUBLIC_ variables it can see by name.
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_KEY: process.env.EXPO_PUBLIC_SUPABASE_KEY,
    EXPO_PUBLIC_POWERSYNC_URL: process.env.EXPO_PUBLIC_POWERSYNC_URL,
    EXPO_PUBLIC_INVITE_URL: process.env.EXPO_PUBLIC_INVITE_URL,
  },
): SyncConfig {
  return {
    url: env.EXPO_PUBLIC_SUPABASE_URL || developmentProject.url,
    publishableKey: env.EXPO_PUBLIC_SUPABASE_KEY || developmentProject.publishableKey,
    powerSyncUrl: env.EXPO_PUBLIC_POWERSYNC_URL || developmentProject.powerSyncUrl,
    inviteBaseUrl: (env.EXPO_PUBLIC_INVITE_URL || developmentProject.inviteBaseUrl).replace(/\/+$/, ''),
  };
}
