import { Check, Dices, Flag, Minimize, Pause, Play, Plus, RotateCcw, Settings, Undo2, X } from 'lucide-react-native';
import { type ComponentRef, type ComponentType, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { noHover } from '@/components/hover';
import { AccessibilityInfo, Animated, Easing, type GestureResponderEvent, Modal, Pressable, StyleSheet, Text, type TextStyle, View, useWindowDimensions } from 'react-native';

import { CoinHeadsIcon, CoinTailsIcon, D4Icon, D6Icon, D8Icon, D10Icon, D12Icon, D20Icon } from '@/components/dice-icons';
import { useLifeFont } from '@/components/life-font';
import type { Point } from '@/components/turn-button';
import Svg, { Circle, Defs, Path, RadialGradient, Stop, Text as SvgText, TextPath } from 'react-native-svg';
import { RewindDial, RewindPreview } from '@/components/rewind-dial';
import { type TrackerGame, rollDie } from '@cluestone/domain';
import { usePalette } from '@/theme/use-palette';

/** The center button's options, clockwise from the top. Same order as the plugin. */
export const gameMenuOptions = [
  { action: 'random', label: 'Random', Icon: Dices },
  { action: 'settings', label: 'Settings', Icon: Settings },
  { action: 'extra', label: 'Extra turn', Icon: Plus },
  { action: 'rewind', label: 'Rewind', Icon: Undo2 },
  { action: 'reset', label: 'Reset', Icon: RotateCcw },
  { action: 'end', label: 'End game', Icon: Flag },
  { action: 'pause', label: 'Pause', Icon: Pause },
] as const satisfies readonly { action: string; label: string; Icon: IconComponent }[];

/** iOS modals default to portrait only, which gives them a differently sized, rotated frame in landscape. */
const allOrientations = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'] as const;

type IconComponent = ComponentType<{ size: number; color: string; strokeWidth?: number }>;

/** What the Random option's menu offers, in the same eight slices. A die rolls 1 to `sides`. */
const randomOptions = [
  { action: 'coin', label: 'Coin', Icon: CoinHeadsIcon, sides: 2 },
  { action: 'd4', label: 'd4', Icon: D4Icon, sides: 4 },
  { action: 'd6', label: 'd6', Icon: D6Icon, sides: 6 },
  { action: 'd8', label: 'd8', Icon: D8Icon, sides: 8 },
  { action: 'd10', label: 'd10', Icon: D10Icon, sides: 10 },
  { action: 'd12', label: 'd12', Icon: D12Icon, sides: 12 },
  { action: 'd20', label: 'd20', Icon: D20Icon, sides: 20 },
  // There's no d100 drawing: the d10's does the job, and the label says which die.
  { action: 'd100', label: 'd100', Icon: D10Icon, sides: 100 },
] as const;

interface Roll {
  /** Changes with every roll, so the animation restarts even for the same die. */
  id: number;
  option: (typeof randomOptions)[number];
  value: number;
}

/** Added last, while the tracker is full screen on iPhone Duo: the way back to the rail. */
const exitFullScreenOption = { action: 'exitFullScreen', label: 'Exit full screen', Icon: Minimize } as const;

export type GameMenuAction = (typeof gameMenuOptions)[number]['action'] | (typeof exitFullScreenOption)['action'];

/**
 * Which part of the menu a point falls on, measured from the menu's center:
 * an option's index, or undefined for the center (close) and outside the disc.
 */
export function sectorAt(
  dx: number,
  dy: number,
  outerRadius: number,
  innerRadius: number,
  count: number = gameMenuOptions.length,
): number | undefined {
  const sectorAngle = 360 / count;
  const distance = Math.hypot(dx, dy);
  if (distance <= innerRadius || distance > outerRadius) return undefined;
  // 0° points up and angles grow clockwise, like the options.
  const degrees = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360 + sectorAngle / 2) % 360;
  return Math.floor(degrees / sectorAngle) % count;
}

/**
 * The radial game menu that opens when the center button is held. It spreads
 * out from the button: its center sits on the button's center, and its close
 * button covers the turn button exactly. The whole wedge of an option is its
 * tap area. The center button closes the menu, as
 * does tapping outside it.
 */
