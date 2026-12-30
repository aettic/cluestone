import { type LucideIcon, Minus, Plus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { noHover } from '@/components/hover';
import { NumberPrompt } from '@/components/number-prompt';
import { useHoldRepeat } from '@/components/use-hold-repeat';
import { radius } from '@/theme/colors';

/**
 * Covers a seat with two tap zones: the left half subtracts and the right half
 * adds. Hold a half for a second to change by 10, and keep holding to change by
 * 10 more every half second. The − and + symbols are only hints. While a half
 * is pressed it brightens with a gradient: fully at the seat's outer edge,
 * fading to nothing at the seat's middle.
 *
 * Put it as the first child of a seat that has `position: 'relative'`, and give
 * the seat's text `pointerEvents: 'none'` so taps reach the zones.
 */
export function LifeTapZones({
  label,
  noun = 'life',
  iconSize = 30,
  onChange,
  entry,
}: {
  label: string;
  /** What the zones change, for screen readers: "Seat 1 lose 1 life". */
  noun?: string;
  /** Size of the − and + hints. */
  iconSize?: number;
  onChange: (delta: number) => void;
  /**
   * Makes the number in the middle a button: tapping it asks for the value to set by hand (a manual
   * override). `size` is the number's font size, which sizes the target.
   */
  entry?: { value: number; size: number; title: string; min?: number; onSet: (value: number) => void };
}) {
  const [asking, setAsking] = useState(false);
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={styles.row}>
        <TapZone side="left" Icon={Minus} iconSize={iconSize} name={`${label} lose 1 ${noun}`} onChange={(times) => onChange(-times)} />
        <TapZone side="right" Icon={Plus} iconSize={iconSize} name={`${label} gain 1 ${noun}`} onChange={onChange} />
      </View>
      {entry && (
        <View pointerEvents="box-none" style={styles.entryLayer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${entry.title}: ${entry.value}. Tap to type a value`}
            onPress={() => setAsking(true)}
            {...noHover}
            style={{ width: Math.round(entry.size * 2.2), height: Math.round(entry.size * 1.2) }}
          />
          {asking && (
            <NumberPrompt
              title={entry.title}
              message="Enter the new total."
              initial={entry.value}
              min={entry.min}
              onSubmit={entry.onSet}
              onClose={() => setAsking(false)}
            />
          )}
        </View>
      )}
    </View>
  );
}

function TapZone({
  side,
  Icon,
  iconSize,
  name,
  onChange,
}: {
  side: 'left' | 'right';
  Icon: LucideIcon;
  iconSize: number;
  name: string;
  onChange: (amount: number) => void;
}) {
  const { lit, handlers } = useHoldRepeat(
    () => onChange(1),
    () => onChange(10),
  );

  // The glow and the hint fade in quickly and out a little slower, rather than switching.
  const glow = useSharedValue(0);
  useEffect(() => {
    glow.value = withTiming(lit ? 1 : 0, { duration: lit ? 90 : 260 });
  }, [lit, glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  const iconStyle = useAnimatedStyle(() => ({ opacity: 0.45 + 0.55 * glow.value, transform: [{ scale: 1 + 0.15 * glow.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint="Hold to change by 10"
      {...handlers}
      {...noHover}
      style={[styles.zone, side === 'left' ? styles.left : styles.right]}>
      {
        // The glow fills the whole half: the zone has no padding, since on iPhone and iPad an
        // absolutely placed child is measured inside its parent's padding. Its outer corners follow the seat's.
        <Animated.View
          style={[
            styles.glow,
            side === 'left' ? styles.glowLeft : styles.glowRight,
            // From the outer edge (full) to the seat's middle (none). A native gradient follows the seat's size
            // by itself, so it always reaches the edge.
            { experimental_backgroundImage: `linear-gradient(to ${side === 'left' ? 'right' : 'left'}, rgba(255,255,255,0.35), rgba(255,255,255,0))` },
            glowStyle,
          ]}
        />
      }
      <Animated.View style={[styles.icon, iconStyle]}>
        <Icon size={iconSize} strokeWidth={2.5} color="#fff" />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  entryLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  row: { flex: 1, flexDirection: 'row' },
  zone: { flex: 1, justifyContent: 'center' },
  left: { alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  glow: { ...StyleSheet.absoluteFill, overflow: 'hidden', pointerEvents: 'none' },
  // The seat's corner radius, less its 3-point border.
  glowLeft: { borderTopLeftRadius: radius.lg - 3, borderBottomLeftRadius: radius.lg - 3 },
  glowRight: { borderTopRightRadius: radius.lg - 3, borderBottomRightRadius: radius.lg - 3 },
  icon: { marginHorizontal: 16, pointerEvents: 'none' },
});
