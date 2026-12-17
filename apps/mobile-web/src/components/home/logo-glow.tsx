import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop, SvgXml } from 'react-native-svg';

import { cluestoneLogo } from '@/components/home/logo-data';

/**
 * The home page's logo. On a computer (web, with a mouse or trackpad), hovering it
 * grows it a little and wakes an aura behind it: soft teal, blue, purple and green
 * light that slowly swirls and breathes. Leaving it eases
 * everything back. Phones and tablets (the app, and the web on a touch screen) have no
 * hover, so the aura is always on there, swirling and breathing on its own.
 */
export function HomeLogo({ size, color }: { size: number; color: string }) {
  const spill = Math.round(size * 0.22);
  return (
    <View {...part('wrap')} style={{ width: size, height: size }}>
      {Platform.OS === 'web' && (
        <View pointerEvents="none" style={[styles.aura, { top: -spill, left: -spill, right: -spill, bottom: -spill }]}>
          <View {...part('swirl')} style={StyleSheet.absoluteFill} />
          <View {...part('counter')} style={StyleSheet.absoluteFill} />
        </View>
      )}
      {Platform.OS !== 'web' && <NativeAura size={size + spill * 2} spill={spill} />}
      <View {...part('mark')}>
        <SvgXml xml={cluestoneLogo} width={size} height={size} color={color} />
      </View>
    </View>
  );
}

const auraColors = ['0,184,194', '70,120,255', '160,90,240', '60,210,130'];

/** The always-on aura for the app: four soft blobs of light orbiting and breathing behind the logo. */
function NativeAura({ size, spill }: { size: number; spill: number }) {
  const turn = useSharedValue(0);
  const breathe = useSharedValue(1);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    turn.value = withRepeat(withTiming(360, { duration: 14000, easing: Easing.linear }), -1);
    breathe.value = withRepeat(
      withSequence(withTiming(1.08, { duration: 3200, easing: Easing.inOut(Easing.sin) }), withTiming(0.92, { duration: 3200, easing: Easing.inOut(Easing.sin) })),
      -1,
    );
    return () => {
      cancelAnimation(turn);
      cancelAnimation(breathe);
    };
  }, [reduced, turn, breathe]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }, { scale: breathe.value }] }));
  const r = size / 2;
  const blob = r * 0.62;
  const orbit = r * 0.36;
  return (
    <Animated.View pointerEvents="none" style={[styles.aura, { top: -spill, left: -spill, width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          {auraColors.map((rgb, i) => (
            <RadialGradient key={rgb} id={`blob${i}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={`rgb(${rgb})`} stopOpacity={0.75} />
              <Stop offset="1" stopColor={`rgb(${rgb})`} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {auraColors.map((rgb, i) => {
          const angle = (i * Math.PI) / 2 + Math.PI / 4;
          return <Circle key={rgb} cx={r + Math.cos(angle) * orbit} cy={r + Math.sin(angle) * orbit} r={blob} fill={`url(#blob${i})`} />;
        })}
      </Svg>
    </Animated.View>
  );
}

/** Names a part of the logo for the CSS below (a data-logo attribute on the web). */
const part = (name: string) => ({ dataSet: { logo: name } }) as object;

/**
 * The hover CSS (web only, src/app/_layout.tsx). Hover only for a fine pointer that can hover;
 * touch screens have no hover, so there the aura just runs all the time. Motion stays off for anyone
 * who asks their system for less of it; they still get the glow and the grow.
 */
export const logoGlowCss = `
[data-logo="wrap"] { position: relative; }
[data-logo="mark"] { position: relative; transition: transform 450ms cubic-bezier(0.2, 0.8, 0.2, 1); }
[data-logo="swirl"], [data-logo="counter"] {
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
  filter: blur(22px);
  animation: logo-swirl 9s linear infinite, logo-breathe 3.2s ease-in-out infinite;
  animation-play-state: paused;
}
[data-logo="counter"] {
  background: conic-gradient(from 0deg, rgba(0, 184, 194, 0.55), rgba(70, 120, 255, 0.5), rgba(160, 90, 240, 0.55), rgba(60, 210, 130, 0.5), rgba(0, 184, 194, 0.55));
  filter: blur(28px);
  mix-blend-mode: screen;
  animation: logo-swirl 13s linear infinite reverse;
  animation-play-state: paused;
}
@media (hover: hover) and (pointer: fine) {
  [data-logo="wrap"]:hover [data-logo="mark"] { transform: scale(1.1); }
  [data-logo="wrap"]:hover [data-logo="swirl"],
  [data-logo="wrap"]:hover [data-logo="counter"] {
    opacity: 1;
    transform: scale(1);
    animation-play-state: running;
  }
}
@media (hover: none), (pointer: coarse) {
  [data-logo="swirl"], [data-logo="counter"] { opacity: 0.8; transform: scale(1); animation-play-state: running; }
}
@media (prefers-reduced-motion: reduce) {
  [data-logo="swirl"], [data-logo="counter"] { animation: none; }
}
@keyframes logo-swirl { to { rotate: 360deg; } }
@keyframes logo-breathe { 0%, 100% { scale: 0.92; } 50% { scale: 1.06; } }
`;

const styles = StyleSheet.create({
  // Wider than the logo, so the light spills softly round it.
  aura: { position: 'absolute' },
});
