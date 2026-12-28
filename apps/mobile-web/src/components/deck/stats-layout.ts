/** The space between tags, across and down. */
export const tagGap = 6;
/** The space between games in the Recent games list. */
export const recentGap = 8;
/** One game's height in that list: a deck name on two lines and the date under it. */
export const gameHeight = 62;
/** Bars take this share of the charts' height in width, and leave this share of a bar between them. */
const barShare = 0.2;
const barSpacing = 0.35;

export interface StatsLayout {
  /** All four panels in one row; otherwise two rows of two. */
  oneRow: boolean;
  /** Smaller titles, tags and legend. */
  small: boolean;
  titleSize: number;
  padding: number;
  gap: number;
  /** How many recent games to list. */
  games: number;
  /** The ring, the bars and the games list are all this tall. */
  height: number;
  /** The ring's panel, as wide as the ring or its legend. */
  ringWidth: number;
  gamesWidth: number;
  tagsWidth: number;
  /** The bars' panel, and each bar and the space between them. */
  barsWidth: number;
  barWidth: number;
  barGap: number;
  /** How many rows of tags end level with the bars' pips. */
  tagRows: number;
}

/** From the roomiest down. `minGames` and `minTags` are the narrowest those two panels may get. */
const sizes = [
  { games: 4, small: false, titleSize: 20, padding: 28, gap: 32, minGames: 210, minTags: 150 },
  { games: 3, small: false, titleSize: 18, padding: 28, gap: 24, minGames: 180, minTags: 150 },
  { games: 3, small: true, titleSize: 16, padding: 12, gap: 14, minGames: 140, minTags: 115 },
  { games: 2, small: true, titleSize: 16, padding: 12, gap: 12, minGames: 130, minTags: 112 },
] as const;

/**
 * Sizes the Decks page's Statistics to the width it has, whatever the device: a window, a split view
 * or an iPad with its sidebar open. The roomiest size whose four panels fit side by side wins; each
 * step down lists a game fewer and shrinks the ring and bars to match. Narrower than all of them
 * (a phone held upright), the smallest goes on two rows. `short` is for screens with little height,
 * which always list two games.
 */
export function statsLayout(available: number, short: boolean): StatsLayout {
  // Whole points, so rounding can't push the last panel onto a second row.
  const width = Math.floor(available);
  const all = sizes.map((size) => {
    const height = size.games * gameHeight + (size.games - 1) * recentGap;
    const inner = width - 2 * size.padding;
    const barWidth = Math.min(52, Math.round(height * barShare));
    const barGap = Math.round(barWidth * barSpacing);
    // The legend under a small ring is wider than the ring.
    const ringWidth = Math.max(height, 160);
    const rest = inner - ringWidth - (5 * barWidth + 4 * barGap) - 3 * size.gap;
    return { ...size, height, inner, barWidth, barGap, ringWidth, rest };
  });
  const smallest = all[all.length - 1]!;
  const fit = all.find((size) => (!short || size.games === smallest.games) && size.rest >= size.minGames + size.minTags);
  const { small, titleSize, padding, gap, games, height, inner, ringWidth, rest, minGames, minTags } = fit ?? smallest;
  const tagRows = Math.max(1, Math.floor((height + pipGap + pipSize(small) + tagGap) / (tagHeight(small) + tagGap)));
  const shared = { small, titleSize, padding, gap, games, height, tagRows };
  if (fit) {
    const tagsWidth = Math.max(minTags, Math.min(rest - minGames, Math.round(rest * 0.45)));
    return { ...shared, oneRow: true, ringWidth, gamesWidth: rest - tagsWidth, tagsWidth, barsWidth: 5 * fit.barWidth + 4 * fit.barGap, barWidth: fit.barWidth, barGap: fit.barGap };
  }
  // Two rows: the ring and games, then the tags and bars. The bars take at most half the width.
  const barWidth = Math.max(10, Math.min(smallest.barWidth, Math.floor((inner - gap) / 2 / (5 + 4 * barSpacing))));
  const barGap = Math.floor(barWidth * barSpacing);
  const barsWidth = 5 * barWidth + 4 * barGap;
  const ring = Math.min(ringWidth, Math.floor((inner - gap) / 2));
  return {
    ...shared,
    oneRow: false,
    // Small enough for "Colors across decks" to stay on one line on a phone.
    titleSize: inner < 330 ? 14 : 15,
    height: Math.min(height, ring),
    ringWidth: ring,
    gamesWidth: inner - gap - ring,
    tagsWidth: inner - gap - barsWidth,
    barsWidth,
    barWidth,
    barGap,
  };
}

/** The space between a bar and its pip, and the pip's size. */
export const pipGap = 12;
export const pipSize = (small: boolean) => (small ? 18 : 22);
/** A tag's height: its count's circle and the padding around it. */
export const tagHeight = (small: boolean) => (small ? 28 : 36);

/**
 * The most used tags that fit in `rows` rows of `width`, always with the chosen ones.
 * `widthOf` gives a tag's width.
 */
export function fittingTags<T extends { label: string }>(
  tags: readonly T[],
  chosen: readonly string[],
  width: number,
  rows: number,
  widthOf: (tag: T) => number,
): T[] {
  const rowsFor = (shown: readonly T[]) => {
    let count = 1;
    let x = 0;
    for (const tag of shown) {
      const needed = widthOf(tag);
      if (x > 0 && x + needed > width) {
        count++;
        x = 0;
      }
      x += needed + tagGap;
    }
    return count;
  };
  for (let top = tags.length; top > 0; top--) {
    const shown = tags.filter((tag, index) => index < top || chosen.includes(tag.label));
    if (rowsFor(shown) <= rows) return shown;
  }
  return tags.filter((tag, index) => index === 0 || chosen.includes(tag.label));
}
