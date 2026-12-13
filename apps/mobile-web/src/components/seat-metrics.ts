/**
 * Sizes for what's inside a tracker seat, scaled to the seat so the tracker
 * fits small screens (an iPhone in landscape) as well as an iPad or desktop.
 * The reference seat, where everything is at full size, is 390 × 330.
 */
export interface SeatMetrics {
  /** 1 at the reference seat size; smaller on small seats. */
  scale: number;
  lifeSize: number;
  labelSize: number;
  circleSize: number;
  circleFontSize: number;
  circleGap: number;
  iconSize: number;
  closeSize: number;
}

const referenceWidth = 390;
const referenceHeight = 330;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function seatMetrics(width: number, height: number): SeatMetrics {
  const scale = width > 0 && height > 0 ? clamp(Math.min(width / referenceWidth, height / referenceHeight), 0.45, 1.3) : 1;
  // Circles stay big enough to tap (32 or more).
  const circleSize = Math.round(clamp(50 * scale, 32, 60));
  return {
    scale,
    lifeSize: Math.round(84 * scale),
    labelSize: Math.round(clamp(15 * scale, 12, 18)),
    circleSize,
    circleFontSize: Math.round(circleSize * 0.44),
    circleGap: Math.round(clamp(16 * scale, 8, 20)),
    iconSize: Math.round(clamp(30 * scale, 18, 36)),
    closeSize: Math.round(circleSize * 0.8),
  };
}

/** The center button's size for a board this big. */
export function centerButtonSize(boardWidth: number, boardHeight: number): number {
  if (boardWidth <= 0 || boardHeight <= 0) return 165;
  return Math.round(clamp(Math.min(boardWidth, boardHeight) * 0.24, 72, 180));
}
