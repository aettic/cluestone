import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Adds the sign-in settings to app.json, which holds everything else.
 *
 * Google sign-in needs two OAuth client IDs from Google Cloud (see
 * docs/getting-started.md, "Set up Apple and Google sign-in"). They are public
 * values, not secrets. Until they are filled in, the app hides its Google button
 * on iPhone and iPad. A build can also set them with EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
 * and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.
 */
const google = {
  /** The "iOS" client, for the bundle ID com.aettic.cluestone. Looks like 1234-abcd.apps.googleusercontent.com. */
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '',
  /** The "Web application" client that Supabase also uses. */
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
};

/** Google's sign-in sheet hands back to the app through this link scheme: the iOS client ID, reversed. */
function googleUrlScheme(iosClientId: string): string | undefined {
  const suffix = '.apps.googleusercontent.com';
  if (!iosClientId.endsWith(suffix)) return undefined;
  return `com.googleusercontent.apps.${iosClientId.slice(0, -suffix.length)}`;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const scheme = googleUrlScheme(google.iosClientId);
  return {
    ...config,
    name: config.name ?? 'Cluestone',
    slug: config.slug ?? 'cluestone',
    ios: { ...config.ios, usesAppleSignIn: true },
    plugins: [
      ...(config.plugins ?? []),
      'expo-apple-authentication',
      // Without a client ID the plugin would look for a Firebase file instead, so it's only added with one.
      ...(scheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: scheme }] as [string, unknown]] : []),
    ],
    extra: { ...config.extra, googleSignIn: google },
  };
};
