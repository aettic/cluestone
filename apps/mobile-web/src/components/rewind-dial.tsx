import { type TrackerGame, rewindLabels, rewindMaxAngle, rewindStep, snapshotAt, turnOrder } from '@cluestone/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, type GestureResponderEvent, StyleSheet, Text, type TextStyle, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useLifeFont } from '@/components/life-font';
import type { Point } from '@/components/turn-button';
import { seatColorValues } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Smallest signed difference between two angles, in degrees. */
function angleDelta(to: number, from: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

const firstColor = '#ff6a2b';
/** How far each end glow reaches, in degrees. Rewind needs 2 turns or more, so the ends are at least 180° apart and two glows of up to 90° never meet. */
const glowSpan = 75;

/**
 * Glows on the rim that build up toward the two ends of the clock: green into Now and red into turn 1.
 * The hand passes through them and stops where they end. `from` is the end's angle in degrees clockwise
 * from the top; `toward` is which way the glow fades out from it: 1 clockwise, -1 counter-clockwise.
 */
function EndGlow({ size, from, toward, span, color }: { size: number; from: number; toward: 1 | -1; span: number; color: string }) {
  const center = size / 2;
  const inner = size * 0.05;
  const point = (degrees: number, radius: number) => {
    const radians = (degrees * Math.PI) / 180;
    return `${center + radius * Math.sin(radians)} ${center - radius * Math.cos(radians)}`;
  };
  // Enough slices to look smooth; each one is a separate native path to draw.
  const pieces = 32;
  return (
    <Svg pointerEvents="none" width={size} height={size} style={StyleSheet.absoluteFill}>
      {Array.from({ length: pieces }, (_, index) => {
        const a = from + (toward * span * index) / pieces;
        const b = from + (toward * span * (index + 1)) / pieces;
        const sweep = toward === 1 ? 1 : 0;
        return (
          <Path
            key={index}
            fill={color}
            fillOpacity={0.7 * (1 - (index + 0.5) / pieces) ** 2.6}
            d={`M ${point(a, inner)} L ${point(a, center)} A ${center} ${center} 0 0 ${sweep} ${point(b, center)} L ${point(b, inner)} A ${inner} ${inner} 0 0 ${1 - sweep} ${point(a, inner)} Z`}
          />
        );
      })}
    </Svg>
  );
}

/** Fades its children in when `visible` turns on and out when it turns off. */
function GlowFade({ visible, children }: { visible: boolean; children: ReactNode }) {
  const [opacity] = useState(() => new Animated.Value(visible ? 1 : 0));
  useEffect(() => {
    Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: 400, useNativeDriver: true }).start();
  }, [opacity, visible]);
  return (
    <Animated.View pointerEvents="none" shouldRasterizeIOS renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, { opacity }]}>
      {children}
    </Animated.View>
  );
}

/**
 * The Rewind clock, drawn inside the radial menu's disc: a single hand, Now at 12, and the
 * turn numbers where the hours would be. Drag anywhere to wind the hand back (past a full lap
 * in long games), or tap a number to jump to it. `back` is how many turns before now.
 */
