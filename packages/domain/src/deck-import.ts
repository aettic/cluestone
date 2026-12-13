/**
 * Reading a pasted deck list. Started from the plugin's deck-import.ts, which
 * needed set and collector number on every line; the app also accepts plain
 * names and the lists other deck sites export, so a deck comes in from
 * anywhere in one paste.
 *
 * Accepted lines (quantity optional, "x" optional):
 *   1x Sol Ring (c21) 263 *F*     plugin and Moxfield, with finish marker (*F* foil, *E* etched)
 *   1 Sol Ring (C21) 263          Arena and Archidekt
 *   1 Sol Ring                    any site, by name
 *   Sol Ring                      one copy
 * Any line can end with Archidekt-style extras, in either order:
 *   [Ramp, Protection]            categories, which become card roles; new ones are made on import
 *   ^Owned,#388456^               labels (name, color), which become card statuses
 * The categories Commander, Maybeboard and Sideboard place the card instead,
 * and {top}, {noDeck} and similar flags inside a category are ignored.
 * Section headers on their own line switch where cards go: Commander,
 * Deck/Mainboard, Maybeboard/Sideboard/Considering, Tokens, with or without
 * "//", "#" or a trailing ":" or count.
 */
import type { DeckSection, Finish } from './cards';

export interface ImportLine {
  line: number;
  text: string;
}

export interface ImportRow extends ImportLine {
  name: string;
  quantity: number;
  set?: string;
  collectorNumber?: string;
  finish: Finish;
  section: DeckSection;
  commander: boolean;
  /** Category labels from [brackets], as written. */
  roles: string[];
  /** Label names from ^carets^, as written. */
  statuses: string[];
}

export interface ImportIssue extends ImportLine {
  message: string;
}

type Header = { section: DeckSection; commander: boolean };

const headers: [RegExp, Header][] = [
  [/^commanders?$/, { section: 'main', commander: true }],
  [
    /^(deck|main|mainboard|main deck|companion|creatures?|lands?|artifacts?|enchantments?|instants?|sorcer(y|ies)|planeswalkers?|battles?|other)$/,
    { section: 'main', commander: false },
  ],
  [/^(maybe|maybeboard|sideboard|considering|side)$/, { section: 'maybeboard', commander: false }],
  [/^tokens?$/, { section: 'tokens', commander: false }],
];

function readHeader(text: string): Header | undefined {
  const label = text
    .replace(/^(\/\/|#+)\s*/, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .replace(/\s*:\s*\d*\s*$/, '')
    .trim()
    .toLowerCase();
  return headers.find(([pattern]) => pattern.test(label))?.[1];
}

export function normalizedName(name: string): string {
  return name.normalize('NFC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
}

/** The categories that say where a card goes rather than what it does. */
const placeCategories: [RegExp, Header][] = [
  [/^commanders?$/i, { section: 'main', commander: true }],
  [/^(maybe|maybeboard|sideboard|considering)$/i, { section: 'maybeboard', commander: false }],
  [/^tokens?$/i, { section: 'tokens', commander: false }],
];

/** Takes [categories] and ^labels^ off the end of a line, in either order. */
function readExtras(entry: string): { rest: string; categories: string[]; labels: string[] } {
  const categories: string[] = [];
  const labels: string[] = [];
  let rest = entry;
  for (;;) {
    const label = /\s*\^([^^]*)\^\s*$/.exec(rest);
    if (label) {
      const name = label[1]!.split(',')[0]!.trim();
      if (name) labels.unshift(name);
      rest = rest.slice(0, label.index);
      continue;
    }
    const category = /\s*\[([^\[\]]*)\]\s*$/.exec(rest);
    if (category) {
      categories.unshift(
        ...category[1]!
          .split(',')
          .map((item) => item.replace(/\{[^}]*\}/g, '').trim())
          .filter(Boolean),
      );
      rest = rest.slice(0, category.index);
      continue;
    }
    return { rest, categories, labels };
  }
}

export function parseDeckList(text: string): { rows: ImportRow[]; issues: ImportIssue[] } {
  const rows: ImportRow[] = [];
  const issues: ImportIssue[] = [];
  let place: Header = { section: 'main', commander: false };
  for (const [index, raw] of text.split(/\r\n?|\n/).entries()) {
    // Markdown hard breaks and escaped foil markers come along when copying from notes.
    const source = raw.trim();
    const entry = source.replace(/\\$/, '').trimEnd().replace(/\\\*/g, '*');
    if (!entry) continue;
    const line = index + 1;

    const startsWithCount = /^\d+x?\s/i.test(entry);
    const header = startsWithCount ? undefined : readHeader(entry);
    if (header) {
      place = header;
      continue;
    }
    // Comments and other site notes.
    if (/^(\/\/|#)/.test(entry)) continue;

    const extras = readExtras(entry);
    const match = /^(?:(\d+)x?\s+)?(.+?)(?:\s+\(([a-z0-9]{2,8})\)(?:\s+([^\s*]+))?)?(?:\s+\*([FE])\*)?$/i.exec(extras.rest);
    const quantity = match?.[1] === undefined ? 1 : Number(match[1]);
    const name = match?.[2]?.trim();
    if (!match || !name || !Number.isSafeInteger(quantity) || quantity < 1) {
      issues.push({ line, text: source, message: 'Expected a quantity and a card name, like “1 Sol Ring”.' });
      continue;
    }
    const marker = match[5]?.toUpperCase();
    rows.push({
      line,
      text: source,
      name,
      quantity,
      set: match[3]?.toLowerCase(),
      collectorNumber: match[3] ? match[4] : undefined,
      finish: marker === 'E' ? 'etched' : marker === 'F' ? 'foil' : 'nonfoil',
      ...(extras.categories.map((category) => placeCategories.find(([pattern]) => pattern.test(category))?.[1]).find(Boolean) ?? place),
      roles: extras.categories.filter((category) => !placeCategories.some(([pattern]) => pattern.test(category))),
      statuses: extras.labels,
    });
  }
  return { rows, issues };
}
