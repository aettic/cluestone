import {
  type DeckSection,
  type ExportField,
  type Finish,
  type PrintedCard,
  type ExportSort,
  type ImportIssue,
  exportDeckText,
  exportFields,
  exportSorts,
  parseDeckList,
} from '@cluestone/domain';
import { resolveDeckList } from '@cluestone/scryfall';
import * as Clipboard from 'expo-clipboard';
import { ChevronDown, ChevronUp, Download } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { StatusIcon, uncategorizedId, uncategorizedStatus, useStatusChoices } from '@/components/deck/filter-choices';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import type { ListEntry } from '@/data/deck-list';
import { scryfall } from '@/data/scryfall';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

export interface ImportedCard {
  card: PrintedCard;
  quantity: number;
  finish: Finish;
  section: DeckSection;
  commander: boolean;
  /** Category labels and status labels the list gave the card. */
  roles: string[];
  statuses: string[];
}

/**
 * Paste a list from another site or a note and bring it into the deck, either
 * added to what's there or replacing it. Lines Cluestone can't match are listed
 * afterwards, so they can be fixed and imported again.
 */
export function ImportDialog({
  hasCards,
  onImport,
  onClose,
}: {
  hasCards: boolean;
  onImport: (cards: ImportedCard[], replace: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [text, setText] = useState('');
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    issues: ImportIssue[];
  }>();
  const [error, setError] = useState<string>();

  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const parsed = parseDeckList(text);
      const { resolved, issues } = await resolveDeckList(scryfall, parsed.rows);
      // The same printing listed twice in one place becomes one row.
      const merged = new Map<string, ImportedCard>();
      for (const { row, card } of resolved) {
        const key = [card.id, row.finish, row.section, row.commander].join('|');
        const existing = merged.get(key);
        if (existing) {
          existing.quantity += row.quantity;
          existing.roles.push(...row.roles);
          existing.statuses.push(...row.statuses);
        } else
          merged.set(key, {
            card,
            quantity: row.quantity,
            finish: row.finish,
            section: row.section,
            commander: row.commander,
            roles: [...row.roles],
            statuses: [...row.statuses],
          });
      }
      if (merged.size > 0) await onImport([...merged.values()], replace);
      setResult({
        imported: resolved.reduce((total, { row }) => total + row.quantity, 0),
        issues: [...parsed.issues, ...issues].sort((a, b) => a.line - b.line),
      });
      // Leave only the lines that didn't import, ready to fix.
      const failed = new Set([...parsed.issues, ...issues].map((issue) => issue.line));
      setText(
        text
          .split(/\r\n?|\n/)
          .filter((_, index) => failed.has(index + 1))
          .join('\n'),
      );
      setReplace(false);
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Import cards" onClose={onClose}>
      {!result && (
        <DialogText muted>
          Paste a list from Moxfield, Archidekt, the Obsidian plugin or anywhere else: one card per line, like “1 Sol Ring” or “1x Sol Ring
          (c21) 263”. Headers like Commander and Maybeboard put cards in place.
        </DialogText>
      )}
      {result && (
        <DialogText>
          Imported {result.imported} {result.imported === 1 ? 'card' : 'cards'}.
          {result.issues.length > 0 ? ` ${result.issues.length} ${result.issues.length === 1 ? 'line' : 'lines'} didn’t import:` : ''}
        </DialogText>
      )}
      {result?.issues.map((issue) => (
        <View key={issue.line} style={styles.issue}>
          <Text style={[styles.issueText, { color: colors.text }]}>
            Line {issue.line}: {issue.text}
          </Text>
          <Text style={[styles.issueText, { color: colors.textMuted }]}>{issue.message}</Text>
        </View>
      ))}
      {error && <DialogText>{error}</DialogText>}
      <TextInput
        accessibilityLabel="Deck list"
        value={text}
        onChangeText={setText}
        multiline
        autoCorrect={false}
        autoCapitalize="none"
        placeholder={'Commander\n1 Valgavoth, Harrower of Souls\n\nDeck\n1 Sol Ring\n…'}
        placeholderTextColor={colors.textMuted}
        style={[
          styles.textBox,
          {
            color: colors.text,
            backgroundColor: colors.surfaceRaised,
            borderColor: colors.border,
          },
        ]}
      />
      {hasCards && (
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <DialogText>Replace the current list</DialogText>
            <DialogText muted>Off: the cards are added to what’s already in the deck.</DialogText>
          </View>
          <Switch
            accessibilityLabel="Replace the current list"
            value={replace}
            onValueChange={setReplace}
            trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
            thumbColor="#fff"
            {...{ activeThumbColor: '#fff' }}
          />
        </View>
      )}
      {busy && <ActivityIndicator />}
      <DialogActions>
        <DialogButton label={result ? 'Done' : 'Cancel'} onPress={onClose} />
        <DialogButton label="Import" kind="primary" disabled={busy || !text.trim()} onPress={run} />
      </DialogActions>
    </Dialog>
  );
}

