import { winRate, type Pip } from '@cluestone/domain';
import { createContext, useContext, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { pipColors } from '@/components/deck/info-pane';
import { manaSymbols } from '@/components/mana-symbol-data';
import { lossColor, winColor } from '@/data/games';
import type { MeasureChange } from '@/data/revision-compare';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const barHeight = 120;

/**
 * Each revision's record as a diverging bar: losses (red) grow left from a center line, wins
 * (green) grow right, on one scale, one row per revision.
 */
export function RecordBars({ rows, title = 'Record', labelWidth = 64 }: { rows: { label: string; wins: number; losses: number }[]; title?: string; labelWidth?: number }) {
  const colors = usePalette();
  const peak = Math.max(1, ...rows.flatMap((row) => [row.wins, row.losses]));
  return (
    <View style={styles.group}>
      <View style={[styles.groupHeader, { borderColor: colors.border }]}>
        <Text style={[styles.groupTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.groupCount, { color: colors.textMuted }]}>losses ◂ ▸ wins</Text>
      </View>
      <View style={styles.recordChart}>
        <View style={{ width: labelWidth }}>
          {rows.map((row) => {
            const games = row.wins + row.losses;
            return (
              <View key={row.label} style={styles.recordLabel}>
                <Text numberOfLines={1} style={[styles.columnLabel, { color: colors.text }]}>{row.label}</Text>
                <Text style={[styles.columnSmall, { color: colors.textMuted }]}>
                  {games === 0 ? 'No games' : `${winRate(row)}%`}
                </Text>
              </View>
            );
          })}
        </View>
        <View style={styles.recordPlot}>
          {rows.map((row) => (
            <View key={row.label} style={styles.recordRow} accessibilityLabel={`${row.label}: ${row.wins} wins, ${row.losses} losses`}>
              <Text style={[styles.barNote, styles.recordCount, { color: lossColor }]}>{row.losses}</Text>
              <View style={styles.recordSpaceLeft}>
                <View style={[styles.recordBar, { width: `${(row.losses / peak) * 100}%`, backgroundColor: lossColor, borderTopLeftRadius: barRadius, borderBottomLeftRadius: barRadius }]} />
              </View>
              <View style={styles.recordSpace}>
                <View style={[styles.recordBar, { width: `${(row.wins / peak) * 100}%`, backgroundColor: winColor, borderTopRightRadius: barRadius, borderBottomRightRadius: barRadius }]} />
              </View>
              <Text style={[styles.barNote, styles.recordCount, { color: winColor }]}>{row.wins}</Text>
            </View>
          ))}
          {/* One axis through every row; the counts on each side are the same width, so the middle is the axis. */}
          <View pointerEvents="none" style={[styles.recordAxis, { backgroundColor: colors.textMuted }]} />
        </View>
      </View>
    </View>
  );
}
/** The mana color a column stands for, by the name the comparison gives it. */
const manaCodes: Record<string, Pip> = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G', Colorless: 'C' };
/** The usual bar color: a medium grey, with green and red for gains and losses. */
const barGrey = '#8e8e93';
const barRadius = 5;
/** The empty space between a bar and its green or red tip. */
const tipGap = 3;
/** Vertical bars are as wide as fits, between these, and all the same width across the curve, pips and production. */
const maxColumn = 40;
const minColumn = 24;
const columnGap = 10;
/** The least width each of two charts side by side gets (six columns at about 28px) before they stack. */
const pairMin = 230;
/** The shared width of a vertical bar, set by the page from the room it has. */
export const ColumnWidth = createContext(maxColumn);

/**
 * One bar width for every vertical chart: the widest that lets the mana curve (9 columns) fit on its line and,
 * where color pips and production share a line, six columns in each half.
 */
export function sharedColumnWidth(available: number): number {
  if (available <= 0) return maxColumn;
  available -= 2 * spacing.xs; // the columns' own side padding
  const curve = (available - 8 * columnGap) / 9;
  const sideBySide = available >= pairMin * 2 + spacing.lg;
  const half = sideBySide ? ((available - spacing.lg) / 2 - 5 * columnGap) / 6 : Infinity;
  return Math.max(minColumn, Math.min(maxColumn, Math.floor(Math.min(curve, half))));
}

/** A bar piece's corners: rounded on the outside of the whole bar, square where it meets the other piece. */
function corners(first: boolean, last: boolean, vertical: boolean) {
  const r = barRadius;
  return vertical
    ? { borderTopLeftRadius: first ? r : 0, borderTopRightRadius: first ? r : 0, borderBottomLeftRadius: last ? r : 0, borderBottomRightRadius: last ? r : 0 }
    : { borderTopLeftRadius: first ? r : 0, borderBottomLeftRadius: first ? r : 0, borderTopRightRadius: last ? r : 0, borderBottomRightRadius: last ? r : 0 };
}

/**
 * A measure compared across two revisions as bars: the part both have in the usual color, a gain on
 * top in green and a loss in red. The mana curve is columns, one per mana value; the rest are rows.
 */
export function MeasureGroup({ title, changes, all, average }: { title: string; changes: MeasureChange[]; all: MeasureChange[]; average?: MeasureChange }) {
  const colors = usePalette();
  const columnWidth = useContext(ColumnWidth);
  const format = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));
  const peak = Math.max(1, ...all.map((row) => Math.max(row.from, row.to)));
  const heading = (
    <View style={[styles.groupHeader, { borderColor: colors.border }]}>
      <Text style={[styles.groupTitle, { color: colors.text }]}>{title}</Text>
      {average && (
        <Text style={[styles.groupCount, { color: colors.textMuted }]}>
          Avg: {average.from === average.to ? format(average.to) : `${format(average.from)} → `}
          {average.from !== average.to && <Text style={{ color: average.to > average.from ? winColor : lossColor }}>{format(average.to)}</Text>}
        </Text>
      )}
    </View>
  );
  const note = (row: MeasureChange) => (row.from === row.to ? format(row.to) : `${format(row.from)} → ${format(row.to)}`);
  const columnar = title === 'Mana curve' || title === 'Color pips' || title === 'Mana production';
  if (columnar)
    return (
      <View style={styles.group}>
        {heading}
        <View style={styles.columns}>
          {all.map((row) => {
            const kept = Math.min(row.from, row.to);
            const diff = Math.abs(row.to - row.from);
            return (
              <View key={row.label} style={[styles.column, { width: columnWidth }]} accessibilityLabel={`${row.label}: ${note(row)}`}>
                <View style={[styles.columnTrack, { height: barHeight + 20 }]}>
                  {/* The count floats just above its bar, as on the deck page's curve. */}
                  <Text style={[styles.columnCount, { color: row.from === row.to ? colors.textMuted : row.to > row.from ? winColor : lossColor }]}>
                    {row.from === row.to ? row.to : `${row.to > row.from ? '+' : '−'}${diff}`}
                  </Text>
                  {/* The stack is as tall as the taller revision. */}
                  <View style={[styles.stack, { height: (Math.max(row.from, row.to) / peak) * barHeight }]}>
                    {diff > 0 && <View style={[corners(true, kept === 0, true), { flex: diff, backgroundColor: row.to > row.from ? winColor : lossColor }]} />}
                    {kept > 0 && <View style={[corners(diff === 0, true, true), { flex: kept, backgroundColor: manaCodes[row.label] ? pipColors[manaCodes[row.label]!] : barGrey }]} />}
                  </View>
                </View>
                {manaCodes[row.label] ? (
                  <SvgXml xml={manaSymbols[manaCodes[row.label]!].circle} width={22} height={22} />
                ) : (
                  <Text style={[styles.columnLabel, { color: colors.text }]}>{row.label}</Text>
                )}
                <Text style={[styles.columnSmall, { color: colors.textMuted }]}>{row.from === row.to ? '' : `${row.from}→${row.to}`}</Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  if (title === 'Bracket')
    return (
      <View style={styles.group}>
        {heading}
        {changes.map((row) => (
          <Text key={row.label} style={{ color: colors.text }}>
            {row.label}: {format(row.from)} → <Text style={{ color: row.to > row.from ? winColor : lossColor, fontWeight: '700' }}>{format(row.to)}</Text>
          </Text>
        ))}
      </View>
    );
  return (
    <View style={styles.group}>
      {heading}
      {all.map((row) => {
        const kept = Math.min(row.from, row.to);
        const diff = Math.abs(row.to - row.from);
        return (
          <View key={row.label} style={styles.barRow} accessibilityLabel={`${row.label}: ${note(row)}`}>
            <Text numberOfLines={1} style={[styles.barLabel, { color: colors.text }]}>
              {row.label}
            </Text>
            <View style={styles.barTrack}>
              <View style={[styles.barStack, { width: `${(Math.max(row.from, row.to) / peak) * 100}%` }]}>
                {kept > 0 && <View style={[corners(true, diff === 0, false), { flex: kept, backgroundColor: barGrey }]} />}
                {diff > 0 && <View style={[corners(kept === 0, true, false), { flex: diff, backgroundColor: row.to > row.from ? winColor : lossColor }]} />}
              </View>
            </View>
            <Text style={[styles.barNote, { color: row.from === row.to ? colors.textMuted : row.to > row.from ? winColor : lossColor }]}>{note(row)}</Text>
          </View>
        );
      })}
    </View>
  );
}


/** One section of the stats widgets: every item, and the ones that differ between the two revisions shown. */
export interface WidgetSection {
  section: string;
  changes: MeasureChange[];
  all: MeasureChange[];
}

/**
 * The deck's stats as charts: card types, mana curve (with its average), color pips, mana production
 * and roles. With two revisions, the differences show as green and red tips on the bars.
 */
export function StatWidgets({ sections }: { sections: readonly WidgetSection[] }) {
  const [space, setSpace] = useState(0);
  const has = (name: string) => sections.some((other) => other.section === name);
  return (
    <View style={styles.group} onLayout={(event) => setSpace(event.nativeEvent.layout.width)}>
      <ColumnWidth.Provider value={sharedColumnWidth(space)}>
        {sections.map((block) => {
          if (block.section === 'Average mana value') return null;
          // Production joins the pips on one line, when the pips are shown; they stack if the room is narrow.
          if (block.section === 'Mana production' && has('Color pips')) return null;
          const average = block.section === 'Mana curve' ? sections.find((other) => other.section === 'Average mana value')?.all[0] : undefined;
          const group = <MeasureGroup key={block.section} title={block.section} changes={block.changes} all={block.all} average={average} />;
          const production = block.section === 'Color pips' ? sections.find((other) => other.section === 'Mana production') : undefined;
          return production ? (
            <View key={block.section} style={styles.pair}>
              <View style={styles.pairItem}>{group}</View>
              <View style={styles.pairItem}>
                <MeasureGroup title={production.section} changes={production.changes} all={production.all} />
              </View>
            </View>
          ) : (
            group
          );
        })}
      </ColumnWidth.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  barLabel: { width: 110, fontSize: 14 },
  barNote: { width: 72, textAlign: 'right', fontSize: 13, fontWeight: '600' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 5 },
  barStack: { flexDirection: 'row', height: 16, gap: tipGap },
  barTrack: { flex: 1, height: 16 },
  column: { alignItems: 'center', gap: 6 },
  columnCount: { fontSize: 13, fontWeight: '700', textAlign: 'center', marginBottom: 4 },
  columnLabel: { fontSize: 14, fontWeight: '600' },
  columnSmall: { fontSize: 10, minHeight: 12 },
  columnTrack: { width: '100%', justifyContent: 'flex-end', alignItems: 'stretch' },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: columnGap, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs },
  group: { gap: 4, paddingBottom: spacing.sm },
  groupCount: { fontSize: 17, fontWeight: '600' },
  groupHeader: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 4, marginBottom: 4 },
  groupTitle: { flex: 1, fontSize: 20, fontWeight: '700' },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  pairItem: { flexGrow: 1, flexBasis: 0, minWidth: pairMin },
  recordAxis: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, marginLeft: -1 },
  recordBar: { height: 22 },
  recordChart: { flexDirection: 'row' },
  recordCount: { width: 28, textAlign: 'center' },
  recordLabel: { height: 44, justifyContent: 'center', gap: 1 },
  recordLabels: { width: 64 },
  recordPlot: { flex: 1 },
  recordRow: { flexDirection: 'row', alignItems: 'center', height: 44 },
  recordSpace: { flex: 1, height: 22 },
  recordSpaceLeft: { flex: 1, height: 22, alignItems: 'flex-end' },
  stack: { gap: tipGap },
  statsTitle: { fontSize: 22, fontWeight: '700' },
});
