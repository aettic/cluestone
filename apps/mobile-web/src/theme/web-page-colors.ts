import { Platform } from 'react-native';

/**
 * Colors the page itself (not just the app's views) on the web. Safari on iOS 26 tints the area behind its
 * address bar and, on iPhone Duo, the side strip, from the page's own background. Without this they show the
 * browser's default white under a dark app. `color-scheme` and `theme-color` are set too for browsers that use them.
 */
let first = true;

export function setWebPageColors(scheme: 'light' | 'dark', background: string) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const root = document.documentElement;
  // Fade with the app's own 300 ms light/dark fade (scheme-fade.tsx), but never on the first paint.
  if (first) first = false;
  else {
    root.style.transition = 'background-color 300ms ease-out';
    document.body.style.transition = 'background-color 300ms ease-out';
  }
  root.style.backgroundColor = background;
  root.style.colorScheme = scheme;
  document.body.style.backgroundColor = background;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = background;
}
