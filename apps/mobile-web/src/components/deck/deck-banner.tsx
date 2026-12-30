import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { ArtImage } from '@/components/art-image';
import { withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * The deck's artwork behind the page header. It is strongest at the top right and fades into
 * the page color toward the left (so the name stays readable) and toward the bottom (so it is
 * gone where the commander and cards begin). It sits at the top of the scrolling content, so
 * it scrolls away with the header.
 */
export function DeckBanner({ art, height }: { art: string; height: number }) {
  const colors = usePalette();
  const clear = withAlpha(colors.background, 0);
  const smooth = (direction: string): ViewStyle => {
    const value = `linear-gradient(${direction}, ${colors.background} 0%, ${withAlpha(colors.background, 0.75)} 30%, ${withAlpha(colors.background, 0.25)} 62%, ${clear} 100%)`;
    // react-native-web wants the CSS name; native takes the experimental one.
    return (Platform.OS === 'web' ? { backgroundImage: value } : { experimental_backgroundImage: value }) as ViewStyle;
  };
  return (
    <View pointerEvents="none" style={[styles.banner, { height }]}>
      <ArtImage source={{ uri: art }} style={styles.art} contentFit="cover" contentPosition="top right" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
      {/* Left to right: the page color covers the name's side and lets go by the middle. */}
      <View style={[StyleSheet.absoluteFill, smooth('to right')]} />
      {/* Top to bottom: only the lower part fades, so the top edge keeps its full art. */}
      <View style={[styles.bottom, smooth('to top')]} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', },
  art: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '75%' },
});
