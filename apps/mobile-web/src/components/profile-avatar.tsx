import { UserRound } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { ArtImage } from '@/components/art-image';
import { seatColorValue } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A player's picture, always a circle: the card art they chose; or, without art, a person icon on their
 * color (or on a plain circle when they have no color either).
 */
export function ProfileAvatar({ art, color, size = 56 }: { art?: string | null; color?: string | null; size?: number }) {
  const colors = usePalette();
  const tint = color ? seatColorValue(color as Parameters<typeof seatColorValue>[0]) : undefined;
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: art ? colors.surfaceRaised : (tint ?? colors.surfaceRaised) },
      ]}>
      {art ? (
        <ArtImage source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
      ) : (
        <UserRound size={Math.round(size * 0.5)} color={tint ? '#fff' : colors.textMuted} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' } });
