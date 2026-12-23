import type { Finish } from '@cluestone/domain';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  makeMutable,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { foilTiltAvailable, subscribeFoilTilt } from '@/components/deck/foil-tilt';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// The shimmer is a gradient wider than the card that slides across it. On web it
// is a CSS animation; on iOS/Android it is the same gradient drawn with
// react-native-svg and slid by one Reanimated clock shared by every card, so
// the cost stays small however many foils are on screen.
// Foil is a rainbow sheen; etched is a softer silver one. Cards with a normal
// finish get nothing.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `
    @keyframes cluestone-foil { from { background-position: 100% 0; } to { background-position: 0% 0; } }
    @media (prefers-reduced-motion: reduce) { .cluestone-foil { animation: none !important; background-position: 50% 0 !important; } }
  `;
  document.head.appendChild(style);
}

const gradients: Record<Exclude<Finish, 'nonfoil'>, string> = {
  foil: `linear-gradient(145deg, transparent 30%, rgba(255, 70, 160, 0.14) 38%, rgba(255, 210, 60, 0.14) 43%, rgba(70, 255, 170, 0.14) 48%, rgba(70, 190, 255, 0.14) 53%, rgba(170, 90, 255, 0.14) 58%, transparent 66%)`,
  etched: `linear-gradient(145deg, transparent 35%, rgba(255, 255, 255, 0.16) 46%, rgba(255, 240, 200, 0.2) 50%, rgba(255, 255, 255, 0.16) 54%, transparent 65%)`,
};

const stops: Record<Exclude<Finish, 'nonfoil'>, { at: number; color: string; opacity: number }[]> = {
  foil: [
    { at: 0.3, color: 'rgb(255,70,160)', opacity: 0 },
    { at: 0.38, color: 'rgb(255,70,160)', opacity: 0.14 },
    { at: 0.43, color: 'rgb(255,210,60)', opacity: 0.14 },
    { at: 0.48, color: 'rgb(70,255,170)', opacity: 0.14 },
    { at: 0.53, color: 'rgb(70,190,255)', opacity: 0.14 },
    { at: 0.58, color: 'rgb(170,90,255)', opacity: 0.14 },
    { at: 0.66, color: 'rgb(170,90,255)', opacity: 0 },
  ],
  etched: [
    { at: 0.35, color: 'rgb(255,255,255)', opacity: 0 },
    { at: 0.46, color: 'rgb(255,255,255)', opacity: 0.16 },
    { at: 0.5, color: 'rgb(255,240,200)', opacity: 0.2 },
    { at: 0.54, color: 'rgb(255,255,255)', opacity: 0.16 },
    { at: 0.65, color: 'rgb(255,255,255)', opacity: 0 },
  ],
};

// One clock for all cards: 0 to 1 and back over 12 s, eased, like the web animation.
// It starts the first time a foil card mounts.
const clock = makeMutable(0);
const clockState = { started: false };
function useIdleClock(active: boolean): SharedValue<number> {
  useEffect(() => {
    if (!active || clockState.started) return;
    clockState.started = true;
    clock.value = withRepeat(withTiming(1, { duration: 12000, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [active]);
  return clock;
}

/** The native shimmer: a 3x-wide gradient, tilted 145 degrees like the CSS one, slid from -2w to 0. */
function NativeShine({ finish, radius, followTilt }: { finish: Exclude<Finish, 'nonfoil'>; radius: number; followTilt: boolean }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const reduced = useReducedMotion();
  // With a motion sensor the sheen follows the tilt of the device (and the sensor runs only while this card
  // is mounted); without one it drifts on the shared idle clock.
  const [sensorMode, setTiltMode] = useState<boolean | undefined>(undefined);
  const tiltMode = followTilt ? sensorMode : false;
  const tilt = useSharedValue(0);
  useEffect(() => {
    let cancelled = false;
    if (!followTilt) return;
    foilTiltAvailable().then((ok) => !cancelled && setTiltMode(ok));
    return () => {
      cancelled = true;
    };
  }, [followTilt]);
  useEffect(() => {
    if (!tiltMode || reduced) return;
    return subscribeFoilTilt((value) => {
      tilt.value = value;
    });
  }, [tiltMode, reduced, tilt]);
  const idle = useIdleClock(tiltMode === false && !reduced);
  const { width, height } = size;
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: -2 * width * (reduced || tiltMode === undefined ? 0.5 : tiltMode ? 0.5 + tilt.value * 0.5 : idle.value) }],
  }));
  // CSS gradient geometry: line length |W sin a| + |H cos a| through the box centre.
  const w3 = width * 3;
  const angle = (145 * Math.PI) / 180;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const half = (Math.abs(w3 * dx) + Math.abs(height * dy)) / 2;
  const cx = w3 / 2;
  const cy = height / 2;
  return (
    <View
      pointerEvents="none"
      onLayout={(event) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
      style={[styles.shine, { borderRadius: radius }]}
    >
      {width > 0 && (
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: w3, height }, slide]}>
          <Svg width={w3} height={height}>
            <Defs>
              <LinearGradient id="foil" gradientUnits="userSpaceOnUse" x1={cx - dx * half} y1={cy - dy * half} x2={cx + dx * half} y2={cy + dy * half}>
                {stops[finish].map((stop) => (
                  <Stop key={stop.at} offset={stop.at} stopColor={stop.color} stopOpacity={stop.opacity} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={w3} height={height} fill="url(#foil)" />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

/**
 * A shimmer over a card image that has a foil or etched finish. Put it inside the image's box. It drifts on its own;
 * with `tilt` (card view only) it follows the tilt of the device instead, where there is a motion sensor.
 */
export function FoilShine({ finish, radius, tilt = false }: { finish: Finish; radius: number; tilt?: boolean }) {
  if (finish === 'nonfoil') return null;
  if (Platform.OS !== 'web') return <NativeShine finish={finish} radius={radius} followTilt={tilt} />;
  return (
    <View pointerEvents="none" style={[styles.shine, { borderRadius: radius }]}>
      {/* A plain element, because react-native-web's View has no className and no CSS animation. */}
      <div
        className="cluestone-foil"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: gradients[finish],
          backgroundSize: '300% 100%',
          animation: 'cluestone-foil 12s ease-in-out infinite alternate',
          mixBlendMode: 'screen',
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  shine: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
});
