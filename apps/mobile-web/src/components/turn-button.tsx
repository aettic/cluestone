import { ArrowRight } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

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
  menuOpen,
}: {
  size: number;
  disabled?: boolean;
  onAdvance: () => void;
  /** Gets the button's center, so the menu can open around it. */
  onOpenMenu: (center: Point) => void;
  /** While the menu is open, the button's center is re-reported whenever the window changes. */
  menuOpen?: boolean;
}) {
  const colors = usePalette();
  const button = useRef<ComponentRef<typeof View>>(null);
  const [glow] = useState(() => new Animated.Value(0));
  const [glowOpacity] = useState(() => glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] }));
  const fade = (toValue: number, duration: number) => Animated.timing(glow, { toValue, duration, useNativeDriver: false }).start();
  const border = Math.max(4, size * 0.05);
  const openMenu = () =>
    button.current?.measureInWindow((x, y, width, height) => onOpenMenu({ x: x + width / 2, y: y + height / 2 }));
  const window = useWindowDimensions();
  // Rotation or the Duo opening and closing moves the button; the open menu follows it.
  useEffect(() => {
    if (!menuOpen) return;
    const timer = setTimeout(openMenu, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuOpen, window.width, window.height, size]);
  return (
    <Pressable
      ref={button}
      testID="turn-button"
      accessibilityRole="button"
      accessibilityLabel="Next turn"
      accessibilityHint="Press and hold for game options"
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'longpress', label: 'Game options' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') openMenu();
      }}
      onPressIn={() => fade(1, glowInMs)}
      onPressOut={() => fade(0, glowOutMs)}
      onPress={disabled ? undefined : onAdvance}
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
      <ArrowRight size={size * 0.42} strokeWidth={2.25} color={disabled ? colors.textMuted : colors.text} />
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
  glow: { backgroundColor: '#fff', pointerEvents: 'none' },
});
