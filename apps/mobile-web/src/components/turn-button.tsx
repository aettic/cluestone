import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet } from 'react-native';

import { usePalette } from '@/theme/use-palette';

/** How long to hold the center button before the game menu opens. Same as the plugin. */
export const holdForMenuMs = 480;

/**
 * The tracker's center button, reachable from every seat. A tap passes the
 * turn; press and hold opens the game menu. Screen readers get "Game options"
 * as an extra action.
 */
export function TurnButton({
  size,
  disabled,
  onAdvance,
  onOpenMenu,
}: {
  size: number;
  disabled?: boolean;
  onAdvance: () => void;
  onOpenMenu: () => void;
}) {
  const colors = usePalette();
  return (
    <Pressable
      testID="turn-button"
      accessibilityRole="button"
      accessibilityLabel="Next turn"
      accessibilityHint="Press and hold for game options"
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'longpress', label: 'Game options' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') onOpenMenu();
      }}
      onPress={disabled ? undefined : onAdvance}
      onLongPress={onOpenMenu}
      delayLongPress={holdForMenuMs}
      style={({ pressed }) => [
        styles.button,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.surface,
          borderColor: colors.background,
          borderWidth: Math.max(4, size * 0.05),
        },
        pressed && styles.pressed,
      ]}>
      <Ionicons name="arrow-forward" size={size * 0.42} color={disabled ? colors.textMuted : colors.text} />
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
  pressed: { transform: [{ scale: 0.94 }], opacity: 0.9 },
});
