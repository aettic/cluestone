import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { usePalette } from '@/theme/use-palette';
import { withAlpha } from '@/theme/colors';

/** How far the mouse moves before a press becomes a drag, in pixels. */
const dragThreshold = 6;

interface Band {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Click and drag to select (web, with a mouse): a box follows the pointer and
 * every element inside the area whose id starts with `prefix` is selected.
 * A drag can start between cards, or on a card that can't itself be dragged;
 * holding Shift, Command or Control starts it on any card and adds to the selection instead of replacing it. A short click is
 * left alone, so it still opens or selects the card under it.
 *
 * @returns a ref for the area, and the box to draw inside it while dragging
 */
export function useDragSelect({
  prefix,
  onBegin,
  onChange,
}: {
  prefix: string;
  /** A drag started; additive when it should add to the current selection. */
  onBegin: (additive: boolean) => void;
  /** The ids (after the prefix) of the elements inside the box so far. */
  onChange: (ids: string[]) => void;
}) {
  const area = useRef<ComponentRef<typeof View>>(null);
  const [band, setBand] = useState<Band>();
  const handlers = useRef({ onBegin, onChange });
  useEffect(() => {
    handlers.current = { onBegin, onChange };
  });

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const root = area.current as unknown as HTMLElement | null;
    if (!root) return;
    // Where the press started, relative to the area, so scrolling mid-drag keeps it in place.
    let start: { x: number; y: number; additive: boolean } | undefined;
    let dragging = false;

    const down = (event: PointerEvent) => {
      if (event.button !== 0 || event.pointerType !== 'mouse') return;
      // Text boxes and the maybeboard's move handles (dragged to a category instead) are left alone.
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, [data-move-handle]')) return;
      const additive = event.shiftKey || event.metaKey || event.ctrlKey;
      // A card that can be dragged to another section is grabbed, not boxed round; start the box between cards
      // (or on a card with Shift, Command or Control held).
      if (!additive && target.closest('[draggable="true"]')) return;
      const bounds = root.getBoundingClientRect();
      start = { x: event.clientX - bounds.left, y: event.clientY - bounds.top, additive };
      dragging = false;
    };
    const move = (event: PointerEvent) => {
      if (!start) return;
      const bounds = root.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      if (!dragging) {
        if (Math.hypot(x - start.x, y - start.y) < dragThreshold) return;
        dragging = true;
        handlers.current.onBegin(start.additive);
      }
      event.preventDefault();
      const box = { left: Math.min(x, start.x), top: Math.min(y, start.y), right: Math.max(x, start.x), bottom: Math.max(y, start.y) };
      setBand({ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top });
      const inside: string[] = [];
      for (const element of root.querySelectorAll<HTMLElement>(`[id^="${prefix}"]`)) {
        const rect = element.getBoundingClientRect();
        const left = rect.left - bounds.left;
        const top = rect.top - bounds.top;
        if (left < box.right && left + rect.width > box.left && top < box.bottom && top + rect.height > box.top) {
          inside.push(element.id.slice(prefix.length));
        }
      }
      handlers.current.onChange(inside);
    };
    const up = () => {
      if (dragging) {
        // The release would also click the card under it: swallow that click.
        const swallow = (event: MouseEvent) => {
          event.stopPropagation();
          event.preventDefault();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
        setBand(undefined);
      }
      start = undefined;
      dragging = false;
    };

    root.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      root.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [prefix]);

  return { area, band };
}

/** The translucent box drawn while dragging. */
export function DragBand({ band }: { band: Band | undefined }) {
  const colors = usePalette();
  if (!band) return null;
  return (
    <View pointerEvents="none" style={[styles.band, band, { borderColor: colors.tint, backgroundColor: withAlpha(colors.tint, 0.15) }]} />
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', borderWidth: 1, zIndex: 10 },
});
