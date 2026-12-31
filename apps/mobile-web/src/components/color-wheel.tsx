import { useRef, useState } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Stop, Circle } from 'react-native-svg';

import { hexToHsv, hsvToHex } from '@/components/color-picker';

const WEDGES = 72;

/** One slice of the wheel, as an SVG path from the center out to the rim. */
function wedge(index: number, r: number): string {
  const a0 = (index / WEDGES) * 2 * Math.PI - 0.01;
  const a1 = ((index + 1) / WEDGES) * 2 * Math.PI + 0.01;
  const point = (angle: number) => `${r + r * Math.cos(angle)} ${r + r * Math.sin(angle)}`;
  return `M ${r} ${r} L ${point(a0)} A ${r} ${r} 0 0 1 ${point(a1)} Z`;
}

/**
 * A round color wheel: the angle picks the hue (red at the right, going down through
 * yellow and green like the usual wheel) and the distance from the center picks how
 * vivid it is, white in the middle. Drag anywhere on it.
 */
export function ColorWheel({ value, onChange, size = 220 }: { value: string; onChange: (hex: string) => void; size?: number }) {
  const r = size / 2;
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const box = useRef({ x: 0, y: 0 });
  const apply = (event: GestureResponderEvent) => {
    const dx = event.nativeEvent.pageX - box.current.x - r;
    const dy = event.nativeEvent.pageY - box.current.y - r;
    const distance = Math.min(1, Math.hypot(dx, dy) / r);
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const next = { h: hue, s: distance, v: 1 };
    setHsv(next);
    onChange(hsvToHex(next));
  };
  const angle = (hsv.h * Math.PI) / 180;
  const thumb = { left: r + hsv.s * r * Math.cos(angle) - 12, top: r + hsv.s * r * Math.sin(angle) - 12 };
  return (
    <View
      accessibilityLabel="Color wheel"
      style={{ width: size, height: size, alignSelf: 'center' }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        box.current = { x: event.nativeEvent.pageX - event.nativeEvent.locationX, y: event.nativeEvent.pageY - event.nativeEvent.locationY };
        apply(event);
      }}
      onResponderMove={apply}>
      <Svg width={size} height={size} pointerEvents="none">
        <Defs>
          <RadialGradient id="fade" cx={r} cy={r} rx={r} ry={r} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#fff" stopOpacity={1} />
            <Stop offset="1" stopColor="#fff" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {Array.from({ length: WEDGES }, (_, index) => (
          <Path key={index} d={wedge(index, r)} fill={hsvToHex({ h: ((index + 0.5) / WEDGES) * 360, s: 1, v: 1 })} />
        ))}
        <Circle cx={r} cy={r} r={r} fill="url(#fade)" />
      </Svg>
      <View pointerEvents="none" style={[styles.thumb, thumb, { backgroundColor: hsvToHex(hsv) }]} />
    </View>
  );
}

/** The wheel as a small rainbow disc, for a button that opens it. */
export function WheelDisc({ size }: { size: number }) {
  const r = size / 2;
  return (
    <Svg width={size} height={size} pointerEvents="none">
      <Defs>
        <RadialGradient id="discFade" cx={r} cy={r} rx={r} ry={r} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#fff" stopOpacity={1} />
          <Stop offset="1" stopColor="#fff" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {Array.from({ length: 24 }, (_, index) => {
        const a0 = (index / 24) * 2 * Math.PI - 0.02;
        const a1 = ((index + 1) / 24) * 2 * Math.PI + 0.02;
        const p = (a: number) => `${r + r * Math.cos(a)} ${r + r * Math.sin(a)}`;
        return <Path key={index} d={`M ${r} ${r} L ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)} Z`} fill={hsvToHex({ h: ((index + 0.5) / 24) * 360, s: 1, v: 1 })} />;
      })}
      <Circle cx={r} cy={r} r={r} fill="url(#discFade)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  thumb: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
});
