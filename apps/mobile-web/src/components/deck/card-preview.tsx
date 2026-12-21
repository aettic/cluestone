import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';

import { TopLayer } from '@/components/top-layer';

/** Where a hovered card sits on screen, in window pixels. */
interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Hovered {
  /** The large image to show. */
  image: string | undefined;
  rect: Rect;
  /** A card image is previewed over itself; a list row gets a preview above or below it. */
  kind: 'image' | 'row';
}

const ratio = 680 / 488;
const margin = 8;

/** Whether Option (Mac) or Alt (Windows) is held. Web only; always false on iPhone and iPad. */
function useAltKey(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const update = (event: KeyboardEvent | MouseEvent) => setHeld(event.altKey);
    const release = () => setHeld(false);
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('mousemove', update);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('mousemove', update);
      window.removeEventListener('blur', release);
    };
  }, []);
  return held;
}

/** Reads a hovered element's place on screen from a React Native Web hover event. */
export function hoveredRect(event: unknown): Rect | undefined {
  const target = (event as { currentTarget?: { getBoundingClientRect?: () => Rect } }).currentTarget;
  const rect = target?.getBoundingClientRect?.();
  return rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : undefined;
}

/**
 * Holding Option or Alt while hovering a card shows it larger: centered over
 * the card in the grid and stacks, or centered on the screen just above or
 * below the row in the list, wherever there's more room.
 */
export function useCardPreview() {
  const alt = useAltKey();
  const [hovered, setHovered] = useState<Hovered>();
  const preview = alt && hovered ? <CardPreview hovered={hovered} /> : null;
  return { setHovered, preview };
}

export function CardPreview({ hovered }: { hovered: Hovered }) {
  const window = useWindowDimensions();
  const { image } = hovered;
  if (!image) return null;
  const { rect } = hovered;
  const maxHeight = window.height - margin * 2;
  let width = hovered.kind === 'image' ? Math.max(rect.width * 1.3, 340) : 340;
  width = Math.min(width, window.width - margin * 2, maxHeight / ratio);
  const height = width * ratio;
  const clamp = (value: number, max: number) => Math.min(Math.max(value, margin), max);
  let left: number;
  let top: number;
  if (hovered.kind === 'image') {
    left = rect.left + rect.width / 2 - width / 2;
    top = rect.top + rect.height / 2 - height / 2;
  } else {
    left = window.width / 2 - width / 2;
    const above = rect.top - margin;
    const below = window.height - (rect.top + rect.height) - margin;
    top = above >= below ? rect.top - margin - height : rect.top + rect.height + margin;
  }
  left = clamp(left, window.width - margin - width);
  top = clamp(top, window.height - margin - height);
  const view = (
    <View pointerEvents="none" style={[styles.preview, { left, top, width, height, borderRadius: width * 0.055, overflow: 'hidden' }] as never}>
      <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
    </View>
  );
  // Drawn at the top of the page, so a preview from inside a dialog isn't
  // trapped in the dialog's scroll area (which would clip and misplace it).
  return <TopLayer>{view}</TopLayer>;
}

const styles = StyleSheet.create({
  preview: {
    // "fixed" works on the web, the only place the preview shows.
    position: 'fixed' as 'absolute',
    // Above dialogs, which sit at 9999.
    zIndex: 10000,
    overflow: 'hidden',
    boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
  },
});
