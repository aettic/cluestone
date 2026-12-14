import {
  type CardRoleIndex,
  type DeckCard,
  type Pip,
  averageManaValue,
  cardStatuses,
  manaProduction,
  manaStats,
  maxCurveBucket,
  pipCodes,
  roleCounts,
  roleDefinitions,
  statusCounts,
} from '@cluestone/domain';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { type CardFilter, toggleFilter } from '@/components/deck/deck-dialogs';
import { RoleButton, StatusButton, choiceStyle, isLit, litBar, pipNames, statusChoices } from '@/components/deck/filter-choices';
import { noHover } from '@/components/hover';
import { CardImage, StatusTabs } from '@/components/deck/deck-cards';
import { manaSymbols } from '@/components/mana-symbol-data';
import type { ListEntry } from '@/data/deck-list';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** The bar colors from the plugin, matched to Magic's mana symbols. */
const pipColors: Record<Pip, string> = {
  W: '#f6edc7',
  U: '#9dc7dc',
  B: '#9a8caa',
  R: '#df987d',
  G: '#9bc5a0',
  C: '#b2aeb0',
};

/**
 * The deck's sidebar, as in the plugin: its commanders, the overview, then
 * the deck stats: the mana curve,
 * the deck's mana cost and production broken down by color, and how many
 * cards have each role and status.
 */