/** The deck as text to copy, with a choice of what each line shows and how it's sorted. */
/** Saves text as a .txt file: a download on the web, the share sheet (Save to Files and the rest) on a device. */
async function saveTextFile(name: string, text: string): Promise<void> {
  const fileName = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Deck'}.txt`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    await Share.share({ title: fileName, message: text });
  }
}

/**
 * The deck as text to copy or download: which fields each line has, the
 * order, Markdown headings, whether the maybeboard comes along, and
 * (optionally) only the cards with certain statuses.
 */
export function ExportDialog({ deckName, entries, onClose }: { deckName: string; entries: readonly ListEntry[]; onClose: () => void }) {
  const colors = usePalette();
  const [fields, setFields] = useState<Set<ExportField>>(() => new Set(['quantity', 'set', 'number', 'finish']));
  const [sort, setSort] = useState<ExportSort>('section');
  const [headers, setHeaders] = useState(true);
  const [maybeboard, setMaybeboard] = useState(false);
  /** Only cards with any of these statuses; none chosen means every card. */
  const [onlyStatuses, setOnlyStatuses] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const text = exportDeckText(
    entries.flatMap((entry) =>
      entry.card && (maybeboard || entry.section !== 'maybeboard') && entryHasStatuses(entry, onlyStatuses)
        ? [
            {
              name: entry.card.name,
              quantity: entry.quantity,
              set: entry.card.set,
              collectorNumber: entry.card.collectorNumber,
              finish: entry.finish,
              section: entry.section,
              commander: entry.commander === 1,
              typeLine: entry.card.typeLine,
              manaValue: entry.card.manaValue,
            },
          ]
        : [],
    ),
    { fields, sort, headers },
  );
  const toggle = (field: ExportField) =>
    setFields((current) => {
      const next = new Set(current);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  const switchProps = {
    trackColor: { true: colors.tint, false: colors.surfaceRaised },
    thumbColor: '#fff',
    ...{ activeThumbColor: '#fff' },
  };

  return (
    <Dialog title="Export as text" onClose={onClose}>
      <DialogActions>
        {exportFields.map((field) => (
          <DialogButton key={field.key} fit label={field.label} selected={fields.has(field.key)} onPress={() => toggle(field.key)} />
        ))}
      </DialogActions>
      <Drop label="Sort by" value={exportSorts.find((option) => option.key === sort)?.label ?? ''}>
        {(close) =>
          exportSorts.map((option) => (
            <Pressable
              key={option.key}
              accessibilityRole="button"
              accessibilityState={{ selected: sort === option.key }}
              onPress={() => {
                setSort(option.key);
                close();
              }}
              style={[styles.option, sort === option.key && { backgroundColor: colors.surfaceRaised }]}>
              <Text style={[styles.checkText, { color: colors.text }]}>{option.label}</Text>
            </Pressable>
          ))
        }
      </Drop>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <DialogText>Headings</DialogText>
        </View>
        <Switch accessibilityLabel="Headings" value={headers} onValueChange={setHeaders} {...switchProps} />
      </View>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <DialogText>Include the maybeboard</DialogText>
        </View>
        <Switch accessibilityLabel="Include the maybeboard" value={maybeboard} onValueChange={setMaybeboard} {...switchProps} />
      </View>
      <StatusFilter entries={entries} chosen={onlyStatuses} onChange={setOnlyStatuses} hint="Only cards with a colored status are exported. None colored: every card." />
      <TextInput
        accessibilityLabel="Exported deck list"
        value={text}
        editable={false}
        multiline
        style={[
          styles.textBox,
          {
            color: colors.text,
            backgroundColor: colors.surfaceRaised,
            borderColor: colors.border,
          },
        ]}
      />
      <DialogActions>
        <DialogButton label="Close" onPress={onClose} />
        <DialogButton label="Download" icon={Download} onPress={() => void saveTextFile(deckName, text)} />
        <DialogButton
          label={copied ? 'Copied' : 'Copy'}
          kind="primary"
          onPress={async () => {
            await Clipboard.setStringAsync(text);
            setCopied(true);
          }}
        />
      </DialogActions>
    </Dialog>
  );
}

/** Whether a card passes a status filter: none chosen means every card; "Uncategorized" matches cards with no status. */
export function entryHasStatuses(entry: ListEntry, onlyStatuses: readonly string[]): boolean {
  if (onlyStatuses.length === 0) return true;
  const statuses = entry.annotation?.statuses ?? [];
  return statuses.length === 0 ? onlyStatuses.includes(uncategorizedId) : statuses.some((status) => onlyStatuses.includes(status));
}

/** The "Card statuses" drop-down shared by Export and Print: pick statuses to keep only cards that have them. */
export function StatusFilter({
  entries,
  chosen,
  onChange,
  hint,
}: {
  entries: readonly ListEntry[];
  chosen: readonly string[];
  onChange: (next: string[]) => void;
  hint: string;
}) {
  const colors = usePalette();
  const choices = useStatusChoices();
  const statusOptions = [
    ...choices([...new Set(entries.flatMap((entry) => entry.annotation?.statuses ?? []))]).filter((status) => status.id !== 'game-changer'),
    uncategorizedStatus,
  ];
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((status) => status !== id) : [...chosen, id]);
  return (
    <Drop label="Card statuses" value={chosen.length === 0 ? 'All cards' : `${chosen.length} chosen`}>
      {() => (
        <>
          <DialogText muted>{hint}</DialogText>
          {statusOptions.map((status) => {
            const on = chosen.includes(status.id);
            return (
              <Pressable
                key={status.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={status.label}
                onPress={() => toggle(status.id)}
                style={[styles.banner, { backgroundColor: on ? withAlpha(status.color, 0.4) : colors.surfaceRaised }]}>
                <View style={[styles.statusSwatch, { backgroundColor: on ? status.color : colors.border }]}>
                  <StatusIcon icon={status.icon} size={18} color={on ? status.ink : colors.textMuted} />
                </View>
                <Text numberOfLines={1} style={[styles.bannerLabel, { color: on ? colors.text : colors.textMuted }]}>
                  {status.label}
                </Text>
              </Pressable>
            );
          })}
        </>
      )}
    </Drop>
  );
}

/** A closed-by-default drop-down: its heading shows the current value, and opening it lists the choices in place. */
function Drop({ label, value, children }: { label: string; value: string; children: (close: () => void) => ReactNode }) {
  const colors = usePalette();
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={styles.drop}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={[styles.dropHead, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <Text style={[styles.checkText, { color: colors.textMuted }]}>{label}</Text>
        <Text numberOfLines={1} style={[styles.dropValue, { color: colors.text }]}>
          {value}
        </Text>
        <Chevron size={18} color={colors.textMuted} />
      </Pressable>
      {open && children(() => setOpen(false))}
    </View>
  );
}

const styles = StyleSheet.create({
  drop: { gap: spacing.sm },
  dropHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  dropValue: { flex: 1, fontSize: 15, fontWeight: '600', textAlign: 'right' },
  option: { paddingVertical: 10, paddingHorizontal: spacing.sm, borderRadius: radius.sm },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.sm },
  statusSwatch: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  bannerLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
  textBox: {
    minHeight: 180,
    maxHeight: 320,
    fontSize: 14,
    fontFamily: 'monospace',
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    textAlignVertical: 'top',
  },
  issue: { gap: 2 },
  issueText: { fontSize: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  switchText: { flex: 1, gap: spacing.xs },
  checkText: { fontSize: 15 },
});
