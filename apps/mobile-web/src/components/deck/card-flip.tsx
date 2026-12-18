import { CaretsToAxisDashedVertical } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import type { ListEntry } from '@/data/deck-list';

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
 * With `corner` it sits in the bottom right corner of the picture it's placed over.
 */
export function FlipButton({ cardWidth, onFlip, corner }: { cardWidth: number; onFlip: () => void; corner?: boolean }) {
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
        { width: size, height: size, borderRadius: size / 2, marginTop: corner ? 0 : -size / 2 },
        corner && styles.corner,
        pressed && styles.pressed,
      ]}>
      <CaretsToAxisDashedVertical size={Math.round(size * 0.52)} color="#fff" strokeWidth={2.2} />
    </Pressable>
  );
}

/** Which face shows and how it's turning: for CardImage. */
export interface CardTurn {
  face: number;
  turning: object;
}

/**
 * A card with its own buttons beside it rather than inside it: the card's button (made by
 * `children`, which gets the face to show) and, on top, the flip button for a double-faced
 * card plus any `extra` (the maybeboard's move handle). A button can't hold another button
 * on the web, so they're siblings here. With `hoverGrow`, the whole card grows a little
 * under the pointer (web), buttons and all.
 */
export function CardWithButtons({
  entry,
  width,
  style,
  hoverGrow,
  extra,
  showFlip = true,
  children,
}: {
  entry: ListEntry;
  /** Off for a card mostly hidden behind another (the commander stack's back card). */
  showFlip?: boolean;
  width: number;
  style?: ViewStyle;
  hoverGrow?: boolean;
  extra?: ReactNode;
  children: (turn: CardTurn) => ReactNode;
}) {
  const faces = entry.card?.images.length ?? 0;
  const { face, flip, style: turning } = useCardFlip(faces);
  return (
    <View style={[style, hoverGrow && styles.grow]} {...(hoverGrow ? growData : {})}>
      {children({ face, turning })}
      {showFlip && faces > 1 && <FlipButton cardWidth={width} onFlip={flip} />}
      {extra}
    </View>
  );
}

const growData = { dataSet: { cardGrow: 'on' } } as object;

/** The hover growth for CardWithButtons (web only, src/app/_layout.tsx). */
export const cardGrowCss = `@media (hover: hover) {
  [data-card-grow="on"]:hover { transform: scale(1.06); z-index: 1; }
}`;

const styles = StyleSheet.create({
  // Eases in and out of the hover growth.
  grow: Platform.select({
    web: { transitionProperty: 'transform', transitionDuration: '150ms', transitionTimingFunction: 'ease-out' } as object,
    default: {},
  }),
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
  // In the bottom right corner of a picture (the spotlight's artwork) instead of halfway down its right edge.
  corner: { top: 'auto', bottom: 10, right: 10 },
  pressed: { opacity: 0.7 },
});
