import { type CommanderSlot, type TrackerGame, commanderDamageLimit, turnOrder } from '@cluestone/domain';
import { ArtImage } from '@/components/art-image';
import { Check, X } from 'lucide-react-native';
import { useId, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useLifeFont } from '@/components/life-font';
import { LifeTapZones } from '@/components/life-tap-zones';
import type { SeatMetrics } from '@/components/seat-metrics';
import { radius, seatColorValues } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** One opponent commander whose damage to a seat is being edited. */
export interface DamageSource {
  source: number;
  slot: CommanderSlot;
}

function sourceName(game: TrackerGame, { source, slot }: DamageSource): string {
  return game.partner[source] ? `Seat ${source + 1} commander ${slot + 1}` : `Seat ${source + 1}`;
}

/** Partner commanders' names until decks are linked. */
const slotLabels = ['Commander 1', 'Commander 2'] as const;

/**
 * The seat's name (or the damage screen's title), centered a quarter of the
 * way down from the top of the seat. Anything in `above` sits just over it.
 * With `onPress`, the name is a button (a soft pill), for choosing who sits there.
 */
/** The space above and below a tappable seat name, which makes it easier to hit. */
const labelPadding = 8;

export function SeatLabel({
  text,
  metrics,
  above,
  onPress,
  accessibilityLabel,
  below,
  clear,
}: {
  text: string;
  metrics: SeatMetrics;
  above?: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Sits under the big number (three quarters of the way down) instead of above it. */
  below?: boolean;
  /** Keeps the label's bottom edge above `line` (points from the seat's top): on a short seat it moves up from its usual quarter. */
  clear?: { seatHeight: number; line: number };
}) {
  const lineHeight = Math.round(metrics.labelSize * 1.3);
  const halfHeight = lineHeight / 2 + (onPress ? labelPadding : 0);
  // Never so far up that it leaves the seat.
  const lift = clear ? Math.max(0, Math.min(clear.seatHeight / 4 + halfHeight + 2 - clear.line, clear.seatHeight / 4 - halfHeight - 4)) : 0;
  const label = (
    <Text numberOfLines={1} style={[styles.label, { fontSize: metrics.labelSize, lineHeight }]}>
      {text}
    </Text>
  );
  return (
    // A tappable label is a bigger pill, still centered on the same line.
    <View style={[styles.labelSlot, below && styles.labelBelow, { marginTop: -halfHeight - lift }]}>
      {above && <View style={styles.aboveLabel}>{above}</View>}
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? text}
          onPress={onPress}
          hitSlop={10}
          style={({ pressed }) => [styles.labelButton, pressed && styles.labelPressed]}>
          {label}
        </Pressable>
      ) : (
        label
      )}
    </View>
  );
}

/**
 * The commander damage a seat has taken: one indicator for each opponent, in
 * that opponent's color, centered a quarter of the way up from the bottom of
 * the seat. It is a circle, or for an opponent with Partner on, a pill showing
 * both commanders' damage (commander 1 on the left). Tap it to edit that damage.
 */
