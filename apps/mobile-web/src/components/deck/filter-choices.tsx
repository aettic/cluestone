import type { CustomCardStatus } from '@cluestone/db';
import { type Pip, cardStatuses, gameChangerStatus } from '@cluestone/domain';
import { Ban, Check, Copy, type LucideIcon, Scissors, Star, Tag, Truck, Zap } from 'lucide-react-native';
import { Platform, Pressable, type PressableStateCallbackType, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useCallback } from 'react';
import { SvgXml } from 'react-native-svg';

import { type BuiltInStatus, useCustomStatuses } from '@/components/custom-statuses';
import { lucideIcons } from '@/components/lucide-icons';
import { manaSymbols } from '@/components/mana-symbol-data';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * The tappable filter choices shared by the deck sidebar and the Filter menu:
 * status rows, role rows and mana symbol buttons.
 */

export const pipNames: Record<Pip, string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
  C: 'Colorless',
};
const statusIcons: Record<string, LucideIcon> = {
  check: Check,
  copy: Copy,
  ban: Ban,
  truck: Truck,
  star: Star,
  scissors: Scissors,
  zap: Zap,
};
export const customStatusColor = '#6b6b6b';

/** A status's Lucide icon by its icon name (any Lucide icon); a tag when it has none. */
export function StatusIcon({ icon, size, color }: { icon: string; size: number; color: string }) {
  const Icon = statusIcons[icon] ?? lucideIcons[icon] ?? Tag;
  return <Icon size={size} color={color} strokeWidth={2.3} />;
}

export interface StatusChoice {
  id: string;
  label: string;
  color: string;
  icon: string;
  /** The icon's color on its square: white, or dark on a light color such as Game Changer's gold. */
  ink: string;
}

/** White or near-black, whichever reads better on a #rrggbb color. */
export function inkFor(hex: string): string {
  const value = parseInt(hex.slice(1), 16);
  if (Number.isNaN(value)) return '#fff';
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? '#281f08' : '#fff';
}

/**
 * Every status, in the sidebar's order: the built-in ones, custom ones, then
 * Game Changer. `styles` gives custom statuses their chosen color and icon.
 */
export function statusChoices(
  custom: readonly string[],
  styles?: readonly CustomCardStatus[],
  builtIns: readonly BuiltInStatus[] = cardStatuses,
): StatusChoice[] {
  return [
    ...builtIns.map((status) => ({ ...status, ink: inkFor(status.color) })),
    ...[...new Set(custom)]
      .filter((status) => !cardStatuses.some((builtIn) => builtIn.id === status))
      .map((status) => {
        const style = styles?.find((entry) => entry.label === status);
        const color = style?.color ?? customStatusColor;
        return { id: status, label: status, color, icon: style?.icon ?? 'tag', ink: inkFor(color) };
      }),
    { ...gameChangerStatus, ink: '#281f08' },
  ];
}

/** The filter for cards with no status yet. Only in the filters (sidebar and Filter), never offered as a status to set. */
export const uncategorizedId = '__uncategorized';
export const uncategorizedStatus: StatusChoice = { id: uncategorizedId, label: 'Uncategorized', color: '#6b7280', icon: 'tag', ink: '#fff' };

/**
 * `statusChoices` with your custom statuses' colors and icons. With
 * `includeAll`, every custom status you've made is offered, used or not.
 */
export function useStatusChoices(): (custom: readonly string[], includeAll?: boolean) => StatusChoice[] {
  const { statuses, builtIns } = useCustomStatuses();
  return useCallback(
    (custom, includeAll) => statusChoices(includeAll ? [...custom, ...statuses.map((status) => status.label)] : custom, statuses, builtIns),
    [statuses, builtIns],
  );
}

/**
 * How a filter choice looks: brighter while hovered (web), and, once anything
 * of its kind is chosen, in color if chosen and greyed out if not.
 */
export function choiceStyle<T>(state: PressableStateCallbackType, chosen: readonly T[], value: T): ViewStyle[] {
  const { hovered, pressed } = state as PressableStateCallbackType & {
    hovered?: boolean;
  };
  const out: ViewStyle[] = [];
  if (chosen.length > 0 && !chosen.includes(value)) out.push(styles.unchosen);
  if (Platform.OS === 'web' && (hovered || pressed)) out.push(styles.bright);
  return out;
}

