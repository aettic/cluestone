import { readSetting, writeSetting } from '@cluestone/db';
import { useDatabase } from '@/data/database';
import { useEffect, useRef, useState } from 'react';
import { type GestureResponderEvent, Platform, StyleSheet, View } from 'react-native';

import { usePalette } from '@/theme/use-palette';

const widthKey = 'deckSidebarWidth';
export const defaultSidebarWidth = 340;
/** Only the web app (desktop) lets the sidebar be resized; phones and tablets always use the default width. */
export const canResizeSidebar = Platform.OS === 'web';
const minWidth = 300;

/** The widest the sidebar may be: room is always left for a column of cards. */
function maxWidthFor(windowWidth: number): number {
  return Math.max(minWidth, Math.min(900, windowWidth - 480));
}

/**
 * The deck sidebar's width, which the person sets by dragging its edge. Kept
 * on this device, and narrowed when the window is too small for it. Returns
 * the width, a setter for while dragging, and one that also saves it.
 */
export function useSidebarWidth(windowWidth: number): [number, (width: number) => void, (width: number) => void] {
  const db = useDatabase();
  const [width, setWidth] = useState(defaultSidebarWidth);
  useEffect(() => {
    // A width saved on desktop (and synced here) must not stick on a device that can't change it.
    if (!canResizeSidebar) return;
    readSetting(db, widthKey, defaultSidebarWidth).then(setWidth, () => {});
  }, [db]);
  const clamp = (value: number) => !canResizeSidebar ? defaultSidebarWidth : Math.round(Math.min(Math.max(value, minWidth), maxWidthFor(windowWidth)));
  const save = (value: number) => {
    if (!canResizeSidebar) return;
    setWidth(clamp(value));
    writeSetting(db, widthKey, clamp(value)).catch(() => {});
  };
  return [clamp(width), (value) => setWidth(clamp(value)), save];
}

/**
 * A handle along the sidebar's left edge: drag it left to widen the sidebar,
 * right to narrow it. A line lights up while it's under the pointer or held.
 */
export function SidebarResizer({
  width,
  onResize,
  onResizeEnd,
}: {
  width: number;
  onResize: (width: number) => void;
  onResizeEnd: (width: number) => void;
}) {
  const colors = usePalette();
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Where the drag started, and the width it has reached.
  const drag = useRef<{ startX: number; startWidth: number; width: number } | null>(null);
  const widthAt = (event: GestureResponderEvent) =>
    drag.current ? drag.current.startWidth - (event.nativeEvent.pageX - drag.current.startX) : width;
  const end = () => {
    if (drag.current) onResizeEnd(drag.current.width);
    drag.current = null;
    setDragging(false);
  };
  return (
    <View
      accessibilityLabel="Resize sidebar"
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        drag.current = { startX: event.nativeEvent.pageX, startWidth: width, width };
        setDragging(true);
      }}
      onResponderMove={(event) => {
        if (!drag.current) return;
        drag.current.width = widthAt(event);
        onResize(drag.current.width);
      }}
      onResponderRelease={end}
      onResponderTerminate={end}
      // Web only: the resize cursor, and no text selection while dragging.
      style={[styles.handle, { cursor: 'col-resize', userSelect: 'none' } as object]}
      {...({ onPointerEnter: () => setHovered(true), onPointerLeave: () => setHovered(false) } as object)}>
      <View style={[styles.line, { backgroundColor: hovered || dragging ? colors.tint : 'transparent' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  handle: { position: 'absolute', top: 0, bottom: 0, left: -5, width: 10, alignItems: 'center', zIndex: 5 },
  line: { width: 2, height: '100%' },
});