export function RewindDial({
  size,
  origin,
  game,
  back,
  onChange,
}: {
  size: number;
  /** The disc's center in window coordinates. */
  origin: { current: Point };
  game: TrackerGame;
  back: number;
  onChange: (back: number) => void;
}) {
  const colors = usePalette();
  const lifeFont = useLifeFont();
  const turns = game.turn;
  const step = rewindStep(turns);
  const labels = rewindLabels(turns, back);
  const center = size / 2;
  const labelRadius = size * 0.39;
  const handRadius = size * 0.32;
  const fontSize = Math.max(14, Math.min(26, size * 0.05)) * (labels.length > 8 ? 1 : 1.15);
  const box = fontSize * 3.2;
  // The hand's angle in degrees counter-clockwise from Now. It follows the finger freely and
  // settles on a turn when let go.
  const [angle] = useState(() => new Animated.Value(back * step));
  const snapTo = (target: number) =>
    Animated.spring(angle, { toValue: target * step, useNativeDriver: true, speed: 18, bounciness: 5 }).start();

  const drag = useRef({ last: 0, total: 0, startX: 0, startY: 0, moved: false });
  const live = useRef({ back, labels, step, turns });
  useEffect(() => {
    live.current = { back, labels, step, turns };
  });
  const pointerAngle = (event: GestureResponderEvent) => {
    const dx = event.nativeEvent.pageX - origin.current.x;
    const dy = event.nativeEvent.pageY - origin.current.y;
    // Counter-clockwise from the top: winding back is the way the hand moves.
    return (-Math.atan2(dx, -dy) * 180) / Math.PI;
  };

  return (
    <View
      testID="rewind-dial"
      style={StyleSheet.absoluteFill}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        angle.stopAnimation();
        drag.current = {
          last: pointerAngle(event),
          total: live.current.back * live.current.step,
          startX: event.nativeEvent.pageX,
          startY: event.nativeEvent.pageY,
          moved: false,
        };
      }}
      onResponderMove={(event) => {
        const state = drag.current;
        const { pageX, pageY } = event.nativeEvent;
        if (!state.moved && Math.hypot(pageX - state.startX, pageY - state.startY) < 8) return;
        state.moved = true;
        const now = pointerAngle(event);
        state.total = Math.min(rewindMaxAngle(live.current.turns), Math.max(0, state.total + angleDelta(now, state.last)));
        state.last = now;
        angle.setValue(state.total);
        const next = Math.round(state.total / live.current.step);
        if (next !== live.current.back) onChange(next);
      }}
      onResponderRelease={(event) => {
        if (drag.current.moved) return snapTo(live.current.back);
        // A tap jumps to the number closest to it.
        const tapped = ((-pointerAngle(event) % 360) + 360) % 360;
        let best = live.current.labels[0];
        for (const label of live.current.labels) {
          if (Math.abs(angleDelta(label.angle, tapped)) < Math.abs(angleDelta(best!.angle, tapped))) best = label;
        }
        if (!best) return;
        onChange(best.back);
        snapTo(best.back);
      }}>
      {/* Each glow is there only while the number at its end is on the clock, and fades in or out as that changes. */}
      <GlowFade visible={labels.some((label) => label.turn === turns)}>
        <EndGlow size={size} from={0} toward={-1} span={glowSpan} color={colors.tint} />
      </GlowFade>
      <GlowFade visible={labels.some((label) => label.turn === 1)}>
        <EndGlow
          size={size}
          from={(((360 - (turns - 1) * step) % 360) + 360) % 360}
          toward={1}
          span={glowSpan}
          color={firstColor}
        />
      </GlowFade>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ rotate: angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '-360deg'] }) }] },
        ]}>
        <View
          style={{
            position: 'absolute',
            left: center - 1.5,
            top: center - handRadius,
            width: 3,
            height: handRadius,
            borderRadius: 1.5,
            backgroundColor: colors.text,
          }}
        />
      </Animated.View>
      {labels.map((label, position) => {
        const radians = (label.angle * Math.PI) / 180;
        return (
          <DialNumber
            key={position}
            turn={label.turn}
            selected={label.back === back}
            fontSize={fontSize}
            box={box}
            left={center + labelRadius * Math.sin(radians) - box / 2}
            top={center - labelRadius * Math.cos(radians) - box / 2}
            font={lifeFont}
            delay={position * 40}
          />
        );
      })}
    </View>
  );
}

/** A turn number on the clock. The one the hand is on grows, smoothly. */
function DialNumber({
  turn,
  selected,
  fontSize,
  box,
  left,
  top,
  font,
  delay,
}: {
  turn: number;
  selected: boolean;
  fontSize: number;
  box: number;
  left: number;
  top: number;
  font?: TextStyle;
  /** Wait this long before popping in, so a change ripples around the clock. */
  delay: number;
}) {
  const colors = usePalette();
  const [grow] = useState(() => new Animated.Value(selected ? 1 : 0));
  useEffect(() => {
    Animated.timing(grow, { toValue: selected ? 1 : 0, duration: 160, useNativeDriver: true }).start();
  }, [grow, selected]);
  // When the hand crosses 12 and the numbers change, the new numbers pop in one after another, going round from 12 the way the hand winds.
  const [swap] = useState(() => new Animated.Value(1));
  const shown = useRef(turn);
  useEffect(() => {
    if (shown.current === turn) return;
    shown.current = turn;
    swap.setValue(0);
    Animated.timing(swap, { toValue: 1, duration: 260, delay, useNativeDriver: true }).start();
  }, [swap, turn, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        opacity: swap,
        position: 'absolute',
        left,
        top,
        width: box,
        height: box,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [
          { scale: grow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) },
          { scale: swap.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
        ],
      }}>
      <Text style={[font, { fontSize, fontWeight: font ? 'normal' : '700', color: selected ? colors.text : colors.textMuted }]}>
        {turn}
      </Text>
    </Animated.View>
  );
}

/** What the table looked like at the turn the hand points to: turn, round, and each seat's life. */
export function RewindPreview({ game, back }: { game: TrackerGame; back: number }) {
  const colors = usePalette();
  const snapshot = snapshotAt(game, game.turn - back);
  if (!snapshot) return null;
  return (
    <View
      testID="rewind-preview"
      style={[styles.preview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]} testID="rewind-turn">
        {back === 0 ? 'Now · ' : ''}Turn {snapshot.turn} · Round {snapshot.round}
      </Text>
      <View style={styles.seats}>
        {turnOrder(game.seatCount).map((seat) => (
          <View key={seat} style={styles.seat}>
            <View style={[styles.dot, { backgroundColor: seatColorValues[game.colors[seat]!] }]} />
            <Text style={[styles.life, { color: colors.text }, snapshot.activeSeat === seat && styles.active]}>{snapshot.life[seat]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { alignSelf: 'center', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 14, fontWeight: '700' },
  seats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  life: { fontSize: 15, fontVariant: ['tabular-nums'] },
  active: { fontWeight: '800', textDecorationLine: 'underline' },
});
