import { useRef, useState } from 'react';
import { type GestureResponderEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

interface Hsv {
  /** 0 to 360. */
  h: number;
  /** 0 to 1. */
  s: number;
  /** 0 to 1. */
  v: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function hexToHsv(hex: string): Hsv {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let h = 0;
  if (delta) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max ? delta / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    const channel = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(channel * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}

/**
 * Follows a finger or pointer across a box: reports where it is, from 0 to 1
 * each way. The box keeps the touch, so a dialog's scrolling doesn't take it.
 */
function useDrag(onMove: (x: number, y: number) => void) {
  const size = useRef({ width: 1, height: 1 });
  const origin = useRef({ x: 0, y: 0 });
  const report = (event: GestureResponderEvent) =>
    onMove(
      clamp((event.nativeEvent.pageX - origin.current.x) / size.current.width),
      clamp((event.nativeEvent.pageY - origin.current.y) / size.current.height),
    );
  return {
    onLayout: (event: { nativeEvent: { layout: { width: number; height: number } } }) => {
      size.current = { width: event.nativeEvent.layout.width || 1, height: event.nativeEvent.layout.height || 1 };
    },
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event: GestureResponderEvent) => {
      // The box itself is the touch's target here (its contents ignore touches), so this finds its corner on the page.
      origin.current = {
        x: event.nativeEvent.pageX - event.nativeEvent.locationX,
        y: event.nativeEvent.pageY - event.nativeEvent.locationY,
      };
      report(event);
    },
    onResponderMove: report,
  };
}

const hueStops = [0, 60, 120, 180, 240, 300, 360];

/**
 * A color picker: a saturation and brightness square over a hue strip, both
 * draggable, with the chosen color's hex code. Works the same on iOS and the web.
 */
export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const colors = usePalette();
  // Kept as HSV so the hue survives dragging through grays and black.
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [shown, setShown] = useState(value);
  // A color set from outside (a swatch) moves the picker too.
  if (value !== shown) {
    setShown(value);
    if (hsvToHex(hsv) !== value) setHsv(hexToHsv(value));
  }
  const apply = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    setShown(hex);
    onChange(hex);
  };
  const square = useDrag((x, y) => apply({ ...hsv, s: x, v: 1 - y }));
  const hue = useDrag((x) => apply({ ...hsv, h: Math.min(359.9, x * 360) }));
  const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });

  return (
    <View style={styles.picker}>
      <View
        {...square}
        accessibilityLabel="Saturation and brightness"
        style={[styles.square, { backgroundColor: pure }]}>
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none" width="100%" height="100%">
          <Defs>
            <LinearGradient id="white" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#fff" stopOpacity={1} />
              <Stop offset="1" stopColor="#fff" stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id="black" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000" stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#white)" />
          <Rect width="100%" height="100%" fill="url(#black)" />
        </Svg>
        <View
          pointerEvents="none"
          style={[styles.thumb, { left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: hsvToHex(hsv) }]}
        />
      </View>
      <View {...hue} accessibilityLabel="Hue" style={styles.hue}>
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none" width="100%" height="100%">
          <Defs>
            <LinearGradient id="hue" x1="0" y1="0" x2="1" y2="0">
              {hueStops.map((stop) => (
                <Stop key={stop} offset={stop / 360} stopColor={hsvToHex({ h: stop % 360, s: 1, v: 1 })} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" rx={radius.sm} fill="url(#hue)" />
        </Svg>
        <View pointerEvents="none" style={[styles.hueThumb, { left: `${(hsv.h / 360) * 100}%`, backgroundColor: pure }]} />
      </View>
      <View style={styles.readout}>
        <View style={[styles.chip, { backgroundColor: hsvToHex(hsv), borderColor: colors.border }]} />
        <Text selectable style={[styles.hex, { color: colors.textMuted }]}>
          {hsvToHex(hsv)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: spacing.sm },
  square: { height: 170, borderRadius: radius.sm, overflow: 'hidden' },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    marginLeft: -11,
    marginTop: -11,
    borderRadius: 11,
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  hue: { height: 26, borderRadius: radius.sm, justifyContent: 'center' },
  hueThumb: {
    position: 'absolute',
    width: 14,
    height: 32,
    marginLeft: -7,
    borderRadius: 7,
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  readout: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chip: { width: 22, height: 22, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
  hex: { fontSize: 15, fontVariant: ['tabular-nums'] },
});
