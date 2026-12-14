// Learn more: https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// expo-sqlite runs SQLite as WebAssembly in the browser.
config.resolver.assetExts.push('wasm');

// The browser only lets that WebAssembly share memory when the page is
// "cross-origin isolated", which needs these two headers. The web host needs
// them too (see docs/getting-started.md).
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    middleware(req, res, next);
  };
};

// PowerSync: the browser uses @powersync/web and the iPhone and iPad use
// @powersync/react-native, each in its own open-powersync file. Expo drops the
// "react-native" export condition on the web, so the web package's build for
// React Native Web is picked with its own condition, and each platform skips the
// other's package.
config.resolver.unstable_conditionsByPlatform = {
  ...config.resolver.unstable_conditionsByPlatform,
  web: [...(config.resolver.unstable_conditionsByPlatform?.web ?? []), 'react-native-web'],
};
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const skip = platform === 'web' ? '@powersync/react-native' : '@powersync/web';
  if (moduleName === skip) return { type: 'empty' };
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
