import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { HomeLogo } from '@/components/home/logo-glow';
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
    <View style={styles.logo}>
      <HomeLogo size={120} color="#fff" />
    </View>
  );
}

/** A seat's life total counting up, with the + side lit as if tapped, and the change shown beside it. */
export function LifeDemo() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((current) => (current + 1) % 5), 700);
    return () => clearInterval(timer);
  }, []);
  const gained = Math.min(step, 2);
  return (
    <View style={[styles.box, { backgroundColor: face }]}>
      <View style={[styles.half, styles.left]}>
        <Text style={styles.sign}>−</Text>
      </View>
      <View style={[styles.half, styles.right, step > 0 && step < 3 && styles.lit]}>
        <Text style={styles.sign}>+</Text>
      </View>
      <Text style={styles.life}>{40 + gained}</Text>
      {gained > 0 && <Text style={styles.change}>+{gained}</Text>}
    </View>
  );
}

/** A seat sliding aside to show what is under it: commander damage for a sideways swipe, the player drawer for a vertical one. */
export function SwipeDemo({ axis, label }: { axis: 'x' | 'y'; label: string }) {
  const progress = useLoop(2600);
  const distance = axis === 'x' ? -90 : -64;
  // Rest, slide out, hold, slide back.
  const offset = progress.interpolate({ inputRange: [0, 0.15, 0.4, 0.7, 0.9, 1], outputRange: [0, 0, distance, distance, 0, 0] });
  const transform = axis === 'x' ? [{ translateX: offset }] : [{ translateY: offset }];
  return (
    <View style={[styles.box, styles.clip, { backgroundColor: '#202022' }]}>
      <View style={[styles.under, axis === 'x' ? styles.underSide : styles.underBottom]}>
        <Text style={styles.underText}>{label}</Text>
      </View>
      <Animated.View style={[styles.slider, { backgroundColor: face, transform }]}>
        <Text style={styles.life}>40</Text>
      </Animated.View>
      <Animated.View
        style={[styles.finger, axis === 'x' ? { top: 60, left: 150 } : { top: 80, left: 100 }, { transform }]}
      />
    </View>
  );
}

/** The center button, pulsing for a tap or filling up slowly for a hold, with the menu's choices appearing around it. */
export function CenterDemo({ hold }: { hold?: boolean }) {
  const progress = useLoop(hold ? 3000 : 1800);
  const ring = progress.interpolate({ inputRange: [0, hold ? 0.55 : 0.5, 1], outputRange: [1, hold ? 1.9 : 1.5, hold ? 1.9 : 1.5] });
  const ringFade = progress.interpolate({ inputRange: [0, hold ? 0.55 : 0.5, hold ? 0.9 : 0.7, 1], outputRange: [0.7, 0.25, 0, 0] });
  const menu = progress.interpolate({ inputRange: [0, 0.5, 0.6, 0.9, 1], outputRange: [0, 0, 1, 1, 0] });
  return (
    <View style={styles.center}>
      {hold &&
        Array.from({ length: 7 }, (_, index) => {
          const angle = (index / 7) * Math.PI * 2 - Math.PI / 2;
          return (
            <Animated.View
              key={index}
              style={[styles.dot, { opacity: menu, transform: [{ translateX: Math.cos(angle) * 66 }, { translateY: Math.sin(angle) * 66 }] }]}
            />
          );
        })}
      <Animated.View style={[styles.ring, { opacity: ringFade, transform: [{ scale: ring }] }]} />
      <View style={styles.button} />
    </View>
  );
}

/** A plain icon badge, for the tips that have no gesture to show. */
export function IconDemo({ Icon }: { Icon: LucideIcon }) {
  return (
    <View style={styles.badge}>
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
  life: { color: '#fff', fontSize: 64, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { position: 'absolute', right: 46, top: 18, color: '#fff', fontSize: 20, fontWeight: '700' },
  slider: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  under: { position: 'absolute', backgroundColor: '#2f2f31', alignItems: 'center', justifyContent: 'center' },
  underSide: { top: 0, bottom: 0, right: 0, width: 96 },
  underBottom: { left: 0, right: 0, bottom: 0, height: 68 },
  underText: { color: '#f5f5f5', fontSize: 13, fontWeight: '600', textAlign: 'center', paddingHorizontal: 6 },
  finger: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.55)', marginLeft: -13, marginTop: -13 },
  center: { width: 180, height: 180, alignItems: 'center', justifyContent: 'center' },
  button: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#f5f5f5' },
  ring: { position: 'absolute', width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: '#01b6bc' },
  dot: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: '#01b6bc' },
  badge: { width: 110, height: 110, borderRadius: 55, backgroundColor: '#01b6bc', alignItems: 'center', justifyContent: 'center' },
});
