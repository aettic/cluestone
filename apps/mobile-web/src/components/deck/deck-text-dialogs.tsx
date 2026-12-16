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
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import type { ListEntry } from '@/data/deck-list';
import { scryfall } from '@/data/scryfall';
import { radius, spacing } from '@/theme/colors';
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
export function ExportDialog({ entries, onClose }: { entries: readonly ListEntry[]; onClose: () => void }) {
  const colors = usePalette();
  const [fields, setFields] = useState<Set<ExportField>>(() => new Set(['quantity', 'set', 'number', 'finish']));
  const [sort, setSort] = useState<ExportSort>('section');
  const [headers, setHeaders] = useState(true);
  const [copied, setCopied] = useState(false);
  const text = exportDeckText(
    entries.flatMap((entry) =>
      entry.card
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

  return (
    <Dialog title="Export as text" onClose={onClose}>
      <DialogActions>
        {exportFields.map((field) => (
          <DialogButton key={field.key} label={field.label} selected={fields.has(field.key)} onPress={() => toggle(field.key)} />
        ))}
      </DialogActions>
      <DialogText muted>Sort by</DialogText>
      <DialogActions>
        {exportSorts.map((option) => (
          <DialogButton key={option.key} label={option.label} selected={sort === option.key} onPress={() => setSort(option.key)} />
        ))}
      </DialogActions>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <DialogText>Group headers</DialogText>
        </View>
        <Switch
          accessibilityLabel="Group headers"
          value={headers}
          onValueChange={setHeaders}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
          {...{ activeThumbColor: '#fff' }}
        />
      </View>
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

const styles = StyleSheet.create({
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
});