export function GameMenu({
  center,
  centerSize,
  disabled,
  paused = false,
  fullScreen = false,
  game,
  onRewind,
  onChoose,
  onClose,
}: {
  /** Where the turn button's center is, in window coordinates. */
  center: Point;
  centerSize: number;
  disabled: Partial<Record<GameMenuAction, boolean>>;
  /** While the game is paused, the Pause option reads Resume. */
  paused?: boolean;
  /** While the tracker is full screen, a last option leaves it. */
  fullScreen?: boolean;
  /** The game, for the Rewind clock's preview. */
  game?: TrackerGame;
  /** Rewind to the start of this turn. */
  onRewind?: (turn: number) => void;
  onChoose: (action: GameMenuAction) => void;
  onClose: () => void;
}) {
  const colors = usePalette();
  const lifeFont = useLifeFont();
  const window = useWindowDimensions();
  // As big as fits around the button, so no wedge is cut off by the window edge.
  const room = Math.min(center.x, window.width - center.x, center.y, window.height - center.y) - 8;
  const size = Math.max(centerSize * 2.6, Math.min(window.width * 0.94, window.height * 0.76, 560, room * 2));
  // The center was measured for this window size; if the window changes (rotation, Duo opening or closing), close rather than show a stale wheel.
  const opened = useRef({ width: window.width, height: window.height });
  useEffect(() => {
    if (opened.current.width !== window.width || opened.current.height !== window.height) onClose();
  }, [window.width, window.height, onClose]);
  const [spread] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(spread, { toValue: 1, useNativeDriver: true, speed: 22, bounciness: 4 }).start();
  }, [spread]);
  const disc = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  const [lit, setLit] = useState<number>();
  // The Random option swaps the wedges for dice; a roll then shows in the center.
  const [randomMode, setRandomMode] = useState(false);
  const [roll, setRoll] = useState<Roll>();
  // The Rewind option swaps the wedges for a clock; the hand is `rewindBack` turns before now.
  const [rewindMode, setRewindMode] = useState(false);
  const [rewindBack, setRewindBack] = useState(0);
  const options: readonly { action: string; label: string; Icon: IconComponent }[] = randomMode
    ? randomOptions
    : fullScreen
      ? [...gameMenuOptions, exitFullScreenOption]
      : gameMenuOptions;
  const sectorAngle = 360 / options.length;

  const locate = (event: GestureResponderEvent) =>
    sectorAt(
      event.nativeEvent.pageX - origin.current.x,
      event.nativeEvent.pageY - origin.current.y,
      size / 2,
      centerSize / 2,
      options.length,
    );
  const leaveRandom = () => {
    setRoll(undefined);
    setRandomMode(false);
  };
  const choose = (index: number | undefined) => {
    if (rewindMode) return;
    if (index === undefined) return randomMode ? leaveRandom() : onClose();
    if (randomMode) {
      const option = randomOptions[index]!;
      setRoll({ id: (roll?.id ?? 0) + 1, option, value: rollDie(option.sides) });
      return;
    }
    const { action } = options[index]! as { action: GameMenuAction };
    if (disabled[action]) return;
    if (action === 'random') return setRandomMode(true);
    if (action === 'rewind' && game && onRewind) {
      setRewindBack(0);
      return setRewindMode(true);
    }
    onChoose(action);
  };

  return (
    <Modal transparent supportedOrientations={allOrientations} onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close game options" style={styles.overlay} onPress={onClose}>
        <Animated.View
          style={[
            styles.anchor,
            {
              left: center.x - size / 2,
              top: center.y - size / 2,
              opacity: spread.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [{ scale: spread.interpolate({ inputRange: [0, 1], outputRange: [centerSize / size, 1] }) }],
            },
          ]}>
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
            onPressIn={(event) => !rewindMode && setLit(locate(event))}
            onPressOut={() => setLit(undefined)}
            onPress={(event) => choose(locate(event))}
            style={[
              styles.disc,
              { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <ModeSwap mode={rewindMode && game ? 'rewind' : randomMode ? 'random' : 'main'}>
            {rewindMode && game ? (
              <RewindDial size={size} origin={origin} game={game} back={rewindBack} onChange={setRewindBack} />
            ) : (
              <>
            {options.map((option, index) => (
              <View
                key={`line-${option.action}`}
                style={[
                  StyleSheet.absoluteFill,
                  styles.passThrough,
                  { transform: [{ rotate: `${index * sectorAngle + sectorAngle / 2}deg` }] },
                ]}>
                <View style={[styles.line, { backgroundColor: colors.border }]} />
              </View>
            ))}
            <RadialArt
              size={size}
              innerRadius={centerSize / 2}
              lit={lit}
              labels={options.map((option) => (paused && option.action === 'pause' ? 'Resume' : option.label))}
              faded={options.map((option) => !randomMode && disabled[option.action as GameMenuAction] === true)}
              font={lifeFont}
            />
            {options.map((option, index) => {
              const { action, label, Icon } = paused && option.action === 'pause' ? { ...option, label: 'Resume', Icon: Play } : option;
              const radians = (index * sectorAngle * Math.PI) / 180;
              const off = !randomMode && disabled[action as GameMenuAction] === true;
              const box = size * 0.26;
              const baseIcon = Math.max(20, Math.min(40, size * 0.075));
              // Big icons, about 3x, as far as the slice has room for.
              // The dice drawings have more empty margin than the line icons, so they get a little more size.
              const iconSize = Math.min(baseIcon * 3, size * (randomMode ? 0.165 : 0.105));
              return (
                <Pressable
                  key={action}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ disabled: off }}
                  {...noHover}
                  onPressIn={() => setLit(index)}
                  onPressOut={() => setLit(undefined)}
                  onHoverIn={() => setLit(index)}
                  onHoverOut={() => setLit(undefined)}
                  onPress={() => choose(index)}
                  style={[
                    styles.caption,
                    {
                      width: box,
                      height: box,
                      left: size / 2 + size * 0.32 * Math.sin(radians) - box / 2,
                      top: size / 2 - size * 0.32 * Math.cos(radians) - box / 2,
                    },
                  ]}>
                  <Icon size={iconSize} strokeWidth={1.5} color={off ? colors.textMuted : colors.text} />
                </Pressable>
              );
            })}
              </>
            )}
            </ModeSwap>
            <Pressable
              {...noHover}
              accessibilityRole="button"
              accessibilityLabel={
                rewindMode ? (rewindBack > 0 ? 'Rewind to this turn' : 'Back to game options') : randomMode ? 'Back to game options' : 'Close game options'
              }
              onPress={() => {
                if (!rewindMode) return randomMode ? leaveRandom() : onClose();
                if (rewindBack > 0 && game && onRewind) return onRewind(game.turn - rewindBack);
                setRewindMode(false);
              }}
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
              {rewindMode && rewindBack > 0 ? (
                <Check size={centerSize * 0.46} strokeWidth={2.75} color={colors.text} />
              ) : (
                <X size={centerSize * 0.42} strokeWidth={2.25} color={colors.text} />
              )}
            </Pressable>
            {roll && <RollResult key={roll.id} roll={roll} size={size * 0.42} onDismiss={() => setRoll(undefined)} />}
          </Pressable>
          {rewindMode && game && (
            <View
              pointerEvents="none"
              style={[
                styles.previewSlot,
                center.y + size / 2 + 90 < window.height ? { top: size + 8 } : { bottom: size + 8 },
              ]}>
              <RewindPreview game={game} back={rewindBack} />
            </View>
          )}
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

/**
 * Swaps the wedges, dice and rewind clock with a quick swirl: the old face turns and
 * shrinks into the center while the new one unwinds out of it. Going back to the main
 * menu swirls the other way. Skipped when Reduce Motion is on.
 */
function ModeSwap({ mode, children }: { mode: string; children: ReactNode }) {
  const [progress] = useState(() => new Animated.Value(1));
  const [leaving, setLeaving] = useState<ReactNode>(null);
  const [back, setBack] = useState(false);
  const reduceMotion = useRef(false);
  const shown = useRef({ mode, node: children });
  const committed = useRef(children);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => (reduceMotion.current = on));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => (reduceMotion.current = on));
    return () => sub.remove();
  }, []);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = { mode, node: committed.current };
    if (before.mode === mode || reduceMotion.current) return;
    setBack(mode === 'main');
    setLeaving(before.node);
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(
      ({ finished }) => finished && setLeaving(null),
    );
  }, [mode, progress]);
  // Runs after the effect above, so that one sees the previous commit's content.
  useLayoutEffect(() => {
    committed.current = children;
  });
  const sign = back ? -1 : 1;
  return (
    <>
      {leaving !== null && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: progress.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }),
              transform: [
                { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${sign * 70}deg`] }) },
                { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }) },
              ],
            },
          ]}>
          {leaving}
        </Animated.View>
      )}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: progress.interpolate({ inputRange: [0, 0.5], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [
              { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: [`${-sign * 70}deg`, '0deg'] }) },
              { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
            ],
          },
        ]}>
        {children}
      </Animated.View>
    </>
  );
}

/**
 * A roll in the middle of the menu: the die or coin spins (the coin flips),
 * then the number, or Heads/Tails, shows over it. Tapping it clears it.
 */
function RollResult({ roll, size, onDismiss }: { roll: Roll; size: number; onDismiss: () => void }) {
  const colors = usePalette();
  const lifeFont = useLifeFont();
  const [turn] = useState(() => new Animated.Value(0));
  const [done, setDone] = useState(false);
  const isCoin = roll.option.action === 'coin';
  const heads = roll.value === 1;
  // The coin flips back and forth whatever it lands on: heads up at the start, an
  // even number of half turns ends on heads and an odd number on tails.
  const halfTurns = heads ? 4 : 5;
  useEffect(() => {
    Animated.timing(turn, { toValue: 1, duration: isCoin ? halfTurns * 330 : 900, useNativeDriver: false }).start(
      ({ finished }) => finished && setDone(true),
    );
  }, [turn, isCoin, halfTurns]);
  const text = isCoin ? (heads ? 'Heads' : 'Tails') : String(roll.value);
  const iconSize = size * 0.8;
  // Bebas Neue runs small for its size, so it gets a little more.
  const numberSize = iconSize * (text.length > 2 ? 0.26 : 0.34) * (lifeFont ? 1.25 : 1);
  const Icon = roll.option.Icon;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={done ? `${roll.option.label}: ${text}. Roll again` : `Rolling ${roll.option.label}`}
      testID="random-result"
      onPress={onDismiss}
      style={[
        styles.result,
        { width: size, height: size, borderRadius: size / 2, left: '50%', top: '50%', marginLeft: -size / 2, marginTop: -size / 2, backgroundColor: colors.background, borderColor: colors.border },
      ]}>
      {isCoin ? (
        <>
          <Animated.View
            style={[
              styles.resultIcon,
              styles.coinFace,
              { transform: [{ perspective: 600 }, { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${halfTurns * 180}deg`] }) }] },
            ]}>
            <CoinHeadsIcon size={iconSize} color={colors.text} />
          </Animated.View>
          <Animated.View
            style={[
              styles.resultIcon,
              styles.coinFace,
              { transform: [{ perspective: 600 }, { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: ['180deg', `${halfTurns * 180 + 180}deg`] }) }] },
            ]}>
            <CoinTailsIcon size={iconSize} color={colors.text} />
          </Animated.View>
        </>
      ) : (
        <Animated.View
          style={[
            styles.resultIcon,
            { transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '720deg'] }) }] },
          ]}>
          <Icon size={iconSize} color={colors.text} />
        </Animated.View>
      )}
      {done && !isCoin && (
        <>
          <Glow color={colors.background} size={numberSize * 1.5} y={size / 2} />
          <Text
            accessibilityLiveRegion="polite"
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.resultText, lifeFont, { color: colors.text, fontSize: numberSize }]}>
            {text}
          </Text>
        </>
      )}
      {done && isCoin && (
        <>
          <Glow color={colors.background} size={size * 0.12 * 2.4} y={size * 0.89} />
          <Text accessibilityLiveRegion="polite" style={[styles.coinText, lifeFont, { color: colors.text, fontSize: size * 0.12 }]}>
            {text}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * What the slices show besides their icons: the slice under a finger or the pointer, brightened,
 * and each label in capitals, curved along the disc's rim (right way up on the lower half too).
 */
function RadialArt({
  size,
  innerRadius,
  lit,
  labels,
  faded,
  font,
}: {
  size: number;
  innerRadius: number;
  lit?: number;
  labels: readonly string[];
  faded: readonly boolean[];
  font?: TextStyle;
}) {
  const colors = usePalette();
  const count = labels.length;
  const step = 360 / count;
  const center = size / 2;
  const point = (degrees: number, radius: number) => {
    const radians = (degrees * Math.PI) / 180;
    return `${center + radius * Math.sin(radians)} ${center - radius * Math.cos(radians)}`;
  };
  const fontSize = Math.max(14, Math.min(24, size * 0.043));
  const capHeight = fontSize * 0.7;
  const edge = size / 2 - size * 0.035;
  const span = step * 0.45;
  return (
    <Svg pointerEvents="none" width={size} height={size} style={StyleSheet.absoluteFill}>
      {lit !== undefined && !faded[lit] && (
        <Path
          fill={colors.text}
          fillOpacity={0.1}
          d={`M ${point(lit * step - step / 2, innerRadius)} L ${point(lit * step - step / 2, center)} A ${center} ${center} 0 0 1 ${point(lit * step + step / 2, center)} L ${point(lit * step + step / 2, innerRadius)} A ${innerRadius} ${innerRadius} 0 0 0 ${point(lit * step - step / 2, innerRadius)} Z`}
        />
      )}
      <Defs>
        {labels.map((label, index) => {
          const degrees = index * step;
          const upright = degrees > 90 && degrees < 270;
          // Letters stand outward from a clockwise path and inward from a counter-clockwise one.
          const path = upright
            ? `M ${point(degrees + span, edge)} A ${edge} ${edge} 0 0 0 ${point(degrees - span, edge)}`
            : `M ${point(degrees - span, edge - capHeight)} A ${edge - capHeight} ${edge - capHeight} 0 0 1 ${point(degrees + span, edge - capHeight)}`;
          return <Path key={label} id={`rim-${index}`} d={path} />;
        })}
      </Defs>
      {labels.map((label, index) => (
        <SvgText
          key={label}
          fill={faded[index] ? colors.textMuted : colors.text}
          fontSize={fontSize}
          fontFamily={font?.fontFamily}
          fontWeight={font ? 'normal' : 'bold'}
          letterSpacing={fontSize * 0.08}
          textAnchor="middle">
          <TextPath href={`#rim-${index}`} startOffset="50%">
            {label.toUpperCase()}
          </TextPath>
        </SvgText>
      ))}
    </Svg>
  );
}

/** A round halo that fades smoothly to nothing, to keep text legible over an icon. Centered across, `y` down. */
function Glow({ color, size, y }: { color: string; size: number; y: number }) {
  return (
    <Svg
      pointerEvents="none"
      width={size}
      height={size}
      style={{ position: 'absolute', left: '50%', marginLeft: -size / 2, top: y - size / 2 }}>
      <Defs>
        <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={0.95} />
          <Stop offset="0.45" stopColor={color} stopOpacity={0.8} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#glow)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  result: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  resultIcon: { alignItems: 'center', justifyContent: 'center' },
  coinFace: { position: 'absolute', backfaceVisibility: 'hidden' },
  resultText: { position: 'absolute', fontWeight: '700', textAlign: 'center' },
  coinText: { position: 'absolute', bottom: '6%', fontWeight: '700', textAlign: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', cursor: 'auto' },
  anchor: { position: 'absolute' },
  previewSlot: { position: 'absolute', left: -40, right: -40 },
  disc: { position: 'relative', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, userSelect: 'none' },
  passThrough: { pointerEvents: 'none' },
  line: { position: 'absolute', left: '50%', top: 0, width: 1, height: '50%' },
  caption: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
});
