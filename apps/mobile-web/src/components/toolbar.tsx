import { type Href, usePathname, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { ChartLine, CirclePlay, EllipsisVertical, House, Layers, type LucideIcon, Settings } from 'lucide-react-native';
import { BlurView } from 'expo-blur';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Dialog, DialogActions, DialogButton } from '@/components/dialog';
import { type ToolbarAction, useToolbarActionList } from '@/components/toolbar-actions';
import { useSetToolbarInset } from '@/components/toolbar-inset';
import { useTrackerStatus } from '@/components/tracker-status';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { useScheme } from '@/theme/color-scheme';

/**
 * The toolbar's buttons, left to right. Each tab's Lucide icon (web, Android) and SF Symbol (iOS) are a pair that
 * should look alike: change them together. The routes keep their old names (`games`, `tracker`) so links still work.
 */
// `path` is the tab's main page: pressing the tab you're already on goes back to it.
// `sfSymbol` stands in for the icon in the native menu on iPhone Duo (see duo-bar.tsx).
export const tabButtons: { route: string; path: Href; label: string; Icon: LucideIcon; sfSymbol: SFSymbol }[] = [
  { route: '(home)', path: '/', label: 'Home', Icon: House, sfSymbol: 'house' },
  { route: 'decks', path: '/decks', label: 'Decks', Icon: Layers, sfSymbol: 'square.stack.3d.up' },
  { route: 'games', path: '/games', label: 'Insights', Icon: ChartLine, sfSymbol: 'chart.xyaxis.line' },
  { route: 'tracker', path: '/tracker', label: 'Play', Icon: CirclePlay, sfSymbol: 'play.circle' },
  { route: 'settings', path: '/settings', label: 'Settings', Icon: Settings, sfSymbol: 'gearshape' },
];

/** Button size for a window: 44 on big screens, down to 34 on a phone in landscape. */
function buttonSizeFor(width: number, height: number): number {
  return Math.round(Math.min(44, Math.max(34, Math.min(width, height) * 0.075)));
}

/**
 * The app's toolbar along the top: round icon buttons on the left, the active
 * one tinted, and on the right the tracker's round, turn and active player or
 * the open page's own actions (a deck's Add card, filter, views and More).
 *
 * It floats over the page and blurs whatever scrolls under it, like the
 * plugin's. The bar is a dark see-through tint over the blur, so the icons
 * stay readable over busy art. (On Android it is the tint alone: Expo's blur
 * there needs the page wrapped in a blur target, which can come later.)
 */
export function Toolbar({ state, navigateToTab }: BottomTabBarProps) {
  const colors = usePalette();
  const [status] = useTrackerStatus();
  const allActions = useToolbarActionList();
  const [overflowOpen, setOverflowOpen] = useState(false);
  const focused = state.routes[state.index]?.name;
  const router = useRouter();
  const pathname = usePathname();
  const setInset = useSetToolbarInset();
  // The device's safe area: the status bar, clock and battery, and camera cutouts.
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const buttonSize = buttonSizeFor(window.width, window.height);
  const compact = buttonSize < 44;
  const scheme = useScheme() === 'light' ? 'light' : 'dark';
  // The tracker is full screen: the bar goes right to the top instead of below the
  // status bar. Where the system still draws its clock and battery over the top
  // right (Expo Go can't hide them on iPhone Duo; a development build can), the
  // status text keeps clear of that corner. The sizes come from Duo screenshots.
  const fullScreen = focused === 'tracker';
  // The space to the top, left and right of the bar, all the same. On a wide window it leaves room for a
  // page's scroll bar to sit visibly beside the bar; the tracker and small screens keep it tight.
  const edge = window.width < 700 ? spacing.sm : toolbarEdge;
  const systemCorner = fullScreen && insets.top > 0 ? (window.width > window.height ? 64 : 136) : 0;

  // The status bar is hidden app-wide, so the top safe area is only the camera cutout (on iPhone Duo's
  // closed display, its camera in the corner). The bar goes right to the top and the cutout sits inside
  // it. Turned sideways, the cutout is at the left or right end of the bar instead, so the buttons
  // there move in by that much to keep clear of it.
  // A phone-width bar can't hold every button a page has. The buttons that don't fit move into one
  // overflow button (which opens a list), and a page's main button, like New deck, always stays.
  const tabsWidth = tabButtons.length * buttonSize + (tabButtons.length - 1) * spacing.sm;
  const room = window.width - 2 * edge - 2 * spacing.sm - tabsWidth - spacing.md;
  const slots = Math.max(1, Math.floor((room + spacing.sm) / (buttonSize + spacing.sm)));
  const overflowing = allActions.length > slots;
  const shown = overflowing ? allActions.filter((action) => action.primary).slice(0, Math.max(0, slots - 1)) : allActions;
  const hidden = overflowing ? allActions.filter((action) => !shown.includes(action)) : [];
  const overflowAction: ToolbarAction = {
    key: 'overflow',
    label: 'More actions',
    Icon: EllipsisVertical,
    sfSymbol: 'ellipsis',
    selected: hidden.some((action) => action.selected && !action.toggle),
    onPress: () => setOverflowOpen(true),
  };
  const actions = overflowing ? [overflowAction, ...shown] : allActions;
  const barPadding = {
    paddingLeft: spacing.sm + Math.max(0, insets.left - edge),
    paddingRight: spacing.sm + Math.max(0, insets.right - edge),
  };

  return (
    <View
      onLayout={(event) => setInset(event.nativeEvent.layout.height)}
      style={[
        styles.outer,
        {
          paddingTop: edge,
          paddingHorizontal: edge,
        },
      ]}>
      <BlurView
        accessibilityRole="toolbar"
        tint={scheme}
        intensity={60}
        style={[styles.bar, barPadding, { borderColor: withAlpha(colors.border, 0.6) }]}>
        {/* Darkens the blur so the icons and text stay readable over busy art. */}
        <View style={[StyleSheet.absoluteFill, styles.passThrough, { backgroundColor: withAlpha(colors.background, 0.3) }]} />
        <View style={styles.buttons}>
          {tabButtons.map(({ route, path, label, Icon }) => {
            const target = route ? state.routes.find((r) => r.name === route) : undefined;
            const active = route !== undefined && route === focused;
            return (
              <Pressable
                key={label}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                onPress={
                  target
                    ? () => {
                        // Already on this tab but deeper in it (a deck's page, say): back to the tab's main page.
                        if (active && pathname !== path) router.dismissTo(path);
                        else navigateToTab(target.key);
                      }
                    : undefined
                }
                style={({ pressed }) => [
                  styles.button,
                  { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2 },
                  { backgroundColor: withAlpha(colors.surfaceRaised, 0.55) },
                  pressed && styles.pressed,
                ]}>
                <Icon size={Math.round(buttonSize * 0.5)} strokeWidth={2} color={active ? colors.tint : colors.textMuted} />
              </Pressable>
            );
          })}
        </View>
        {actions.length > 0 && (
          <View style={styles.actions}>
            {groupToggles(actions).map((group) =>
              Array.isArray(group) ? (
                <ToggleSwitch key={group[0]!.key} options={group} buttonSize={buttonSize} compact={compact} />
              ) : (
                <ActionButton key={group.key} action={group} buttonSize={buttonSize} compact={compact} />
              ),
            )}
          </View>
        )}
        {fullScreen && actions.length === 0 && status !== undefined && (
          <Text
            testID="toolbar-status"
            numberOfLines={1}
            style={[
              styles.status,
              { color: colors.text, fontSize: compact ? 15 : 17, paddingRight: compact ? 8 : 12, marginRight: systemCorner },
            ]}>
            {status}
          </Text>
        )}
      </BlurView>
      {overflowOpen && (
        <Dialog title="More actions" onClose={() => setOverflowOpen(false)}>
          {hidden.map((action) => (
            <DialogActions key={action.key}>
              <DialogButton
                label={action.label}
                icon={action.Icon}
                selected={action.selected}
                disabled={action.disabled}
                kind={action.destructive ? 'warning' : 'normal'}
                onPress={() => {
                  setOverflowOpen(false);
                  action.onPress();
                }}
              />
            </DialogActions>
          ))}
        </Dialog>
      )}
    </View>
  );
}