/** Whether a pressable is under the pointer or pressed (web), for brightening just part of it. */
export function isLit(state: PressableStateCallbackType): boolean {
  const { hovered, pressed } = state as PressableStateCallbackType & { hovered?: boolean };
  return Platform.OS === 'web' && (hovered === true || pressed);
}

/** A bar in a chart, brightened while its column is hovered. */
export const litBar = { filter: 'brightness(1.25)' } as ViewStyle;

/** A status as a tinted row with its colored icon square, label and (in the sidebar) count. */
export function StatusButton({
  status,
  count,
  chosen,
  onPress,
  style,
  toggle,
  compact,
}: {
  status: StatusChoice;
  /** Smaller, for the deck page's stats on a small phone. */
  compact?: boolean;
  count?: number;
  chosen: readonly string[];
  onPress: () => void;
  style?: ViewStyle;
  /** A card's own on/off switch: grey while off, in its color while on. */
  toggle?: boolean;
}) {
  const colors = usePalette();
  const selected = chosen.includes(status.id);
  return (
    <Pressable
      accessibilityRole={toggle ? 'checkbox' : 'button'}
      accessibilityLabel={count === undefined ? status.label : `${status.label}: ${count}`}
      accessibilityState={toggle ? { checked: selected } : { selected }}
      onPress={onPress}
      style={(state) => [
        styles.statusRow,
        compact && styles.compactStatusRow,
        {
          backgroundColor: toggle && !selected ? colors.surfaceRaised : withAlpha(status.color, selected ? 0.4 : 0.2),
        },
        style,
        toggle ? choiceStyle(state, [], status.id) : choiceStyle(state, chosen, status.id),
      ]}>
      <View
        style={[
          styles.statusIcon,
          compact && styles.compactStatusIcon,
          {
            backgroundColor: toggle && !selected ? colors.border : status.color,
          },
        ]}>
        <StatusIcon icon={status.icon} size={compact ? 13 : 18} color={toggle && !selected ? colors.textMuted : status.ink} />
      </View>
      <Text numberOfLines={1} style={[styles.label, compact && styles.compactText, { color: colors.text }]}>
        {status.label}
      </Text>
      {count !== undefined && <Text style={[styles.count, compact && styles.compactCount, { color: colors.text }]}>{count}</Text>}
    </Pressable>
  );
}

/** A role as a plain rectangular button, teal-tinted when chosen. */
export function RoleButton({
  id,
  label,
  count,
  chosen,
  onPress,
  translucent,
}: {
  id: string;
  label: string;
  count?: number;
  chosen: readonly string[];
  onPress: () => void;
  /** A little see-through, for sitting over the deck page's artwork. */
  translucent?: boolean;
}) {
  const colors = usePalette();
  const selected = chosen.includes(id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? label : `${label}: ${count}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => [
        styles.roleRow,
        {
          backgroundColor: selected ? withAlpha(colors.tint, 0.35) : translucent ? withAlpha(colors.surfaceRaised, 0.8) : colors.surfaceRaised,
        },
        choiceStyle(state, chosen, id),
      ]}>
      <Text numberOfLines={1} style={[styles.label, { color: colors.text }]}>
        {label}
      </Text>
      {count !== undefined && <Text style={[styles.count, { color: colors.text }]}>{count}</Text>}
    </Pressable>
  );
}

/** A round mana symbol button with a teal ring when chosen, as in the plugin's filter. */
export function PipButton({ code, chosen, onPress }: { code: Pip; chosen: readonly Pip[]; onPress: () => void }) {
  const colors = usePalette();
  const selected = chosen.includes(code);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pipNames[code]}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => [styles.pip, { backgroundColor: selected ? colors.tint : colors.surfaceRaised }, choiceStyle(state, chosen, code)]}>
      <SvgXml xml={manaSymbols[code].circle} width={30} height={30} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: 6,
    borderRadius: radius.sm,
  },
  statusIcon: {
    width: 32,
    height: 32,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactStatusRow: { gap: spacing.sm, padding: 4 },
  compactStatusIcon: { width: 22, height: 22, borderRadius: 5 },
  compactText: { fontSize: 13 },
  compactCount: { fontSize: 13, paddingRight: 4 },
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
  },
  label: { flex: 1, fontSize: 16 },
  count: { fontSize: 16, fontVariant: ['tabular-nums'], paddingRight: 8 },
  pip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unchosen: { opacity: 0.4, filter: 'grayscale(1)' },
  bright: { filter: 'brightness(1.25)' },
});
