import { Platform } from 'react-native';
import * as ExpoCrypto from 'expo-crypto';

/**
 * Sign-in with a code uses a security step (PKCE) that needs the browser's crypto
 * functions: random bytes and a SHA-256 fingerprint. Native iOS/Android don't have them,
 * so Supabase quietly used a weaker "plain" fallback. This fills them in from expo-crypto.
 * (The web already has them.)
 */
export function installCryptoPolyfill(): void {
  if (Platform.OS === 'web') return;
  const g = globalThis as unknown as { crypto?: Record<string, unknown> };
  if (!g.crypto) g.crypto = {};
  const c = g.crypto;
  if (typeof c.getRandomValues !== 'function') {
    c.getRandomValues = (array: Parameters<typeof ExpoCrypto.getRandomValues>[0]) =>
      ExpoCrypto.getRandomValues(array);
  }
  if (!c.subtle) {
    c.subtle = {
      digest: (algorithm: string | { name: string }, data: BufferSource) => {
        const name = (typeof algorithm === 'string' ? algorithm : algorithm.name).toUpperCase();
        const wanted =
          name === 'SHA-256'
            ? ExpoCrypto.CryptoDigestAlgorithm.SHA256
            : name === 'SHA-384'
              ? ExpoCrypto.CryptoDigestAlgorithm.SHA384
              : name === 'SHA-512'
                ? ExpoCrypto.CryptoDigestAlgorithm.SHA512
                : name === 'SHA-1'
                  ? ExpoCrypto.CryptoDigestAlgorithm.SHA1
                  : null;
        if (!wanted) return Promise.reject(new Error(`Unsupported digest: ${name}`));
        return ExpoCrypto.digest(wanted, data);
      },
    };
  }
}