/** The actions in order, with each run of options sharing a `toggle` name gathered into one list. */
export function groupToggles(actions: readonly ToolbarAction[]): (ToolbarAction | ToolbarAction[])[] {
  const out: (ToolbarAction | ToolbarAction[])[] = [];
  for (const action of actions) {
    const last = out[out.length - 1];
    if (action.toggle && Array.isArray(last) && last[0]!.toggle === action.toggle) last.push(action);
    else out.push(action.toggle ? [action] : action);
  }
  return out;
}

function ActionButton({ action, buttonSize, compact }: { action: ToolbarAction; buttonSize: number; compact: boolean }) {
  const colors = usePalette();
  const { label, Icon, onPress, primary, selected } = action;
  const pill = primary && !compact;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pill
          ? { height: buttonSize, borderRadius: buttonSize / 2, paddingHorizontal: 16, flexDirection: 'row', gap: 6 }
          : { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2 },
        {
          backgroundColor: primary ? colors.tint : selected ? withAlpha(colors.tint, 0.85) : withAlpha(colors.surfaceRaised, 0.55),
        },
        pressed && styles.pressed,
      ]}>
      <Icon size={Math.round(buttonSize * 0.45)} strokeWidth={2} color={primary || selected ? '#fff' : colors.textMuted} />
      {pill && <Text style={styles.pillText}>{label}</Text>}
    </Pressable>
  );
}

/**
 * A pill-shaped switch between views, such as Decks' My decks and Friends: one track with
 * an option for each view, the chosen one filled in teal. Labels show unless the bar is
 * squeezed (a phone), where the icons carry them.
 */
function ToggleSwitch({ options, buttonSize, compact }: { options: readonly ToolbarAction[]; buttonSize: number; compact: boolean }) {
  const colors = usePalette();
  const inner = buttonSize - 8;
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.toggle, { height: buttonSize, borderRadius: buttonSize / 2, backgroundColor: withAlpha(colors.surfaceRaised, 0.55) }]}>
      {options.map(({ key, label, Icon, onPress, selected }) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected }}
          onPress={onPress}
          style={({ pressed }) => [
            styles.toggleOption,
            { height: inner, borderRadius: inner / 2, paddingHorizontal: compact ? 10 : 14 },
            selected && { backgroundColor: colors.tint },
            pressed && styles.pressed,
          ]}>
          <Icon size={Math.round(buttonSize * 0.4)} strokeWidth={2} color={selected ? '#fff' : colors.textMuted} />
          {!compact && <Text style={[styles.toggleText, { color: selected ? '#fff' : colors.textMuted }]}>{label}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

/** The gap around the toolbar on a wide window: more than a scroll bar's width. */
const toolbarEdge = 20;

const styles = StyleSheet.create({
  outer: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, paddingBottom: spacing.sm },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.sm,
    overflow: 'hidden',
  },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  actions: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  pillText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  toggle: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, gap: 2 },
  toggleOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  toggleText: { fontSize: 15, fontWeight: '600' },
  button: { alignItems: 'center', justifyContent: 'center' },
  passThrough: { pointerEvents: 'none' },
  pressed: { opacity: 0.7 },
  // The bar's padding plus this matches the space above and below the text.
  status: { flex: 1, textAlign: 'right', fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
