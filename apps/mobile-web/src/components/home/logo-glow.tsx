import { Platform, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { cluestoneLogo } from '@/components/home/logo-data';

/**
 * The home page's logo. On a computer (web, with a mouse or trackpad), hovering it
 * grows it a little and wakes an aura behind it: soft teal, blue, purple and green
 * light that slowly swirls and breathes, with a few drifting motes. Leaving it eases
 * everything back. Phones and tablets show the plain logo.
 */
export function HomeLogo({ size, color }: { size: number; color: string }) {
  const spill = Math.round(size * 0.35);
  return (
    <View {...part('wrap')} style={{ width: size, height: size }}>
      {Platform.OS === 'web' && (
        <View pointerEvents="none" style={[styles.aura, { top: -spill, left: -spill, right: -spill, bottom: -spill }]}>
          <View {...part('swirl')} style={StyleSheet.absoluteFill} />
          <View {...part('counter')} style={StyleSheet.absoluteFill} />
          <View {...part('motes')} style={StyleSheet.absoluteFill} />
        </View>
      )}
      <View {...part('mark')}>
        <SvgXml xml={cluestoneLogo} width={size} height={size} color={color} />
      </View>
    </View>
  );
}

/** Names a part of the logo for the CSS below (a data-logo attribute on the web). */
const part = (name: string) => ({ dataSet: { logo: name } }) as object;

/**
 * The hover CSS (web only, src/app/_layout.tsx). Only for a fine pointer that can hover,
 * so a tap on a touch screen never leaves the aura stuck on. Motion stays off for anyone
 * who asks their system for less of it; they still get the glow and the grow.
 */
export const logoGlowCss = `
[data-logo="wrap"] { position: relative; }
[data-logo="mark"] { position: relative; transition: transform 450ms cubic-bezier(0.2, 0.8, 0.2, 1); }
[data-logo="swirl"], [data-logo="counter"], [data-logo="motes"] {
  border-radius: 50%;
  opacity: 0;
  transform: scale(0.6);
  transition: opacity 600ms ease, transform 700ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
[data-logo="swirl"] {
  background:
    radial-gradient(circle at 30% 30%, rgba(0, 184, 194, 0.85), transparent 45%),
    radial-gradient(circle at 72% 35%, rgba(70, 120, 255, 0.8), transparent 45%),
    radial-gradient(circle at 65% 75%, rgba(160, 90, 240, 0.8), transparent 45%),
    radial-gradient(circle at 28% 70%, rgba(60, 210, 130, 0.75), transparent 45%);
  filter: blur(26px);
  animation: logo-swirl 9s linear infinite, logo-breathe 3.2s ease-in-out infinite;
  animation-play-state: paused;
}
[data-logo="counter"] {
  background: conic-gradient(from 0deg, rgba(0, 184, 194, 0.55), rgba(70, 120, 255, 0.5), rgba(160, 90, 240, 0.55), rgba(60, 210, 130, 0.5), rgba(0, 184, 194, 0.55));
  filter: blur(34px);
  mix-blend-mode: screen;
  animation: logo-swirl 13s linear infinite reverse;
  animation-play-state: paused;
}
[data-logo="motes"] {
  background:
    radial-gradient(circle at 18% 40%, rgba(255, 255, 255, 0.9) 0 1.5px, transparent 2.5px),
    radial-gradient(circle at 80% 22%, rgba(190, 255, 250, 0.9) 0 1.5px, transparent 2.5px),
    radial-gradient(circle at 70% 82%, rgba(220, 200, 255, 0.9) 0 2px, transparent 3px),
    radial-gradient(circle at 34% 86%, rgba(200, 255, 220, 0.9) 0 1.5px, transparent 2.5px),
    radial-gradient(circle at 50% 10%, rgba(200, 220, 255, 0.9) 0 1px, transparent 2px),
    radial-gradient(circle at 90% 55%, rgba(255, 255, 255, 0.8) 0 1px, transparent 2px);
  animation: logo-swirl 18s linear infinite, logo-twinkle 2.4s ease-in-out infinite;
  animation-play-state: paused;
}
@media (hover: hover) and (pointer: fine) {
  [data-logo="wrap"]:hover [data-logo="mark"] { transform: scale(1.1); }
  [data-logo="wrap"]:hover [data-logo="swirl"],
  [data-logo="wrap"]:hover [data-logo="counter"],
  [data-logo="wrap"]:hover [data-logo="motes"] {
    opacity: 1;
    transform: scale(1);
    animation-play-state: running;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-logo="swirl"], [data-logo="counter"], [data-logo="motes"] { animation: none; }
}
@keyframes logo-swirl { to { rotate: 360deg; } }
@keyframes logo-breathe { 0%, 100% { scale: 0.92; } 50% { scale: 1.06; } }
@keyframes logo-twinkle { 0%, 100% { filter: brightness(0.45); } 50% { filter: brightness(1.4); } }
`;

const styles = StyleSheet.create({
  // Wider than the logo, so the light spills softly round it.
  aura: { position: 'absolute' },
});