export function CommanderDamageRow({
  game,
  seat,
  metrics,
  onOpen,
}: {
  game: TrackerGame;
  seat: number;
  metrics: SeatMetrics;
  onOpen: (damage: DamageSource) => void;
}) {
  const sources = turnOrder(game.seatCount).filter((source) => source !== seat);
  const { circleSize, circleFontSize, circleGap } = metrics;
  return (
    <View style={[styles.row, { marginBottom: -circleSize / 2, gap: circleGap }]}>
      {sources.map((source) => {
        const partner = game.partner[source] === true;
        const values = (partner ? [0, 1] : [0]).map((slot) => game.commanderDamage[seat]?.[source]?.[slot] ?? 0);
        return (
          <Pressable
            key={source}
            accessibilityRole="button"
            accessibilityLabel={`Seat ${seat + 1} damage from Seat ${source + 1}`}
            accessibilityValue={{ text: values.join(' and ') }}
            accessibilityHint="Opens commander damage"
            onPress={() => onOpen({ source, slot: 0 })}
            style={({ pressed }) => [
              styles.indicator,
              { minWidth: circleSize, height: circleSize, borderRadius: circleSize / 2 },
              partner && styles.pill,
              { backgroundColor: seatColorValues[game.colors[source]!] },
              values.some((value) => value >= commanderDamageLimit) && styles.lethal,
              pressed && styles.pressed,
            ]}>
            {values.map((value, slot) => (
              <View key={slot} style={styles.pillPart}>
                {slot === 1 && <View style={styles.divider} />}
                <Text style={[styles.value, { fontSize: circleFontSize, minWidth: circleSize * 0.68 }, value === 0 && styles.zero]}>
                  {value}
                </Text>
              </View>
            ))}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Fills a seat while one opponent's commander damage is edited: the seat takes
 * on that opponent's color, the big number is the damage, and the halves work
 * like life (tap for 1, hold for 10). The title and number sit exactly where the
 * seat's name and life do. For an opponent with Partner on, a switch above the
 * title picks which of their commanders the damage is from. The X where the
 * indicators were closes it.
 */
export function CommanderDamageEditor({
  game,
  seat,
  damage,
  metrics,
  onChange,
  onSet,
  onSelect,
  onClose,
}: {
  game: TrackerGame;
  seat: number;
  damage: DamageSource;
  metrics: SeatMetrics;
  onChange: (delta: number) => void;
  /** Sets the damage to a typed value, without moving life (a manual override). */
  onSet: (value: number) => void;
  onSelect: (damage: DamageSource) => void;
  onClose: () => void;
}) {
  const lifeFont = useLifeFont();
  const value = game.commanderDamage[seat]?.[damage.source]?.[damage.slot] ?? 0;
  const partner = game.partner[damage.source] === true;
  const name = sourceName(game, damage);
  const switcher = partner && (
    <View accessibilityRole="tablist" style={styles.switcher}>
      {slotLabels.map((label, slot) => {
        const selected = damage.slot === slot;
        return (
          <Pressable
            key={label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={label}
            onPress={() => onSelect({ source: damage.source, slot: slot as CommanderSlot })}
            style={[styles.choice, selected && styles.choiceSelected]}>
            <Text style={[styles.choiceText, { fontSize: metrics.labelSize - 1 }, selected && styles.choiceTextSelected]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <View style={[StyleSheet.absoluteFill, styles.editor, { backgroundColor: seatColorValues[game.colors[damage.source]!] }]}>
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <LifeTapZones label={`Seat ${seat + 1} damage from ${name}:`} noun="damage" iconSize={metrics.iconSize} onChange={onChange} entry={{ value, size: metrics.lifeSize, title: `Commander damage from ${name}`, who: `commander damage from ${name}`, min: 0, onSet }} />
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Text
          style={[styles.number, lifeFont, { fontSize: metrics.lifeSize }]}
          accessibilityLabel={`Seat ${seat + 1} commander damage from ${name}`}>
          {value}
        </Text>
      </View>
      <SeatLabel text={`Seat ${damage.source + 1} commander damage`} metrics={metrics} above={switcher || undefined} />
      <View style={[styles.row, { marginBottom: -metrics.circleSize / 2 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close commander damage"
          onPress={onClose}
          style={({ pressed }) => [
            styles.close,
            {
              width: metrics.closeSize,
              height: metrics.closeSize,
              borderRadius: metrics.closeSize / 2,
              marginVertical: (metrics.circleSize - metrics.closeSize) / 2,
            },
            pressed && styles.pressed,
          ]}>
          <X size={metrics.closeSize * 0.5} strokeWidth={2.5} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}

/**
 * A soft glow of `color` along all four edges of a seat, fading to nothing toward the middle. It
 * measures the seat itself, so it follows the seat's size and position when they change (full screen,
 * rotating, a different table).
 */
export function InnerGlow({ color, strength = 0.35 }: { color: string; strength?: number }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const depth = 34;
  // SVG ids can't hold useId's colons, and each seat's glow needs its own.
  const key = useId().replace(/[^a-zA-Z0-9]/g, '');
  const fade = (name: string, x2: number, y2: number, reverse = false) => (
    <LinearGradient id={`${key}-${name}`} x1="0" y1="0" x2={String(x2)} y2={String(y2)}>
      <Stop offset="0" stopColor={color} stopOpacity={reverse ? 0 : strength} />
      <Stop offset="1" stopColor={color} stopOpacity={reverse ? strength : 0} />
    </LinearGradient>
  );
  const { width, height } = size;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(event) => setSize(event.nativeEvent.layout)}>
      {width > 0 && height > 0 && (
        <Svg width={width} height={height}>
          <Defs>
            {fade('top', 0, 1)}
            {fade('bottom', 0, 1, true)}
            {fade('left', 1, 0)}
            {fade('right', 1, 0, true)}
          </Defs>
          <Rect x={0} y={0} width={width} height={depth} fill={`url(#${key}-top)`} />
          <Rect x={0} y={height - depth} width={width} height={depth} fill={`url(#${key}-bottom)`} />
          <Rect x={0} y={0} width={depth} height={height} fill={`url(#${key}-left)`} />
          <Rect x={width - depth} y={0} width={depth} height={height} fill={`url(#${key}-right)`} />
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  labelBelow: { top: '78%' },
  dim: { backgroundColor: 'rgba(0,0,0,0.5)' },
  half: { flex: 1, justifyContent: 'center' },
  // One of two commanders' halves: its own card on the seat's color.
  splitHalf: { backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: radius.md, overflow: 'hidden' },
  received: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16, borderRadius: radius.lg - 3 },
  receivedTitle: { color: '#fff', fontWeight: '700', textAlign: 'center' },
  returnButton: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  // Centered a quarter of the way up from the bottom of the seat.
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '25%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    pointerEvents: 'box-none',
  },
  // Centered a quarter of the way down from the top of the seat.
  labelSlot: { position: 'absolute', top: '25%', left: 0, right: 0, alignItems: 'center', pointerEvents: 'box-none' },
  labelButton: {
    maxWidth: '90%',
    minWidth: 120,
    alignItems: 'center',
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingHorizontal: 14,
    paddingVertical: labelPadding,
  },
  labelPressed: { backgroundColor: 'rgba(0,0,0,0.35)' },
  aboveLabel: { position: 'absolute', bottom: '100%', left: 0, right: 0, marginBottom: 8, alignItems: 'center' },
  label: { color: '#fff', fontWeight: '600', textAlign: 'center', paddingHorizontal: 8, pointerEvents: 'none' },
  center: { alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  indicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.6)',
    userSelect: 'none',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  // A pill is as tall as a circle and as wide as its two numbers.
  pill: { paddingHorizontal: 4 },
  pillPart: { flexDirection: 'row', alignItems: 'center', height: '100%' },
  divider: { width: 1.5, height: '55%', backgroundColor: 'rgba(255,255,255,0.55)' },
  value: { color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center', paddingHorizontal: 4 },
  lethal: { borderColor: '#fff', borderWidth: 3 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.94 }] },
  zero: { opacity: 0.75 },
  // Inside the seat's 3-point border, so its corners follow the seat's.
  editor: { overflow: 'hidden', borderRadius: radius.lg - 3 },
  shade: { backgroundColor: 'rgba(15,18,28,0.6)', pointerEvents: 'none' },
  switcher: { flexDirection: 'row', padding: 3, gap: 3, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.35)' },
  choice: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 15, justifyContent: 'center', userSelect: 'none' },
  choiceSelected: { backgroundColor: 'rgba(255,255,255,0.9)' },
  choiceText: { color: 'rgba(255,255,255,0.85)', fontWeight: '600' },
  choiceTextSelected: { color: '#1c1c1e' },
  number: { color: '#fff', fontWeight: '700', fontVariant: ['tabular-nums'] },
  close: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.6)',
  },
});

/** Seat area in points, measured so a split seat can lay its halves along the long side. */
function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return [size, (event: LayoutChangeEvent) => setSize(event.nativeEvent.layout)] as const;
}

/**
 * In the commander damage view (iOS), every seat but the one being swiped shows the damage that
 * player has dealt to the swiped seat: their color, a big number, and tap halves like life.
 * An opponent with Partner on is split 50/50 along the seat's long side, one half per commander.
 */
export function CommanderDamageDealt({
  game,
  receiver,
  source,
  metrics,
  art,
  onChange,
  onSet,
}: {
  game: TrackerGame;
  receiver: number;
  source: number;
  metrics: SeatMetrics;
  /** The art of each of the source seat's commanders (a partner's is the second), when known. */
  art?: readonly (string | undefined)[];
  onChange: (slot: CommanderSlot, delta: number) => void;
  /** Sets a commander's damage to a typed value, without moving life (a manual override). */
  onSet: (slot: CommanderSlot, value: number) => void;
}) {
  const lifeFont = useLifeFont();
  const [size, onLayout] = useSize();
  const partner = game.partner[source] === true;
  const slots: CommanderSlot[] = partner ? [0, 1] : [0];
  const sideBySide = size.width > size.height;
  return (
    <Animated.View
      entering={FadeIn.duration(260)}
      // Opening and closing only fade: the damage view in, out, and the seat's life total back in.
      exiting={FadeOut.duration(200)}
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, styles.editor]}>
      {/* A dark wash over whatever the seat already shows (its art, say). */}
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      <View style={[StyleSheet.absoluteFill, { flexDirection: sideBySide ? 'row' : 'column', gap: partner ? 3 : 0 }]}>
        {slots.map((slot) => {
          const value = game.commanderDamage[receiver]?.[source]?.[slot] ?? 0;
          const name = partner ? `Seat ${source + 1} commander ${slot + 1}` : `Seat ${source + 1}`;
          return (
            <View key={slot} style={[styles.half, partner && styles.splitHalf]}>
              {partner && art?.[slot] ? (
                <>
                  <ArtImage source={{ uri: art[slot] }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                  <View style={[StyleSheet.absoluteFill, styles.dim]} />
                </>
              ) : null}
              <LifeTapZones
                label={`Seat ${receiver + 1} damage from ${name}:`}
                noun="damage"
                iconSize={metrics.iconSize}
                onChange={(delta) => onChange(slot, delta)}
                entry={{ value, size: partner ? Math.round(metrics.lifeSize * 0.72) : metrics.lifeSize, title: `Commander damage from ${name}`, who: `commander damage from ${name}`, min: 0, onSet: (next) => onSet(slot, next) }}
              />
              <View style={[StyleSheet.absoluteFill, styles.center]}>
                <Animated.View key={value} entering={FadeIn.duration(160)}>
                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={[styles.number, lifeFont, { fontSize: partner ? Math.round(metrics.lifeSize * 0.72) : metrics.lifeSize }]}
                    accessibilityLabel={`Seat ${receiver + 1} commander damage from ${name}`}>
                    {value}
                  </Text>
                </Animated.View>
              </View>
            </View>
          );
        })}
      </View>
    </Animated.View>
  );
}

/** Covers the swiped seat in the commander damage view: what it shows, and the way back. */
/** It waits under the seat's face all the time, so a sideways drag has something to reveal. */
export function CommanderDamageReceived({ metrics, color, active, onClose }: { metrics: SeatMetrics; color: string; active: boolean; onClose: () => void }) {
  const colors = usePalette();
  return (
    <View
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, styles.received, { backgroundColor: color }]}>
      <Text style={[styles.receivedTitle, { fontSize: Math.round(metrics.labelSize * 1.5) }]}>Commander damage</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Done"
        onPress={onClose}
        style={({ pressed }) => [styles.returnButton, { backgroundColor: colors.tint }, pressed && styles.pressed]}>
        <Check size={28} strokeWidth={2.5} color="#fff" />
      </Pressable>
    </View>
  );
}
