import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet } from 'react-native';

import { CardWithButtons } from '@/components/deck/card-flip';
import { CardImage, SelectedMark, StatusTabs, pressProps } from '@/components/deck/deck-cards';
import type { Picking } from '@/components/deck/info-pane';
import type { ListEntry } from '@/data/deck-list';

/** How far the card behind sits up and to the left of the front one, as shares of the card. */
const offsetX = 0.09;
const offsetY = 0.085;
/** How much further it slides out while hovered (web). */
const peekX = 0.05;
const peekY = 0.05;
const swapTime = 420;
const peekTime = 160;

/**
 * Two commanders (Partner, or a commander and its Background) as a stack: the front one
 * whole, the other behind it, up and to the left, as in the plugin. Hovering the one
 * behind slides it out a little; tapping it swings it round to the front, and the front
 * one back. That only changes what's shown here, not the deck. Tapping the front card
 * opens it, as any card does. `width` is the whole stack's width.
 */
export function CommanderStack({
  commanders,
  primaryId,
  width,
  onOpen,
  picking,
}: {
  picking?: Picking;
  commanders: readonly [ListEntry, ListEntry];
  /** The entry that starts in front: the deck's primary commander. */
  primaryId?: string;
  width: number;
  onOpen: (entry: ListEntry) => void;
}) {
  const primaryIndex = commanders[1].id === primaryId ? 1 : 0;
  // Which commander is in front: 0 or 1. The `order` value runs between them as they swap.
  const [frontIndex, setFrontIndex] = useState(primaryIndex);
  const [order] = useState(() => new Animated.Value(primaryIndex));
  // Which way the latest swap ran (1: toward the second commander), for which card swings out where.
  const [direction] = useState(() => new Animated.Value(1));
  const [peeks] = useState(() => [new Animated.Value(0), new Animated.Value(0)] as const);
  // Halfway through a swap the cards are apart, so the one coming forward goes on top then.
  const [onTop, setOnTop] = useState(primaryIndex);
  const [swapping, setSwapping] = useState(false);
  const native = Platform.OS !== 'web';
  // True while a swap runs, so moving the mouse (hover in or out) can't touch the animations and cut it short.
  const swappingNow = useRef(false);

  useEffect(() => {
    const listener = order.addListener(({ value }) => setOnTop(value < 0.5 ? 0 : 1));
    return () => order.removeListener(listener);
  }, [order]);
  const cardWidth = Math.round(width / (1 + offsetX));
  const cardHeight = (cardWidth * 680) / 488;
  const dx = cardWidth * offsetX;
  const dy = cardHeight * offsetY;

  const peekTo = (index: number, value: number) =>
    !swappingNow.current &&
    Animated.timing(peeks[index]!, { toValue: value, duration: peekTime, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
  const bringForward = () => {
    if (swapping || swappingNow.current) return;
    const target = 1 - frontIndex;
    swappingNow.current = true;
    setSwapping(true);
    direction.setValue(target === 1 ? 1 : -1);
    // Each runs on its own (not in a parallel group, which stops them all when one is interrupted), and
    // hover changes are ignored until the swap is done, so the swap always plays out.
    for (const peek of peeks) {
      Animated.timing(peek, { toValue: 0, duration: swapTime, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
    }
    Animated.timing(order, { toValue: target, duration: swapTime, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }).start(() => {
      swappingNow.current = false;
      setFrontIndex(target);
      setSwapping(false);
    });
  };

  // Out to the side and back halfway through a swap: the card coming forward swings out to
  // the left and round, the one going back eases out to the right a little.
  const bump = order.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 0] });
  const swing = Animated.multiply(bump, direction);
  const place = (index: 0 | 1) => {
    // Where this card is at each end: in front (down and right) or behind (top left).
    const range = index === 0 ? [1, 0] : [0, 1];
    const side = index === 0 ? [-cardWidth * 0.32, 0, cardWidth * 0.14] : [cardWidth * 0.14, 0, -cardWidth * 0.32];
    return [
      {
        translateX: Animated.add(
          Animated.add(
            order.interpolate({ inputRange: [0, 1], outputRange: range.map((at) => at * dx) }),
            swing.interpolate({ inputRange: [-1, 0, 1], outputRange: side, extrapolate: 'clamp' }),
          ),
          peeks[index]!.interpolate({ inputRange: [0, 1], outputRange: [0, -cardWidth * peekX] }),
        ),
      },
      {
        translateY: Animated.add(
          order.interpolate({ inputRange: [0, 1], outputRange: range.map((at) => at * dy) }),
          peeks[index]!.interpolate({ inputRange: [0, 1], outputRange: [0, -cardHeight * peekY] }),
        ),
      },
    ];
  };

  return (
    <Animated.View style={{ width: cardWidth + dx, height: cardHeight + dy }}>
      {commanders.map((entry, index) => {
        const inFront = index === frontIndex;
        return (
          <Animated.View
            key={entry.id}
            style={[styles.card, inFront && styles.shadow, { zIndex: index === onTop ? 2 : 1, transform: place(index as 0 | 1) }]}>
            <CardWithButtons entry={entry} width={cardWidth} showFlip={inFront}>
              {(turn) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={inFront ? `Commander ${entry.card?.name ?? ''}` : `Bring ${entry.card?.name ?? 'the other commander'} to front`}
                  {...(picking && inFront ? pressProps(entry, undefined, { ...picking, onOpen }) : { onPress: inFront ? () => onOpen(entry) : bringForward })}
                  onHoverIn={inFront ? undefined : () => peekTo(index, 1)}
                  onHoverOut={() => peekTo(index, 0)}>
                  <CardImage entry={entry} width={cardWidth} turn={turn} />
                  {inFront && <StatusTabs entry={entry} />}
                  {picking?.selected.has(entry.id) && <SelectedMark width={cardWidth} />}
                </Pressable>
              )}
            </CardWithButtons>
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', top: 0, left: 0 },
  // Lifts the front card off the one behind it.
  shadow: { boxShadow: '0 4px 14px rgba(0, 0, 0, 0.45)', borderRadius: 16 },
});
