import type { SocialProvider } from './sign-in-methods';
import { readSyncConfig } from './config';

let cached: Promise<SocialProvider[]> | undefined;

/**
 * Which of Apple and Google the sync server has turned on, from its public
 * settings, so the app never shows a button the server would refuse. Asked once
 * per launch; if the server can't be reached, both are assumed on.
 */
export function readEnabledProviders(): Promise<SocialProvider[]> {
  cached ??= (async () => {
    const { url, publishableKey } = readSyncConfig();
    try {
      const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: publishableKey } });
      if (!response.ok) throw new Error(String(response.status));
      const settings = (await response.json()) as { external?: Record<string, boolean> };
      return (['apple', 'google'] as const).filter((provider) => settings.external?.[provider]);
    } catch {
      cached = undefined; // ask again next time
      return ['apple', 'google'];
    }
  })();
  return cached;
}
