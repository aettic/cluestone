import { usePathname, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { BlurView } from 'expo-blur';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { groupToggles, tabButtons } from '@/components/toolbar';
import { type ToolbarAction, useToolbarActionList } from '@/components/toolbar-actions';
import { useSetToolbarInset } from '@/components/toolbar-inset';
import { useTrackerFullScreen } from '@/components/tracker-status';
import { screenCornerRadius } from '@/components/use-small-screen';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const buttonSize = 44;
/** The gap between the rail and the screen's edges. */
const edge = spacing.sm;
/** The rail's own width: a button and the padding either side of it. */
const barWidth = buttonSize + spacing.sm * 2;

/**
 * The toolbar as a rail down one side, for iPhone Duo held wide (see `useDuoSidebar`), next
 * to the system's strip with the clock, Wi-Fi and battery. It sits beside the page instead of
 * over it, so the page starts at the very top. The tracker can hide it to go full screen.
 *
 * At the top, one button stands for every tab: it shows the open tab's icon and opens a
 * switcher with all five. Under it come the open page's own actions, top to bottom, the
 * same ones the top bar shows on the right.
 */
export function Sidebar({ state, navigateToTab, side }: BottomTabBarProps & { side: 'left' | 'right' }) {
  const colors = usePalette();
  const actions = useToolbarActionList();
  const router = useRouter();
  const pathname = usePathname();
  const setInset = useSetToolbarInset();
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() === 'light' ? 'light' : 'dark';
  const [switching, setSwitching] = useState(false);
  const focused = state.routes[state.index]?.name;
  const [trackerFullScreen] = useTrackerFullScreen();
  const systemStrip = useVerticalBarEdgeIOS() !== null;
  const current = tabButtons.find((button) => button.route === focused) ?? tabButtons[0]!;

  // Nothing floats over the page's top any more, so pages start right at the top.
  useEffect(() => setInset(0), [setInset]);

  const go = (route: string | undefined, path: string) => {
    setSwitching(false);
    const target = route ? state.routes.find((r) => r.name === route) : undefined;
    if (!target) return;
    // Already on this tab but deeper in it (a deck's page, say): back to the tab's main page.
    if (route === focused && pathname !== path) router.dismissTo(path as never);
    else navigateToTab(target.key);
  };

  if (focused === 'tracker' && trackerFullScreen) return null;

  // Beside the system's strip the rail has ordinary corners. Without the strip the rail is in
  // the display's corners, so it follows their curve.
  const corner = systemStrip ? radius.lg : screenCornerRadius - edge;
  // The system's strip is a safe area on its side: the rail goes just inside it.
  const outside = Math.max(edge, side === 'right' ? insets.right : insets.left);
  const cornerStyle =
    side === 'right'
      ? { borderTopRightRadius: corner, borderBottomRightRadius: corner }
      : { borderTopLeftRadius: corner, borderBottomLeftRadius: corner };

  return (
    <View style={[styles.outer, side === 'right' ? { paddingRight: outside } : { paddingLeft: outside }]}>
      <BlurView
        accessibilityRole="toolbar"
        tint={scheme}
        intensity={60}
        style={[
          styles.bar,
          { borderColor: withAlpha(colors.border, 0.6) },
          cornerStyle,
        ]}>
        <View style={[StyleSheet.absoluteFill, styles.passThrough, { backgroundColor: withAlpha(colors.surface, 0.6) }]} />
        <ScrollView contentContainerStyle={styles.column} showsVerticalScrollIndicator={false}>
          <Pressable
            testID="sidebar-switcher"
            accessibilityRole="button"
            accessibilityLabel={`${current.label}. Switch page`}
            onPress={() => setSwitching(true)}
            style={({ pressed }) => [styles.button, { backgroundColor: withAlpha(colors.tint, 0.2) }, pressed && styles.pressed]}>
            <current.Icon size={22} strokeWidth={2} color={colors.tint} />
          </Pressable>
          {actions.length > 0 && <View style={[styles.divider, { backgroundColor: withAlpha(colors.border, 0.8) }]} />}
          {groupToggles(actions).map((group) =>
            Array.isArray(group) ? <RailToggle key={group[0]!.key} options={group} /> : <RailButton key={group.key} action={group} />,
          )}
        </ScrollView>
      </BlurView>
      {switching && (
        <Modal transparent animationType="fade" supportedOrientations={['landscape', 'portrait']} onRequestClose={() => setSwitching(false)}>
          <Pressable accessibilityLabel="Close" style={styles.backdrop} onPress={() => setSwitching(false)}>
            <View
              accessibilityRole="menu"
              style={[
                styles.switcher,
                { top: edge, [side]: outside + barWidth + spacing.sm, backgroundColor: colors.surfaceRaised, borderColor: colors.border },
              ]}>
              {tabButtons.map(({ route, path, label, Icon }) => {
                const active = route === focused;
                return (
                  <Pressable
                    key={label}
                    accessibilityRole="menuitem"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: active }}
                    onPress={() => go(route, path as string)}
                    style={({ pressed }) => [
                      styles.option,
                      active && { backgroundColor: withAlpha(colors.tint, 0.18) },
                      pressed && { backgroundColor: withAlpha(colors.tint, 0.3) },
                    ]}>
                    <Icon size={22} strokeWidth={2} color={active ? colors.tint : colors.textMuted} />
                    <Text style={[styles.optionText, { color: active ? colors.tint : colors.text }]}>{label}</Text>
                    {active && <Check size={18} strokeWidth={2.5} color={colors.tint} />}
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

/** A page action as a round button; Add card and the like are filled teal. */
function RailButton({ action }: { action: ToolbarAction }) {
  const colors = usePalette();
  const { label, Icon, onPress, primary, selected } = action;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: primary ? colors.tint : selected ? withAlpha(colors.tint, 0.85) : withAlpha(colors.surfaceRaised, 0.55),
        },
        pressed && styles.pressed,
      ]}>
      <Icon size={20} strokeWidth={2} color={primary || selected ? '#fff' : colors.textMuted} />
    </Pressable>
  );
}

/** A switch between views (My decks and Friends) as an upright pill, icons only. */
function RailToggle({ options }: { options: readonly ToolbarAction[] }) {
  const colors = usePalette();
  const inner = buttonSize - 8;
  return (
    <View accessibilityRole="tablist" style={[styles.toggle, { backgroundColor: withAlpha(colors.surfaceRaised, 0.55) }]}>
      {options.map(({ key, label, Icon, onPress, selected }) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected }}
          onPress={onPress}
          style={({ pressed }) => [
            styles.toggleOption,
            { width: inner, height: inner, borderRadius: inner / 2 },
            selected && { backgroundColor: colors.tint },
            pressed && styles.pressed,
          ]}>
          <Icon size={18} strokeWidth={2} color={selected ? '#fff' : colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { paddingVertical: edge },
  bar: {
    flex: 1,
    width: barWidth,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  column: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  divider: { width: buttonSize - 16, height: StyleSheet.hairlineWidth, marginVertical: 2 },
  button: { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2, alignItems: 'center', justifyContent: 'center' },
  toggle: { width: buttonSize, borderRadius: buttonSize / 2, alignItems: 'center', paddingVertical: 4, gap: 2 },
  toggleOption: { alignItems: 'center', justifyContent: 'center' },
  passThrough: { pointerEvents: 'none' },
  pressed: { opacity: 0.7 },
  backdrop: { flex: 1 },
  switcher: {
    position: 'absolute',
    minWidth: 200,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xs,
    gap: 2,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 12, borderRadius: radius.sm },
  optionText: { flex: 1, fontSize: 17, fontWeight: '600' },
});
