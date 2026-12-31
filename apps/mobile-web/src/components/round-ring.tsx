import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { seatRows } from '@cluestone/domain';

/** One seat's slice of the ring: its color, how bright it is drawn, and the angles it covers (degrees clockwise from the top). */
export interface RingSegment {
  seat: number;
  start: number;
  end: number;
}

/**
 * Where each seat's segment sits on the ring so it faces that seat. Seats are placed by the middle of their cell in
 * the two rows, and each segment runs from halfway to the seat before it to halfway to the seat after it.
 */
export function ringSegments(seatCount: number, boardWidth: number, boardHeight: number): RingSegment[] {
  const [far, near] = seatRows(seatCount);
  const angles: number[] = [];
  const place = (row: number[], dy: number) =>
    row.forEach((seat, index) => {
      const dx = ((index + 0.5) / row.length - 0.5) * boardWidth;
      angles[seat] = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    });
  place(far, -boardHeight / 4);
  place(near, boardHeight / 4);
  return angles.map((angle, seat) => {
    const before = angles[(seat + seatCount - 1) % seatCount]!;
    const after = angles[(seat + 1) % seatCount]!;
    const gapBefore = (angle - before + 360) % 360 || 360;
    const gapAfter = (after - angle + 360) % 360 || 360;
    return { seat, start: angle - gapBefore / 2, end: angle + gapAfter / 2 };
  });
}

function point(center: number, radius: number, degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  return { x: center + radius * Math.sin(radians), y: center - radius * Math.cos(radians) };
}

/** A segmented ring, one arc per seat in its color. Seats that have played this round, and the active one, are solid. */
export function RoundRing({
  size,
  segments,
  colors,
  opacities,
}: {
  size: number;
  segments: RingSegment[];
  colors: string[];
  opacities: number[];
}) {
  const stroke = Math.max(3, size * 0.05);
  const radius = size / 2 - stroke / 2;
  const gap = segments.length > 1 ? 6 : 0; // degrees between neighbors
  return (
    <Svg pointerEvents="none" width={size} height={size} style={StyleSheet.absoluteFill}>
      {segments.map(({ seat, start, end }) => {
        const from = point(size / 2, radius, start + gap / 2);
        const to = point(size / 2, radius, end - gap / 2);
        const sweep = end - start - gap;
        const d =
          segments.length === 1
            ? `M ${size / 2} ${stroke / 2} A ${radius} ${radius} 0 1 1 ${size / 2 - 0.01} ${stroke / 2}`
            : `M ${from.x} ${from.y} A ${radius} ${radius} 0 ${sweep > 180 ? 1 : 0} 1 ${to.x} ${to.y}`;
        return (
          <Path key={seat} d={d} stroke={colors[seat]} strokeOpacity={opacities[seat]} strokeWidth={stroke} strokeLinecap="butt" fill="none" />
        );
      })}
    </Svg>
  );
}
