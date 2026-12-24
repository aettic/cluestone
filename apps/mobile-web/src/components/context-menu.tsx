import type { LucideIcon } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Dialog, DialogButton } from '@/components/dialog';
import { TopLayer } from '@/components/top-layer';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export interface MenuItem {
  label: string;
  /** Shown before the label on the web's menu. */
  Icon?: LucideIcon;
  /** A color dot, for a status. */
  color?: string;
  destructive?: boolean;
  /** Marks the item as one that is on already, like a status the card has. */
  checked?: boolean;
  /** A line above this item. */
  separated?: boolean;
  onPress: () => void;
}

/** Where a menu was asked for, in page pixels (the web places the menu there). */
export interface MenuPoint {
  x: number;
  y: number;
}

/** The menu being shown: what it's for and what it offers. */
export interface MenuState {
  title: string;
  point: MenuPoint;
  items: MenuItem[];
}

/**
 * The props that open a menu from a press on the thing it belongs to: a right
 * click (web, iPad with a trackpad) or a press and hold (touch). `open` is
 * told where the press was.
 */
export function menuTrigger(open: (point: MenuPoint) => void) {
  return {
    onContextMenu: (event: { preventDefault?: () => void; nativeEvent?: { pageX?: number; pageY?: number; clientX?: number; clientY?: number } }) => {
      event.preventDefault?.();
      const native = event.nativeEvent;
      open({ x: native?.clientX ?? native?.pageX ?? 0, y: native?.clientY ?? native?.pageY ?? 0 });
    },
  };
}

/** The menu from a press and hold, on a touch screen. The web's long press stays with whatever it did before. */
export const holdOpensMenu = Platform.OS !== 'web';

/**
 * A context menu: at the pointer on the web and desktop, and a sheet of
 * buttons everywhere else, with each choice closing it first.
 */
export function ContextMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const choose = (item: MenuItem) => {
    onClose();
    item.onPress();
  };
  if (Platform.OS !== 'web') {
    return (
      <Dialog title={menu.title} onClose={onClose}>
        <View style={styles.sheet}>
          {menu.items.map((item) => (
            <DialogButton
              key={item.label}
              label={item.label}
              icon={item.Icon}
              kind={item.destructive ? 'warning' : 'normal'}
              selected={item.checked}
              onPress={() => choose(item)}
            />
          ))}
        </View>
      </Dialog>
    );
  }
  return (
    <TopLayer>
      <WebMenu menu={menu} onChoose={choose} onClose={onClose} />
    </TopLayer>
  );
}

const menuWidth = 230;
const rowHeight = 36;

function WebMenu({ menu, onChoose, onClose }: { menu: MenuState; onChoose: (item: MenuItem) => void; onClose: () => void }) {
  const colors = usePalette();
  const { width, height } = useWindowDimensions();
  const [hovered, setHovered] = useState<string>();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  const tall = Math.min(menu.items.length * rowHeight + 12, height - 16);
  // Kept on the page: flips to the left of or above the pointer when it would run off.
  const left = Math.max(8, Math.min(menu.point.x, width - menuWidth - 8));
  const top = Math.max(8, Math.min(menu.point.y, height - tall - 8));
  return (
    <View style={styles.layer}>
      <Pressable
        accessibilityLabel="Close menu"
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        {...({ onContextMenu: (event: { preventDefault: () => void }) => (event.preventDefault(), onClose()) } as object)}
      />
      <View
        role="menu"
        aria-label={menu.title}
        style={[styles.menu, { left, top, maxHeight: height - 16, backgroundColor: colors.surface, borderColor: colors.border }]}>
        <ScrollView style={styles.scroll}>
        {menu.items.map((item) => {
          const ink = item.destructive ? '#e5534b' : colors.text;
          return (
            <View key={item.label}>
              {item.separated && <View style={[styles.rule, { backgroundColor: colors.border }]} />}
              <Pressable
                role="menuitem"
                accessibilityLabel={item.label}
                onPress={() => onChoose(item)}
                onHoverIn={() => setHovered(item.label)}
                onHoverOut={() => setHovered(undefined)}
                style={[styles.item, hovered === item.label && { backgroundColor: colors.surfaceRaised }]}>
                {item.color ? (
                  <View style={[styles.dot, { backgroundColor: item.color }]} />
                ) : item.Icon ? (
                  <item.Icon size={16} color={ink} />
                ) : (
                  <View style={styles.dot} />
                )}
                <Text numberOfLines={1} style={[styles.itemText, { color: ink }]}>
                  {item.label}
                </Text>
                {item.checked && <Text style={{ color: colors.tint }}>✓</Text>}
              </Pressable>
            </View>
          );
        })}
        </ScrollView>
      </View>
    </View>
  );
}

/** Wraps `children` so a screen can offer a menu without its own state. */
export function useMenu(): { menu: MenuState | undefined; open: (menu: MenuState) => void; close: () => void; element: ReactNode } {
  const [menu, setMenu] = useState<MenuState>();
  const close = () => setMenu(undefined);
  return { menu, open: setMenu, close, element: menu ? <ContextMenu menu={menu} onClose={close} /> : null };
}

const styles = StyleSheet.create({
  sheet: { gap: spacing.sm },
  layer: { position: 'fixed' as 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000 },
  menu: {
    position: 'absolute',
    width: menuWidth,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
  },
  // A long menu scrolls instead of running off the page.
  scroll: { flexGrow: 0, flexShrink: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: rowHeight, paddingHorizontal: spacing.md },
  itemText: { flex: 1, fontSize: 15 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
