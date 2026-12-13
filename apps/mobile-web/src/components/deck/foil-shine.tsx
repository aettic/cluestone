import type { Finish } from '@cluestone/domain';
import { Platform, StyleSheet, View } from 'react-native';

// The shimmer is a gradient wider than the card that slides across it (web).
// Foil is a rainbow sheen; etched is a softer silver one. Cards with a normal
// finish, and platforms without CSS animations, get nothing.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `
    @keyframes cluestone-foil { from { background-position: 100% 0; } to { background-position: 0% 0; } }
    @media (prefers-reduced-motion: reduce) { .cluestone-foil { animation: none !important; background-position: 50% 0 !important; } }
  `;
  document.head.appendChild(style);
}

const gradients: Record<Exclude<Finish, 'nonfoil'>, string> = {
  foil: `linear-gradient(145deg, transparent 30%, rgba(255, 70, 160, 0.14) 38%, rgba(255, 210, 60, 0.14) 43%, rgba(70, 255, 170, 0.14) 48%, rgba(70, 190, 255, 0.14) 53%, rgba(170, 90, 255, 0.14) 58%, transparent 66%)`,
  etched: `linear-gradient(145deg, transparent 35%, rgba(255, 255, 255, 0.16) 46%, rgba(255, 240, 200, 0.2) 50%, rgba(255, 255, 255, 0.16) 54%, transparent 65%)`,
};

/** A shimmer over a card image that has a foil or etched finish. Put it inside the image's box. */
export function FoilShine({ finish, radius }: { finish: Finish; radius: number }) {
  if (finish === 'nonfoil' || Platform.OS !== 'web') return null;
  return (
    <View pointerEvents="none" style={[styles.shine, { borderRadius: radius }]}>
      {/* A plain element, because react-native-web's View has no className and no CSS animation. */}
      <div
        className="cluestone-foil"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: gradients[finish],
          backgroundSize: '300% 100%',
          animation: 'cluestone-foil 12s ease-in-out infinite alternate',
          mixBlendMode: 'screen',
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  shine: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
});
