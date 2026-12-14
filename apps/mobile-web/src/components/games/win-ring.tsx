import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { lossColor, winColor } from '@/data/games';
import { usePalette } from '@/theme/use-palette';

/** The gap between the win and loss arcs, in degrees. */
const gapDegrees = 3;

/**
 * A ring split into wins (green, clockwise from the top) and losses (red),
 * with the win rate in the middle. Draws don't count, as in docs/stats.md.
 */
export function WinRing({ wins, losses, size = 140 }: { wins: number; losses: number; size?: number }) {
  const colors = usePalette();
  const decided = wins + losses;
  const stroke = size * 0.15;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const gap = wins > 0 && losses > 0 ? (circumference * gapDegrees) / 360 : 0;
  const winLength = decided ? (circumference * wins) / decided : 0;
  const lossLength = decided ? circumference - winLength : 0;
  const arc = (length: number, offset: number, color: string) => (
    <Circle
      cx={size / 2}
      cy={size / 2}
      r={r}
      fill="none"
      stroke={color}
      strokeWidth={stroke}
      strokeDasharray={`${Math.max(length - gap, 0)} ${circumference}`}
      strokeDashoffset={-(offset + gap / 2)}
      transform={`rotate(-90 ${size / 2} ${size / 2})`}
    />
  );
  const rate = decided ? Math.round((wins / decided) * 100) : undefined;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={rate === undefined ? 'No wins or losses yet' : `${rate}% win rate: ${wins} wins, ${losses} losses`}
      style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        {decided === 0 && <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colors.border} strokeWidth={stroke} />}
        {wins > 0 && arc(winLength, 0, winColor)}
        {losses > 0 && arc(lossLength, winLength, lossColor)}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Text style={[styles.rate, { color: colors.text, fontSize: size * 0.2 }]}>{rate === undefined ? '–' : `${rate}%`}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  rate: { fontWeight: '500' },
});
