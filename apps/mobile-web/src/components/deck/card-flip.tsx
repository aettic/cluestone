import { CaretsToAxisDashedVertical } from 'lucide-react-native';
import { useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet } from 'react-native';

/** Half a turn: the card turns edge-on, swaps faces, then turns back, as in the plugin. */
const halfTurn = 120;

/**
 * Which face of a double-faced card shows, and a flip that turns the card edge-on,
 * swaps to the other face, then turns it back. `style` goes on the card's image.
 * Without motion (the system's Reduce Motion), the face just swaps.
 */
export function useCardFlip(faceCount: number) {
  const [face, setFace] = useState(0);
  const [turn] = useState(() => new Animated.Value(1));
  const native = Platform.OS !== 'web';
  const flip = () => {
    const next = () => setFace((current) => (current + 1) % Math.max(1, faceCount));
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return next();
      Animated.timing(turn, { toValue: 0, duration: halfTurn, easing: Easing.in(Easing.quad), useNativeDriver: native }).start(() => {
        next();
        Animated.timing(turn, { toValue: 1, duration: halfTurn, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
      });
    });
  };
  const style = {
    transform: [{ perspective: 600 }, { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: ['90deg', '0deg'] }) }],
  };
  return { face: Math.min(face, Math.max(0, faceCount - 1)), flip, style };
}

/**
 * The round button that flips a double-faced card, on its right edge about halfway
 * down: on a normal frame, the bottom right corner of the artwork, as in the plugin.
 */
export function FlipButton({ cardWidth, onFlip }: { cardWidth: number; onFlip: () => void }) {
  const size = Math.round(Math.min(40, Math.max(26, cardWidth * 0.12)));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Flip card"
      hitSlop={6}
      onPress={(event) => {
        // Only the flip: not the card's own tap (open or select) under it.
        event.stopPropagation();
        onFlip();
      }}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size, borderRadius: size / 2, marginTop: -size / 2 },
        pressed && styles.pressed,
      ]}>
      <CaretsToAxisDashedVertical size={Math.round(size * 0.52)} color="#fff" strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    top: '50%',
    right: '8%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(20, 20, 22, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    boxShadow: '0 1px 4px rgba(0, 0, 0, 0.5)',
    zIndex: 2,
  },
  pressed: { opacity: 0.7 },
});
