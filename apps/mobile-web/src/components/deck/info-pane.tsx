import { useCardRoles } from '@/components/card-roles';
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
  statusCounts,
} from '@cluestone/domain';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { type CardFilter, toggleFilter } from '@/components/deck/deck-dialogs';
import {
  RoleButton,
  StatusButton,
  choiceStyle,
  isLit,
  litBar,
  pipNames,
  uncategorizedId,
  uncategorizedStatus,
  useStatusChoices,
} from '@/components/deck/filter-choices';
import { FoldSection } from '@/components/fold-section';
import { noHover } from '@/components/hover';
import { DialogButton } from '@/components/dialog';
import { NativePillButton } from '@/components/native-pill-button';
import { CardImage, SelectedMark, StatusTabs, pressProps } from '@/components/deck/deck-cards';
import { CommanderStack } from '@/components/deck/commander-stack';
import { CardWithButtons } from '@/components/deck/card-flip';
import { manaSymbols } from '@/components/mana-symbol-data';
import type { MenuPoint } from '@/components/context-menu';
import type { ListEntry } from '@/data/deck-list';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** The bar colors from the plugin, matched to Magic's mana symbols. */
export const pipColors: Record<Pip, string> = {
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
export type Picking = {
  selected: ReadonlySet<string>;
  selecting: boolean;
  onSelect: (entry: ListEntry) => void;
  onMenu: (entry: ListEntry, point: MenuPoint) => void;
};

export function CommanderPane({
  commanders,
  width,
  compact,
  primaryId,
  companion,
  onAddCommander,
  onAddCompanion,
  onOpen,
  picking,
}: {
  /** Selecting and the right click menu, as for the cards in the list. */
  picking?: Picking;
  /** Buttons under the commanders to add a commander (while there are fewer than two) or a companion (while there is none). */
  onAddCommander?: () => void;
  onAddCompanion?: () => void;
  commanders: readonly ListEntry[];
  /** The deck's companion, kept outside the 100 cards. */
  companion?: ListEntry;
  /** With two commanders, the one that starts in front of the other. */
  primaryId?: string;
  width: number;
  compact?: boolean;
  onOpen: (entry: ListEntry) => void;
}) {
  const colors = usePalette();
  return (
    <View style={styles.pane}>
    <FoldSection title={commanders.length === 1 ? 'Commander' : 'Commanders'} count={commanders.length} compact={compact}>
      {commanders.length === 0 ? (
        <Text style={{ color: colors.textMuted }}>No commander yet. Add one from Deck settings.</Text>
      ) : commanders.length === 2 ? (
        <CommanderStack
          picking={picking}
          // A new primary (from Edit card) starts the stack over with that one in front.
          key={primaryId ?? 'first'}
          commanders={[commanders[0]!, commanders[1]!]} primaryId={primaryId} width={width} onOpen={onOpen} />
      ) : (
        <View style={styles.commanders}>
          {commanders.map((entry) => (
            <CardWithButtons key={entry.id} entry={entry} width={width}>
              {(turn) => (
                <Pressable accessibilityRole="button" accessibilityLabel={`Commander ${entry.card?.name ?? ''}`} {...(picking ? pressProps(entry, undefined, { ...picking, onOpen }) : { onPress: () => onOpen(entry) })}>
                  <CardImage entry={entry} width={width} turn={turn} />
                  <StatusTabs entry={entry} />
                  {picking?.selected.has(entry.id) && <SelectedMark width={width} />}
                </Pressable>
              )}
            </CardWithButtons>
          ))}
        </View>
      )}
      {onAddCommander && commanders.length < 2 && (
        <View style={styles.addButtons}>
          {Platform.OS === 'ios' ? (
            <NativePillButton label="Add a commander" systemImage="plus" selected={false} onPress={onAddCommander} />
          ) : (
            <DialogButton fit label="Add a commander" onPress={onAddCommander} />
          )}
        </View>
      )}
    </FoldSection>
    {/* The companion is its own area, with its own heading, below the commanders and their button. */}
    {(companion || onAddCompanion) && (
      // Folded unless the deck has a companion. The key reopens it if the companion arrives after the page does.
      <FoldSection key={companion ? 'with-companion' : 'no-companion'} title="Companion" count={companion ? 1 : 0} compact={compact} startOpen={!!companion}>
        {companion && (
          <CardWithButtons entry={companion} width={width}>
            {(turn) => (
              <Pressable accessibilityRole="button" accessibilityLabel={`Companion ${companion.card?.name ?? ''}`} {...(picking ? pressProps(companion, undefined, { ...picking, onOpen }) : { onPress: () => onOpen(companion) })}>
                <CardImage entry={companion} width={width} turn={turn} />
                {picking?.selected.has(companion.id) && <SelectedMark width={width} />}
              </Pressable>
            )}
          </CardWithButtons>
        )}
        {!companion && onAddCompanion && (
          <View style={styles.addButtons}>
            {Platform.OS === 'ios' ? (
              <NativePillButton label="Add a companion" systemImage="plus" selected={false} onPress={onAddCompanion} />
            ) : (
              <DialogButton fit label="Add a companion" onPress={onAddCompanion} />
            )}
          </View>
        )}
      </FoldSection>
    )}
    </View>
  );
}

export function DeckStats({
  cards,
  identity,
  roleIndex,
  roleLabels,
  overview,
  filter,
  onFilter,
  games,
  compact,
  hideStatus,
}: {
  cards: readonly DeckCard[];
  /** The deck's color identity: "any color" mana counts only for these. */
  identity: readonly string[];
  roleIndex?: CardRoleIndex;
  /** The roles to list, by id: this deck's. Every role when not given. */
  roleLabels?: ReadonlyMap<string, string>;
  overview?: string | null;
  /** Tapping a column, color, status or role filters the deck's cards by it. */
  filter: CardFilter;
  onFilter: (filter: CardFilter) => void;
  /** The deck's games, shown above the mana curve. */
  games?: ReactNode;
  /**
   * Beside the commander on a small phone: smaller headings, a shorter curve, thinner color
   * bars, and Cost beside Production and Status beside Card roles, so more fits on one screen.
   */
  compact?: boolean;
  /** Left out on a shared deck, where card statuses stay private. */
  hideStatus?: boolean;
}) {
  const colors = usePalette();
  const stats = manaStats(cards);
  const average = averageManaValue(stats);
  const production = manaProduction(cards, identity);
  const peak = Math.max(1, ...stats.curve);
  const barSpace = compact ? compactCurveBarSpace : curveBarSpace;
  const roles = roleCounts(cards, roleIndex);
  const statuses = statusCounts(cards);
  const choices = useStatusChoices();
  const toggle = <K extends keyof CardFilter>(kind: K, value: CardFilter[K][number]) => onFilter(toggleFilter(filter, kind, value));
  const { define: defineRoles } = useCardRoles();
  const roleRows = [...(roleLabels ?? defineRoles(cards))]
    .map(([id, label]) => ({ id, label, count: roles.get(id) ?? 0 }))
    .filter((row) => row.count > 0 || filter.roles.includes(row.id))
    .sort((a, b) => a.label.localeCompare(b.label));
  const custom = [...statuses.counts.keys()].filter((status) => !cardStatuses.some((builtIn) => builtIn.id === status));
  const statusRows = [...choices(custom), uncategorizedStatus]
    .map((status) => ({
      ...status,
      count:
        status.id === 'game-changer'
          ? statuses.gameChanger
          : status.id === uncategorizedId
            ? statuses.untagged
            : (statuses.counts.get(status.id) ?? 0),
    }))
    .filter((row) => row.count > 0);

  const curveSection = (
    <FoldSection title="Mana curve" compact={compact}>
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
                    <View style={[styles.curveTrack, { height: barSpace + 20, borderColor: colors.border }]}>
                      <Text style={[styles.curveCount, compact && styles.compactCurveText, { color: colors.textMuted }]}>{count}</Text>
                      {/* Only the bar brightens under the pointer, not the whole column. */}
                      <View
                        style={[
                          styles.curveBar,
                          {
                            height: (count / peak) * barSpace,
                            backgroundColor: colors.tint,
                          },
                          isLit(state) && litBar,
                        ]}
                      />
                    </View>
                    <Text style={[styles.curveLabel, compact && styles.compactCurveLabel, { color: colors.text }]}>{label}</Text>
                  </>
                )}
              </Pressable>
            );
          })}
        </View>
        {average !== undefined && <Text style={[styles.note, compact && styles.compactNote, { color: colors.textMuted }]}>Average mana value {average.toFixed(2)}</Text>}
      </FoldSection>
  );
  const statusSection = (
    <FoldSection title="Status" compact={compact}>
      {statusRows.length === 0 ? (
        <Text style={[styles.note, compact && styles.compactNote, { color: colors.textMuted }]}>No card statuses yet. Tap a card to set one.</Text>
      ) : (
        <View style={compact ? styles.compactStatuses : styles.statusList}>
          {statusRows.map((row) => (
            <StatusButton
              key={row.id}
              status={row}
              count={row.count}
              chosen={filter.statuses}
              compact={compact}
              onPress={() => toggle('statuses', row.id)}
            />
          ))}
        </View>
      )}
    </FoldSection>
  );

  return (
    <View style={[styles.pane, compact && styles.compactPane]}>
      {overview ? (
        <FoldSection title="Overview" compact={compact}>
          <Text style={[styles.overview, { color: colors.text }]}>{overview}</Text>
        </FoldSection>
      ) : null}

      {games}

      {/* On a small phone the curve takes half the width, with Status beside it. */}
      {compact && !hideStatus ? (
        <View style={styles.pair}>
          <View style={styles.half}>{curveSection}</View>
          <View style={styles.half}>{statusSection}</View>
        </View>
      ) : (
        curveSection
      )}


      <View style={compact ? styles.pair : styles.stack}>
        <View style={compact && styles.half}>
          <FoldSection title="Cost" compact={compact}>
            <ColorBar
              compact={compact}
          counts={stats.pips}
          label="Mana symbols in costs"
          empty="No colored or colorless mana symbols."
          selected={filter.colors}
              onToggle={(code) => toggle('colors', code)}
            />
          </FoldSection>
        </View>
        <View style={compact && styles.half}>
          <FoldSection title="Production" compact={compact}>
            <ColorBar
              compact={compact}
          counts={production}
          label="Cards that make each color"
          empty="No cards that make mana yet."
          selected={filter.produces}
              onToggle={(code) => toggle('produces', code)}
            />
          </FoldSection>
        </View>
      </View>
      {!compact && !hideStatus && statusSection}

      {/* Folded away at first, unless the cards are being filtered by a role. */}
      <FoldSection title="Card roles" startOpen={filter.roles.length > 0} compact={compact}>
        {!roleIndex && <Text style={[styles.note, { color: colors.textMuted }]}>Default roles load from Scryfall when online.</Text>}
        {roleRows.length === 0 && <Text style={[styles.note, { color: colors.textMuted }]}>No cards have roles yet.</Text>}
        <View style={compact ? styles.roleGrid : styles.roleList}>
          {roleRows.map((row) => (
            <View key={row.id} style={compact && styles.roleCell}>
              <RoleButton id={row.id} label={row.label} count={row.count} chosen={filter.roles} onPress={() => toggle('roles', row.id)} translucent />
            </View>
          ))}
        </View>
      </FoldSection>
    </View>
  );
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
  compact,
}: {
  counts: Record<Pip, number>;
  label: string;
  empty: string;
  selected: readonly Pip[];
  onToggle: (code: Pip) => void;
  compact?: boolean;
}) {
  const colors = usePalette();
  const glyph = compact ? 14 : 20;
  const present = pipCodes.filter((code) => counts[code] > 0);
  if (present.length === 0) return <Text style={[styles.note, compact && styles.compactNote, { color: colors.textMuted }]}>{empty}</Text>;
  return (
    <View accessibilityLabel={label}>
      <View style={[styles.bar, compact && styles.compactBar]}>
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
            <SvgXml xml={manaSymbols[code].glyph} width={glyph} height={glyph} />
          </Pressable>
        ))}
      </View>
      <View style={[styles.legend, compact && styles.compactLegend]}>
        {present.map((code) => (
          <Pressable
            key={code}
            accessibilityRole="button"
            accessibilityLabel={`${pipNames[code]}: ${counts[code]}`}
            accessibilityState={{ selected: selected.includes(code) }}
            onPress={() => onToggle(code)}
            style={(state) => [
              styles.legendItem,
              compact && styles.compactLegendItem,
              {
                backgroundColor: selected.includes(code) ? withAlpha(pipColors[code], 0.35) : colors.surfaceRaised,
              },
              choiceStyle(state, selected, code),
            ]}>
            <SvgXml xml={manaSymbols[code].circle} width={compact ? 16 : 20} height={compact ? 16 : 20} />
            <Text style={[styles.legendText, compact && styles.compactLegendText, { color: colors.text }]}>{counts[code]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Room for the tallest curve bar, under its count. */
const curveBarSpace = 96;
const compactCurveBarSpace = 48;

const styles = StyleSheet.create({
  unchosen: { opacity: 0.4, filter: 'grayscale(1)' } as object,
  pane: { gap: spacing.xl },
  commanders: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  addButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  companion: { gap: spacing.sm, marginTop: spacing.md },
  overview: { fontSize: 15, lineHeight: 22 },
  note: { fontSize: 14 },
  curve: { flexDirection: 'row', gap: 4 },
  curveColumn: { flex: 1, alignItems: 'center', gap: 4 },
  curveTrack: {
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
  compactPane: { gap: spacing.md },
  /** Two sections side by side, each taking half, or one above the other. */
  pair: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  stack: { gap: spacing.xl },
  half: { flex: 1, minWidth: 0 },
  compactCurveText: { fontSize: 11 },
  compactCurveLabel: { fontSize: 12 },
  compactNote: { fontSize: 12 },
  compactBar: { height: 24, gap: 3 },
  compactLegend: { gap: 6, marginTop: 6 },
  compactLegendItem: { gap: 4, paddingLeft: 4, paddingRight: 8, paddingVertical: 3 },
  compactLegendText: { fontSize: 13 },
  statusList: { gap: spacing.sm },
  compactStatuses: { gap: 4 },
  roleList: { gap: spacing.sm },
  roleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  roleCell: { width: '48%', flexGrow: 1 },
});
