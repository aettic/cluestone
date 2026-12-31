import { ArrowRight, SlidersHorizontal } from 'lucide-react-native';
import { type ComponentRef, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { type RingSegment, RoundRing } from '@/components/round-ring';
import { usePalette } from '@/theme/use-palette';

/** A point in window coordinates. */
export interface Point {
  x: number;
  y: number;
}

/** How long to hold the center button before the game menu opens. Same as the plugin. */
export const holdForMenuMs = 480;

/** How long the press glow takes to fade in and out. */
const glowInMs = 120;
const glowOutMs = 320;

/**
 * The tracker's center button, reachable from every seat. A tap passes the
 * turn; press and hold opens the game menu. It brightens while pressed. Screen readers get "Game options"
 * as an extra action.
 */
export function TurnButton({
  size,
  disabled,
  onAdvance,
  onOpenMenu,
  round,
  tracking = true,
}: {
  size: number;
  disabled?: boolean;
  onAdvance: () => void;
  /** Gets the button's center, so the menu can open around it. */
  onOpenMenu: (center: Point) => void;
  /** Shows the round ring and "Round N" when given. */
  /** False when the game doesn't track turns: a tap then opens the game menu, with no ring or round. */
  tracking?: boolean;
  round?: { number: number; segments: RingSegment[]; colors: string[]; opacities: number[] };
}) {
  const colors = usePalette();
  const button = useRef<ComponentRef<typeof View>>(null);
  const [glow] = useState(() => new Animated.Value(0));
  const [glowOpacity] = useState(() => glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] }));
  const fade = (toValue: number, duration: number) => Animated.timing(glow, { toValue, duration, useNativeDriver: false }).start();
  const border = Math.max(4, size * 0.05);
  const openMenu = () =>
    button.current?.measureInWindow((x, y, width, height) => onOpenMenu({ x: x + width / 2, y: y + height / 2 }));
  return (
    <Pressable
      ref={button}
      testID="turn-button"
      accessibilityRole="button"
      accessibilityLabel={tracking ? 'Next turn' : 'Game options'}
      accessibilityHint={tracking ? 'Press and hold for game options' : undefined}
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'longpress', label: 'Game options' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') openMenu();
      }}
      onPressIn={() => fade(1, glowInMs)}
      onPressOut={() => fade(0, glowOutMs)}
      onPress={tracking ? (disabled ? undefined : onAdvance) : openMenu}
      onLongPress={openMenu}
      delayLongPress={holdForMenuMs}
      style={[
        styles.button,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.surface,
          borderColor: colors.background,
          borderWidth: border,
        },
      ]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.glow,
          { borderRadius: size / 2 - border, opacity: glowOpacity },
        ]}
      />
      {tracking && round && <RoundRing size={size - border * 2} segments={round.segments} colors={round.colors} opacities={round.opacities} />}
      {tracking ? (
        <ArrowRight
          size={size * (round ? 0.3 : 0.42)}
          strokeWidth={2.25}
          color={disabled ? colors.textMuted : colors.text}
          style={round ? { marginTop: -size * 0.06 } : undefined}
        />
      ) : (
        <SlidersHorizontal size={size * 0.42} strokeWidth={2.25} color={colors.text} />
      )}
      {tracking && round && (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[styles.round, { color: colors.textMuted, fontSize: Math.max(9, size * 0.12) }]}>
          Round {round.number}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    userSelect: 'none',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  round: { fontWeight: '600', marginTop: 1 },
  glow: { backgroundColor: '#fff', pointerEvents: 'none' },
});
