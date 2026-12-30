import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtImage } from '@/components/art-image';
import { withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Scryfall's art crops are about 1.37 times wider than tall. */
const artAspect = 1.37;

/**
 * The deck's artwork behind the page header, pinned to the right of the page at its own
 * proportions (so it never stretches on a big screen). It fades into the page color toward
 * the left (so the name stays readable) and toward the bottom (so it is gone where the
 * commander and cards begin). It stays fixed at the top of the page, behind the
 * cards as they scroll.
 */
export function DeckBanner({ art, height, bleedRight }: { art: string; height: number; bleedRight?: boolean }) {
  const colors = usePalette();
  // On iPhone Duo the page keeps clear of the side bar, but the art runs on under it, on either side.
  const { left, right } = useSafeAreaInsets();
  const clear = withAlpha(colors.background, 0);
  const smooth = (direction: string): ViewStyle => {
    const value = `linear-gradient(${direction}, ${colors.background} 0%, ${withAlpha(colors.background, 0.75)} 30%, ${withAlpha(colors.background, 0.25)} 62%, ${clear} 100%)`;
    // react-native-web wants the CSS name; native takes the experimental one.
    return (Platform.OS === 'web' ? { backgroundImage: value } : { experimental_backgroundImage: value }) as ViewStyle;
  };
  return (
    <View pointerEvents="none" style={[styles.banner, { height, left: bleedRight ? -left : 0, right: bleedRight ? -right : 0 }]}>
      <View style={[styles.frame, { width: Math.round(height * artAspect) }]}>
        <ArtImage source={{ uri: art }} style={styles.fill} contentFit="cover" contentPosition="top right" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
        {/* Left to right: the page color covers the name's side and lets go by the middle. */}
        <View style={[styles.fill, smooth('to right')]} />
        {/* Bottom up: only the lower part fades, so the top edge keeps its full art. */}
        <View style={[styles.bottom, smooth('to top')]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', alignItems: 'flex-end' },
  frame: { height: '100%', maxWidth: '100%', overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '75%' },
});

/**
 * A soft halo in the page color for text that can sit over the banner, so it stays readable
 * over bright art (dark halo in dark mode, light in light mode).
 */
export function useBannerTextShadow() {
  const colors = usePalette();
  return { textShadowColor: withAlpha(colors.background, 0.95), textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 7 } as const;
}
