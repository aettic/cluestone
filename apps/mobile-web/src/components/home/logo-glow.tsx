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
  withDelay,
  withTiming,
  type SharedValue,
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

const tones = ['0,225,240', '40,100,255', '175,50,255', '30,235,100'];

type Blob = { from: number; to: number; angle: number; orbit: number; size: number; spin: number; shift: number; pulse: number };

// Eight clouds, each on its own orbit, speed and direction, growing and shrinking at their own pace
// and slowly changing tone from one color to the next, so the light never settles into a pattern.
const blobs: Blob[] = [
  { from: 0, to: 1, angle: 20, orbit: 0.34, size: 0.62, spin: 24200, shift: 11440, pulse: 7920 },
  { from: 1, to: 2, angle: 110, orbit: 0.4, size: 0.55, spin: -33000, shift: 14960, pulse: 9680 },
  { from: 2, to: 3, angle: 200, orbit: 0.3, size: 0.6, spin: 19800, shift: 10120, pulse: 6600 },
  { from: 3, to: 0, angle: 290, orbit: 0.42, size: 0.5, spin: -27500, shift: 16280, pulse: 11000 },
  { from: 1, to: 3, angle: 60, orbit: 0.2, size: 0.7, spin: -41800, shift: 19360, pulse: 13640 },
  { from: 2, to: 0, angle: 240, orbit: 0.22, size: 0.66, spin: 37400, shift: 13200, pulse: 12320 },
  { from: 0, to: 2, angle: 150, orbit: 0.46, size: 0.42, spin: 16500, shift: 8800, pulse: 6160 },
  { from: 3, to: 1, angle: 330, orbit: 0.44, size: 0.44, spin: -18700, shift: 10560, pulse: 7480 },
];

// Starts at `from` so each lap picks up where the last ended, with no jump at the seam.
const swing = (value: SharedValue<number>, from: number, to: number, duration: number) => {
  value.value = from;
  value.value = withRepeat(
    withSequence(withTiming(to, { duration, easing: Easing.inOut(Easing.sin) }), withTiming(from, { duration, easing: Easing.inOut(Easing.sin) })),
    -1,
  );
};

function AuraBlob({ blob, radius }: { blob: Blob; radius: number }) {
  const turn = useSharedValue(blob.angle);
  const scale = useSharedValue(1);
  const tone = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) {
      tone.value = 0.5;
      return;
    }
    turn.value = withRepeat(withTiming(blob.angle + (blob.spin < 0 ? -360 : 360), { duration: Math.abs(blob.spin), easing: Easing.linear }), -1);
    swing(scale, 0.85, 1.15, blob.pulse);
    swing(tone, 0, 1, blob.shift);
    return () => {
      cancelAnimation(turn);
      cancelAnimation(scale);
      cancelAnimation(tone);
    };
  }, [reduced, blob, turn, scale, tone]);
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  const cloudStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const toStyle = useAnimatedStyle(() => ({ opacity: tone.value }));
  const appear = useSharedValue(0);
  useEffect(() => {
    appear.value = withDelay(blob.angle * 6, withTiming(1, { duration: 2600, easing: Easing.out(Easing.quad) }));
    return () => cancelAnimation(appear);
  }, [blob, appear]);
  const fadeIn = useAnimatedStyle(() => ({ opacity: appear.value }));
  const size = radius * 2;
  const cloud = radius * blob.size * 2;
  const dot = (index: number) => (
    <Svg width={cloud} height={cloud}>
      <Defs>
        <RadialGradient id="g" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={`rgb(${tones[index]})`} stopOpacity={0.95} />
          <Stop offset="1" stopColor={`rgb(${tones[index]})`} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={cloud / 2} cy={cloud / 2} r={cloud / 2} fill="url(#g)" />
    </Svg>
  );
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, alignItems: 'center' }, spinStyle, fadeIn]}>
      <Animated.View style={[{ marginTop: radius - cloud / 2 - radius * blob.orbit }, cloudStyle]}>
        {dot(blob.from)}
        <Animated.View style={[StyleSheet.absoluteFill, toStyle]}>{dot(blob.to)}</Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

/** The always-on aura for the app: soft clouds of light orbiting, breathing and shifting tone behind the logo. */
function NativeAura({ size, spill }: { size: number; spill: number }) {
  return (
    <View pointerEvents="none" style={[styles.aura, { top: -spill, left: -spill, width: size, height: size }]}>
      {blobs.map((blob, index) => (
        <AuraBlob key={index} blob={blob} radius={size / 2} />
      ))}
    </View>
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
    radial-gradient(circle at 30% 30%, rgba(0, 225, 240, 1), transparent 45%),
    radial-gradient(circle at 72% 35%, rgba(40, 100, 255, 1), transparent 45%),
    radial-gradient(circle at 65% 75%, rgba(175, 50, 255, 1), transparent 45%),
    radial-gradient(circle at 28% 70%, rgba(30, 235, 100, 1), transparent 45%);
  filter: blur(20px) saturate(1.6) brightness(1.1);
  animation: logo-swirl 22s linear infinite, logo-breathe 8s ease-in-out infinite;
  animation-play-state: paused;
}
[data-logo="counter"] {
  background: conic-gradient(from 0deg, rgba(0, 225, 240, 0.85), rgba(40, 100, 255, 0.85), rgba(175, 50, 255, 0.85), rgba(30, 235, 100, 0.85), rgba(0, 225, 240, 0.85));
  filter: blur(26px) saturate(1.6);
  mix-blend-mode: screen;
  animation: logo-swirl 32s linear infinite reverse;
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
  [data-logo="swirl"], [data-logo="counter"] {
    opacity: 1;
    transform: scale(1);
    animation: logo-swirl 22s linear infinite, logo-breathe 8s ease-in-out infinite, logo-fade-in 2.6s ease-out;
    animation-play-state: running;
  }
  [data-logo="counter"] { animation: logo-swirl 32s linear infinite reverse, logo-fade-in 2.6s ease-out; }
}
@media (prefers-reduced-motion: reduce) {
  [data-logo="swirl"], [data-logo="counter"] { animation: none; }
}
@keyframes logo-fade-in { from { opacity: 0; } }
@keyframes logo-swirl { to { rotate: 360deg; } }
@keyframes logo-breathe { 0%, 100% { scale: 0.96; } 50% { scale: 1.03; } }
`;

const styles = StyleSheet.create({
  // Wider than the logo, so the light spills softly round it.
  aura: { position: 'absolute' },
});
