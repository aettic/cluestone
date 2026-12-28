import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { GameMenu } from '@/components/game-menu';
import { HomeLogo } from '@/components/home/logo-glow';
import { useLifeFont } from '@/components/life-font';
import { LifeTapZones } from '@/components/life-tap-zones';
import { type Point, TurnButton } from '@/components/turn-button';
import { seatColorValues } from '@/theme/colors';

const boxWidth = 220;
const boxHeight = 120;
const face = seatColorValues.blue;

/** A looping value from 0 to 1 over `ms`, for the small drawings that show a gesture. */
function useLoop(ms: number): Animated.Value {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [value, ms]);
  return value;
}

/** The welcome screen's picture: Cluestone's logo with its aura. */
export function LogoDemo() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.logo}>
      <HomeLogo size={120} color="#fff" />
    </View>
  );
}

/**
 * A seat to try: the tracker's own tap zones on a small seat, with the life total in the tracker's number font and the
 * running change since the last pause in the corner. Tap and hold work as they do in a game.
 */
export function LifeDemo() {
  const lifeFont = useLifeFont();
  const [life, setLife] = useState(40);
  const [change, setChange] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const apply = (delta: number) => {
    setLife((current) => current + delta);
    setChange((current) => current + delta);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setChange(0), 2000);
  };
  return (
    <View style={styles.tryIt}>
      <View style={[styles.box, { backgroundColor: face }]}>
        <LifeTapZones label="Practice seat" onChange={apply} />
        <Text style={[styles.life, lifeFont]} pointerEvents="none">
          {life}
        </Text>
        {change !== 0 && (
          <Text style={[styles.change, lifeFont]} pointerEvents="none">
            {change > 0 ? `+${change}` : change}
          </Text>
        )}
      </View>
      <Text style={styles.hint}>Try it: tap, or hold</Text>
    </View>
  );
}

/** A seat sliding aside to show what is under it: commander damage for a sideways swipe, the player drawer for a vertical one. */
export function SwipeDemo({ axis, label }: { axis: 'x' | 'y'; label: string }) {
  const lifeFont = useLifeFont();
  const progress = useLoop(2600);
  const distance = axis === 'x' ? -90 : -64;
  // Rest, slide out, hold, slide back.
  const offset = progress.interpolate({ inputRange: [0, 0.15, 0.4, 0.7, 0.9, 1], outputRange: [0, 0, distance, distance, 0, 0] });
  const transform = axis === 'x' ? [{ translateX: offset }] : [{ translateY: offset }];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, styles.clip, { backgroundColor: '#202022' }]}>
      <View style={[styles.under, axis === 'x' ? styles.underSide : styles.underBottom]}>
        <Text style={styles.underText}>{label}</Text>
      </View>
      <Animated.View style={[styles.slider, { backgroundColor: face, transform }]}>
        <Text style={[styles.life, lifeFont]}>40</Text>
      </Animated.View>
      <Animated.View
        style={[styles.finger, axis === 'x' ? { top: 60, left: 150 } : { top: 80, left: 100 }, { transform }]}
      />
    </View>
  );
}

/**
 * The tracker's own center button to try. A tap passes the turn (counted under it); press and hold opens the tracker's
 * own radial game menu, which works as in a game (Random and its dice roll for real; the other choices just close it).
 */
export function TurnDemo() {
  const lifeFont = useLifeFont();
  const [turn, setTurn] = useState(1);
  const [center, setCenter] = useState<Point>();
  return (
    <View style={styles.tryIt}>
      <TurnButton size={84} onAdvance={() => setTurn((current) => current + 1)} onOpenMenu={setCenter} />
      <Text style={[styles.turn, lifeFont]}>Turn {turn}</Text>
      <Text style={styles.hint}>Try it: tap, or press and hold</Text>
      {center && <GameMenu center={center} centerSize={84} disabled={{}} onChoose={() => setCenter(undefined)} onClose={() => setCenter(undefined)} />}
    </View>
  );
}

/** A plain icon badge, for the tips that have no gesture to show. */
export function IconDemo({ Icon }: { Icon: LucideIcon }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.badge}>
      <Icon size={52} color="#fff" strokeWidth={1.75} />
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { width: 180, height: 180, alignItems: 'center', justifyContent: 'center' },
  box: { width: boxWidth, height: boxHeight, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
  half: { position: 'absolute', top: 0, bottom: 0, width: boxWidth / 2, justifyContent: 'center' },
  left: { left: 0, alignItems: 'flex-start', paddingLeft: 18 },
  right: { right: 0, alignItems: 'flex-end', paddingRight: 18, borderTopRightRadius: 22, borderBottomRightRadius: 22 },
  lit: { backgroundColor: 'rgba(255,255,255,0.18)' },
  sign: { color: 'rgba(255,255,255,0.7)', fontSize: 30, fontWeight: '300' },
  life: { color: '#fff', fontSize: 84, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { position: 'absolute', right: 16, top: 8, color: 'rgba(255,255,255,0.85)', fontSize: 30 },
  tryIt: { alignItems: 'center', gap: 10, minHeight: 180, justifyContent: 'center' },
  hint: { color: 'rgba(255,255,255,0.55)', fontSize: 14 },
  turn: { color: '#fff', fontSize: 30 },
  slider: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  under: { position: 'absolute', backgroundColor: '#2f2f31', alignItems: 'center', justifyContent: 'center' },
  underSide: { top: 0, bottom: 0, right: 0, width: 96 },
  underBottom: { left: 0, right: 0, bottom: 0, height: 68 },
  underText: { color: '#f5f5f5', fontSize: 13, fontWeight: '600', textAlign: 'center', paddingHorizontal: 6 },
  finger: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.55)', marginLeft: -13, marginTop: -13 },
  badge: { width: 110, height: 110, borderRadius: 55, backgroundColor: '#01b6bc', alignItems: 'center', justifyContent: 'center' },
});
