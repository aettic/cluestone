import { useEffect, useId } from 'react';
import { StyleSheet, View } from 'react-native';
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
 * The home page's logo, with an always-on aura behind it: soft teal, blue, purple and green
 * light that swirls and breathes on its own (the same on iOS, iPadOS and the web).
 */
export function HomeLogo({ size, color }: { size: number; color: string }) {
  const spill = Math.round(size * 0.22);
  return (
    <View style={{ width: size, height: size }}>
      <Aura size={size + spill * 2} spill={spill} />
      <View style={styles.mark}>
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
  // Unique per cloud: on the web every SVG shares one page, so a shared id would make them all use the first gradient.
  const gid = `glow-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const size = radius * 2;
  const cloud = radius * blob.size * 2;
  const dot = (index: number) => (
    <Svg width={cloud} height={cloud}>
      <Defs>
        <RadialGradient id={`${gid}-${index}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={`rgb(${tones[index]})`} stopOpacity={0.95} />
          <Stop offset="1" stopColor={`rgb(${tones[index]})`} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={cloud / 2} cy={cloud / 2} r={cloud / 2} fill={`url(#${gid}-${index})`} />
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

/** The always-on aura on every platform: soft clouds of light orbiting, breathing and shifting tone behind the logo. */
function Aura({ size, spill }: { size: number; spill: number }) {
  return (
    <View pointerEvents="none" style={[styles.aura, { top: -spill, left: -spill, width: size, height: size }]}>
      {blobs.map((blob, index) => (
        <AuraBlob key={index} blob={blob} radius={size / 2} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Wider than the logo, so the light spills softly round it.
  aura: { position: 'absolute', zIndex: 0 },
  // Positioned and above the aura, so the light always glows behind the logo (on the web, positioned
  // layers paint over plain ones).
  mark: { position: 'relative', zIndex: 1 },
});