export function CommanderPane({
  commanders,
  width,
  onOpen,
}: {
  commanders: readonly ListEntry[];
  width: number;
  onOpen: (entry: ListEntry) => void;
}) {
  const colors = usePalette();
  return (
    <View style={styles.section}>
      <View style={[styles.heading, { borderColor: colors.border }]}>
        <Text style={[styles.headingText, { color: colors.text }]}>{commanders.length === 1 ? 'Commander' : 'Commanders'}</Text>
        <Text style={[styles.headingCount, { color: colors.textMuted }]}>{commanders.length}</Text>
      </View>
      {commanders.length === 0 ? (
        <Text style={{ color: colors.textMuted }}>No commander yet. Add one from Add card.</Text>
      ) : (
        <View style={styles.commanders}>
          {commanders.map((entry) => (
            <Pressable
              key={entry.id}
              accessibilityRole="button"
              accessibilityLabel={`Commander ${entry.card?.name ?? ''}`}
              onPress={() => onOpen(entry)}>
              <CardImage entry={entry} width={width} />
              <StatusTabs entry={entry} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function DeckStats({
  cards,
  identity,
  roleIndex,
  overview,
  filter,
  onFilter,
}: {
  cards: readonly DeckCard[];
  /** The deck's color identity: "any color" mana counts only for these. */
  identity: readonly string[];
  roleIndex?: CardRoleIndex;
  overview?: string | null;
  /** Tapping a column, color, status or role filters the deck's cards by it. */
  filter: CardFilter;
  onFilter: (filter: CardFilter) => void;
}) {
  const colors = usePalette();
  const stats = manaStats(cards);
  const average = averageManaValue(stats);
  const production = manaProduction(cards, identity);
  const peak = Math.max(1, ...stats.curve);
  const roles = roleCounts(cards, roleIndex);
  const statuses = statusCounts(cards);
  const [showRoles, setShowRoles] = useState(filter.roles.length > 0);
  const toggle = <K extends keyof CardFilter>(kind: K, value: CardFilter[K][number]) => onFilter(toggleFilter(filter, kind, value));
  const roleRows = [...roleDefinitions(cards)]
    .map(([id, label]) => ({ id, label, count: roles.get(id) ?? 0 }))
    .filter((row) => row.count > 0 || filter.roles.includes(row.id))
    .sort((a, b) => a.label.localeCompare(b.label));
  const custom = [...statuses.counts.keys()].filter((status) => !cardStatuses.some((builtIn) => builtIn.id === status));
  const statusRows = statusChoices(custom)
    .map((status) => ({
      ...status,
      count: status.id === 'game-changer' ? statuses.gameChanger : (statuses.counts.get(status.id) ?? 0),
    }))
    .filter((row) => row.count > 0);

  return (
    <View style={styles.pane}>
      {overview ? (
        <View style={styles.section}>
          <Title>Overview</Title>
          <Text style={[styles.overview, { color: colors.text }]}>{overview}</Text>
        </View>
      ) : null}

      <View style={styles.section}>
        <Title>Mana curve</Title>
        <View
          style={styles.curve}
          accessibilityLabel={`Mana curve: ${stats.curve.map((count, value) => `${count} at ${value}`).join(', ')}`}>
          {stats.curve.map((count, value) => {
            const label = value === maxCurveBucket ? `${value}+` : String(value);
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`Mana value ${label}, ${count} cards`}
                accessibilityState={{
                  selected: filter.manaValues.includes(value),
                }}
                onPress={() => toggle('manaValues', value)}
                {...noHover}
                style={[styles.curveColumn, filter.manaValues.length > 0 && !filter.manaValues.includes(value) && styles.unchosen]}>
                {(state) => (
                  <>
                    <View style={[styles.curveTrack, { borderColor: colors.border }]}>
                      <Text style={[styles.curveCount, { color: colors.textMuted }]}>{count}</Text>
                      {/* Only the bar brightens under the pointer, not the whole column. */}
                      <View
                        style={[
                          styles.curveBar,
                          {
                            height: (count / peak) * curveBarSpace,
                            backgroundColor: colors.tint,
                          },
                          isLit(state) && litBar,
                        ]}
                      />
                    </View>
                    <Text style={[styles.curveLabel, { color: colors.text }]}>{label}</Text>
                  </>
                )}
              </Pressable>
            );
          })}
        </View>
        {average !== undefined && <Text style={[styles.note, { color: colors.textMuted }]}>Average mana value {average.toFixed(2)}</Text>}
      </View>

      <View style={styles.section}>
        <Title>Cost</Title>
        <ColorBar
          counts={stats.pips}
          label="Mana symbols in costs"
          empty="No colored or colorless mana symbols."
          selected={filter.colors}
          onToggle={(code) => toggle('colors', code)}
        />
      </View>
      <View style={styles.section}>
        <Title>Production</Title>
        <ColorBar
          counts={production}
          label="Cards that make each color"
          empty="No cards that make mana yet."
          selected={filter.produces}
          onToggle={(code) => toggle('produces', code)}
        />
      </View>

      <View style={styles.section}>
        <Title>Status</Title>
        {statusRows.length === 0 ? (
          <Text style={[styles.note, { color: colors.textMuted }]}>No card statuses yet. Tap a card to set one.</Text>
        ) : (
          statusRows.map((row) => (
            <StatusButton key={row.id} status={row} count={row.count} chosen={filter.statuses} onPress={() => toggle('statuses', row.id)} />
          ))
        )}
      </View>

      <View style={styles.section}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showRoles }}
          onPress={() => setShowRoles(!showRoles)}
          style={styles.disclosure}>
          {showRoles ? <ChevronDown size={20} color={colors.text} /> : <ChevronRight size={20} color={colors.text} />}
          <Title>Card roles</Title>
        </Pressable>
        {showRoles && (
          <>
            {!roleIndex && <Text style={[styles.note, { color: colors.textMuted }]}>Default roles load from Scryfall when online.</Text>}
            {roleRows.length === 0 && <Text style={[styles.note, { color: colors.textMuted }]}>No cards have roles yet.</Text>}
            {roleRows.map((row) => (
              <RoleButton
                key={row.id}
                id={row.id}
                label={row.label}
                count={row.count}
                chosen={filter.roles}
                onPress={() => toggle('roles', row.id)}
              />
            ))}
          </>
        )}
      </View>
    </View>
  );
}

function Title({ children }: { children: string }) {
  const colors = usePalette();
  return <Text style={[styles.title, { color: colors.text }]}>{children}</Text>;
}

/**
 * One thick bar split by color, each part as wide as its share and marked
 * with its mana symbol, then each color's count, as in the plugin.
 */
function ColorBar({
  counts,
  label,
  empty,
  selected,
  onToggle,
}: {
  counts: Record<Pip, number>;
  label: string;
  empty: string;
  selected: readonly Pip[];
  onToggle: (code: Pip) => void;
}) {
  const colors = usePalette();
  const present = pipCodes.filter((code) => counts[code] > 0);
  if (present.length === 0) return <Text style={[styles.note, { color: colors.textMuted }]}>{empty}</Text>;
  return (
    <View accessibilityLabel={label}>
      <View style={styles.bar}>
        {present.map((code) => (
          <Pressable
            key={code}
            accessibilityRole="button"
            accessibilityLabel={`${pipNames[code]}: ${counts[code]}`}
            accessibilityState={{ selected: selected.includes(code) }}
            onPress={() => onToggle(code)}
            style={(state) => [
              styles.segment,
              { flexGrow: counts[code], backgroundColor: pipColors[code] },
              choiceStyle(state, selected, code),
            ]}>
            <SvgXml xml={manaSymbols[code].glyph} width={20} height={20} />
          </Pressable>
        ))}
      </View>
      <View style={styles.legend}>
        {present.map((code) => (
          <Pressable
            key={code}
            accessibilityRole="button"
            accessibilityLabel={`${pipNames[code]}: ${counts[code]}`}
            accessibilityState={{ selected: selected.includes(code) }}
            onPress={() => onToggle(code)}
            style={(state) => [
              styles.legendItem,
              {
                backgroundColor: selected.includes(code) ? withAlpha(pipColors[code], 0.35) : colors.surfaceRaised,
              },
              choiceStyle(state, selected, code),
            ]}>
            <SvgXml xml={manaSymbols[code].circle} width={20} height={20} />
            <Text style={[styles.legendText, { color: colors.text }]}>{counts[code]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Room for the tallest curve bar, under its count. */
const curveBarSpace = 96;

const styles = StyleSheet.create({
  unchosen: { opacity: 0.4, filter: 'grayscale(1)' } as object,
  pane: { gap: spacing.xl },
  heading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: spacing.xs,
  },
  headingText: { fontSize: 20, fontWeight: '700' },
  headingCount: { fontSize: 17, fontWeight: '600' },
  commanders: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  section: { gap: spacing.sm },
  title: { fontSize: 20, fontWeight: '700' },
  overview: { fontSize: 15, lineHeight: 22 },
  note: { fontSize: 14 },
  curve: { flexDirection: 'row', gap: 4 },
  curveColumn: { flex: 1, alignItems: 'center', gap: 4 },
  curveTrack: {
    height: curveBarSpace + 20,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderBottomWidth: 1,
  },
  curveCount: { fontSize: 13, marginBottom: 2 },
  curveBar: {
    width: '100%',
    maxWidth: 36,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  curveLabel: { fontSize: 14 },
  bar: {
    flexDirection: 'row',
    gap: 4,
    height: 40,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  segment: {
    flexBasis: 0,
    minWidth: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 6,
    paddingRight: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  legendText: { fontSize: 16, fontWeight: '500' },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
