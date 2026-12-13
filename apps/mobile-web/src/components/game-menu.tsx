import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ComponentRef, useRef, useState } from 'react';
import { type GestureResponderEvent, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { usePalette } from '@/theme/use-palette';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** The center button's options, clockwise from the top. Same order as the plugin. */
export const gameMenuOptions = [
  { action: 'random', label: 'Random', icon: 'dice-outline' },
  { action: 'settings', label: 'Settings', icon: 'settings-outline' },
  { action: 'players', label: 'Players', icon: 'people-outline' },
  { action: 'extra', label: 'Extra turn', icon: 'add' },
  { action: 'rewind', label: 'Rewind', icon: 'arrow-undo-outline' },
  { action: 'reset', label: 'Reset', icon: 'refresh-outline' },
  { action: 'end', label: 'End game', icon: 'flag-outline' },
] as const satisfies readonly { action: string; label: string; icon: IconName }[];

export type GameMenuAction = (typeof gameMenuOptions)[number]['action'];

const sectorAngle = 360 / gameMenuOptions.length;

/**
 * Which part of the menu a point falls on, measured from the menu's center:
 * an option's index, or undefined for the center (close) and outside the disc.
 */
export function sectorAt(dx: number, dy: number, outerRadius: number, innerRadius: number): number | undefined {
  const distance = Math.hypot(dx, dy);
  if (distance <= innerRadius || distance > outerRadius) return undefined;
  // 0° points up and angles grow clockwise, like the options.
  const degrees = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360 + sectorAngle / 2) % 360;
  return Math.floor(degrees / sectorAngle) % gameMenuOptions.length;
}

/**
 * The radial game menu that opens when the center button is held. The whole
 * wedge of an option is its tap area. The center button closes the menu, as
 * does tapping outside it.
 */
export function GameMenu({
  centerSize,
  disabled,
  onChoose,
  onClose,
}: {
  centerSize: number;
  disabled: Partial<Record<GameMenuAction, boolean>>;
  onChoose: (action: GameMenuAction) => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const window = useWindowDimensions();
  const size = Math.min(window.width * 0.94, window.height * 0.76, 560);
  const disc = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  const [lit, setLit] = useState<number>();

  const locate = (event: GestureResponderEvent) =>
    sectorAt(event.nativeEvent.pageX - origin.current.x, event.nativeEvent.pageY - origin.current.y, size / 2, centerSize / 2);
  const choose = (index: number | undefined) => {
    if (index === undefined) return onClose();
    const { action } = gameMenuOptions[index]!;
    if (disabled[action]) return;
    onChoose(action);
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close game options" style={styles.overlay} onPress={onClose}>
        <Pressable
          ref={disc}
          role="dialog"
          aria-modal
          aria-label="Game options"
          testID="game-menu"
          onLayout={() =>
            disc.current?.measureInWindow((x, y, width, height) => {
              origin.current = { x: x + width / 2, y: y + height / 2 };
            })
          }
          onPressIn={(event) => setLit(locate(event))}
          onPressOut={() => setLit(undefined)}
          onPress={(event) => choose(locate(event))}
          style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surface, borderColor: colors.border }]}>
          {gameMenuOptions.map((option, index) => (
            <View
              key={`line-${option.action}`}
              style={[StyleSheet.absoluteFill, styles.passThrough, { transform: [{ rotate: `${index * sectorAngle + sectorAngle / 2}deg` }] }]}>
              <View style={[styles.line, { backgroundColor: colors.border }]} />
            </View>
          ))}
          {gameMenuOptions.map(({ action, label, icon }, index) => {
            const radians = (index * sectorAngle * Math.PI) / 180;
            const off = disabled[action] === true;
            const box = size * 0.26;
            return (
              <Pressable
                key={action}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled: off }}
                onPressIn={() => setLit(index)}
                onPressOut={() => setLit(undefined)}
                onPress={() => choose(index)}
                style={[
                  styles.caption,
                  {
                    width: box,
                    height: box,
                    borderRadius: box / 2,
                    left: size / 2 + size * 0.35 * Math.sin(radians) - box / 2,
                    top: size / 2 - size * 0.35 * Math.cos(radians) - box / 2,
                  },
                  lit === index && !off && { backgroundColor: colors.surfaceRaised },
                ]}>
                <Ionicons name={icon} size={Math.max(20, Math.min(40, size * 0.075))} color={off ? colors.textMuted : colors.text} />
                <Text style={[styles.label, { color: off ? colors.textMuted : colors.text, fontSize: Math.max(11, Math.min(15, size * 0.03)) }]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close game options"
            onPress={onClose}
            style={({ pressed }) => [
              styles.close,
              {
                width: centerSize,
                height: centerSize,
                borderRadius: centerSize / 2,
                left: (size - centerSize) / 2,
                top: (size - centerSize) / 2,
                backgroundColor: colors.background,
              },
              pressed && styles.pressed,
            ]}>
            <Ionicons name="close" size={centerSize * 0.42} color={colors.text} />
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)', cursor: 'auto' },
  disc: { position: 'relative', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, userSelect: 'none' },
  passThrough: { pointerEvents: 'none' },
  line: { position: 'absolute', left: '50%', top: 0, width: 1, height: '50%' },
  caption: { position: 'absolute', alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontWeight: '500', textAlign: 'center' },
  close: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
});
