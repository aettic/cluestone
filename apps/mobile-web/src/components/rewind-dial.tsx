import { type TrackerGame, rewindLabels, rewindMaxAngle, rewindStep, snapshotAt } from '@cluestone/domain';
import { useEffect, useRef } from 'react';
import { type GestureResponderEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';

import { useLifeFont } from '@/components/life-font';
import type { Point } from '@/components/turn-button';
import { seatColorValues } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Smallest signed difference between two angles, in degrees. */
function angleDelta(to: number, from: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

/**
 * The Rewind clock, drawn inside the radial menu's disc: a single hand, Now at 12, and the
 * turn numbers where the hours would be. Drag anywhere to wind the hand back (past a full lap
 * in long games), or tap a number to jump to it. `back` is how many turns before now.
 */
export function RewindDial({
  size,
  innerRadius,
  origin,
  game,
  back,
  onChange,
}: {
  size: number;
  innerRadius: number;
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
  const handAngle = (((360 - back * step) % 360) * Math.PI) / 180;
  const at = (angle: number, radius: number) => ({
    x: center + radius * Math.sin(angle),
    y: center - radius * Math.cos(angle),
  });
  const tip = at(handAngle, handRadius);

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
        const next = Math.round(state.total / live.current.step);
        if (next !== live.current.back) onChange(next);
      }}
      onResponderRelease={(event) => {
        if (drag.current.moved) return;
        // A tap jumps to the number closest to it.
        const angle = ((-pointerAngle(event) % 360) + 360) % 360;
        let best = live.current.labels[0];
        for (const label of live.current.labels) {
          if (Math.abs(angleDelta(label.angle, angle)) < Math.abs(angleDelta(best!.angle, angle))) best = label;
        }
        if (best) onChange(best.back);
      }}>
      <Svg pointerEvents="none" width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={center} cy={center} r={labelRadius + fontSize * 1.2} fill="none" stroke={colors.border} strokeWidth={1} />
        <Line x1={center} y1={center} x2={tip.x} y2={tip.y} stroke={colors.text} strokeWidth={3} strokeLinecap="round" />
        <Circle cx={center} cy={center} r={innerRadius} fill={colors.background} />
        {labels.map((label) => {
          const place = at((label.angle * Math.PI) / 180, labelRadius);
          const selected = label.back === back;
          return (
            <Circle
              key={`dot-${label.back}`}
              cx={place.x}
              cy={place.y}
              r={fontSize * 0.95}
              fill={selected ? colors.text : colors.surface}
              stroke={colors.border}
              strokeWidth={1}
            />
          );
        })}
        {labels.map((label) => {
          const place = at((label.angle * Math.PI) / 180, labelRadius);
          const selected = label.back === back;
          return (
            <SvgText
              key={`n-${label.back}`}
              x={place.x}
              y={place.y + fontSize * 0.35}
              fontSize={fontSize}
              fontFamily={lifeFont?.fontFamily}
              fontWeight={lifeFont ? 'normal' : 'bold'}
              textAnchor="middle"
              fill={selected ? colors.background : colors.text}>
              {label.turn}
            </SvgText>
          );
        })}
      </Svg>
    </View>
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
        {snapshot.life.map((life, seat) => (
          <View key={seat} style={styles.seat}>
            <View style={[styles.dot, { backgroundColor: seatColorValues[game.colors[seat]!] }]} />
            <Text style={[styles.life, { color: colors.text }, snapshot.activeSeat === seat && styles.active]}>{life}</Text>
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
