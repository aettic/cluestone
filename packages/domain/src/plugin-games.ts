/**
 * Reads the games the Obsidian plugin saved in a vault, for importing them
 * into the app's game history. Two kinds of note live in each deck's
 * `Games` folder (database/obsidian-plugin-model.md):
 *
 * - a game journal, `Games/YYYY-MM-DD.md`: frontmatter (date, result,
 *   opponents, and for tracked games `tracker_game_id`) and the three prompts;
 * - a tracker history, `Games/History/<game id>.md`: a JSON block with the
 *   seats (player, deck), the result and the tracker's turn-by-turn state.
 *
 * A journal and a history with the same game id are the same game. Older
 * journals written by hand have no history: they name the opponents but not
 * their decks, and for a loss not who won.
 */
import { fromPluginLifeGame } from './plugin-tracker';
import type { GameEnding, TrackerGame } from './tracker';

export interface VaultFile {
  /** The path inside the vault, such as `Cluestone/Deck/Moth-Eaten/Games/2026-11-06.md`. */
  path: string;
  text: string;
}

export interface ImportedSeat {
  player: string;
  /** The deck's name: one of your decks for your seat, a friend's deck otherwise. */
  deck?: string;
  /** Your seat. */
  self: boolean;
}

export interface ImportedGame {
  /**
   * A stable id, so importing twice doesn't duplicate a game: the tracker's
   * game id, or one made from the journal's path for a journal without one.
   */
  id: string;
  playedOn: string;
  seats: ImportedSeat[];
  /** A win for a seat, a draw, or abandoned. `loss` is a loss for you where the winner wasn't recorded. */
  ending: GameEnding | { kind: 'loss' };
  journal?: string;
  /** The tracker's state, for replay; only for games played with the plugin's tracker. */
  tracker?: TrackerGame;
  /** The files it came from, for the import report. */
  sources: string[];
}

export interface PluginGamesResult {
  games: ImportedGame[];
  /** Files that look like game notes but couldn't be read, with the reason. */
  problems: { path: string; reason: string }[];
}

const gamesFolder = /^(?:.*\/)?Deck\/([^/]+)\/Games\/(?:History\/)?[^/]+\.md$/i;

/** Splits a note into its frontmatter lines and body. */
function splitFrontmatter(text: string): { fields: Record<string, string | string[]>; body: string } {
  const normalized = text.replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(normalized);
  if (!match) return { fields: {}, body: normalized };
  const fields: Record<string, string | string[]> = {};
  let listKey: string | undefined;
  for (const line of match[1]!.split('\n')) {
    const item = /^\s+-\s*(.*)$/.exec(line);
    if (item && listKey) {
      const list = fields[listKey];
      (Array.isArray(list) ? list : (fields[listKey] = [])).push(unquote(item[1]!));
      continue;
    }
    const pair = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!pair) continue;
    listKey = pair[1]!;
    fields[listKey] = pair[2]!.trim() === '' ? [] : unquote(pair[2]!);
  }
  return { fields, body: normalized.slice(match[0].length) };
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"');
  }
  return trimmed;
}

const text = (value: string | string[] | undefined): string | undefined => (typeof value === 'string' && value ? value : undefined);
const list = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value.filter(Boolean) : value ? [value] : []);

/** `[[path/to/Name.md]]` or `[[slug|Shown name]]` as plain text: the shown name, or the file's name. */
export function plainLinks(value: string): string {
  return value.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, shown?: string) =>
    shown ?? target.split('/').pop()!.replace(/\.md$/i, ''),
  );
}

/** An opponent deck link (`[[Cluestone/Opponents/Amy/Gorma.md]]`) as its player and deck name. */
function opponentDeck(link: string): { player: string; deck: string } | undefined {
  const match = /Opponents\/([^/]+)\/([^/\]|]+?)(?:\.md)?(?:\|[^\]]*)?\]*$/i.exec(link.replace(/^\[\[/, ''));
  return match ? { player: match[1]!, deck: match[2]! } : undefined;
}

/** The journal's text, without its frontmatter, with links as plain names. Empty prompts are dropped. */
function journalText(body: string): string | undefined {
  const sections = body.split(/^#{1,3}\s+/m);
  const kept: string[] = [];
  const intro = sections.shift()?.trim();
  if (intro) kept.push(intro);
  for (const section of sections) {
    const [heading = '', ...rest] = section.split('\n');
    const content = rest.join('\n').trim();
    if (content) kept.push(`${heading.trim()}\n${content}`);
  }
  const joined = plainLinks(kept.join('\n\n')).trim();
  return joined || undefined;
}

/** A UUID-shaped id made from a string, so the same journal always gets the same id. */
export function stableId(value: string): string {
  // Four 32-bit FNV-1a hashes with different seeds, as hex.
  const parts = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x7f4a7c15].map((seed) => {
    let hash = seed >>> 0;
    for (let index = 0; index < value.length; index++) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  });
  const hex = parts.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

interface History {
  date?: string;
  result?: string;
  ownSeat: number;
  outcome: number | 'draw' | 'unfinished';
  seats: { player?: string; deck?: string }[];
  game: TrackerGame;
}

function readHistory(file: VaultFile): History | string {
  const match = /```json\n([\s\S]*?)\n```/.exec(file.text.replace(/\r\n/g, '\n'));
  if (!match) return 'No tracker data in the note.';
  let data: unknown;
  try {
    data = JSON.parse(match[1]!);
  } catch {
    return 'The tracker data is not valid JSON.';
  }
  const archive = data as Partial<Omit<History, 'game'>> & Record<string, unknown>;
  const game = fromPluginLifeGame(archive);
  if (!game) return 'The tracker data could not be read.';
  const ownSeat = archive.ownSeat;
  if (typeof ownSeat !== 'number' || ownSeat < 0 || ownSeat >= game.seatCount) return 'The note does not say which seat was yours.';
  const outcome = archive.outcome;
  if (!(outcome === 'draw' || outcome === 'unfinished' || (typeof outcome === 'number' && outcome >= 0 && outcome < game.seatCount))) {
    return 'The note does not say how the game ended.';
  }
  return {
    date: typeof archive.date === 'string' ? archive.date : undefined,
    result: typeof archive.result === 'string' ? archive.result : undefined,
    ownSeat,
    outcome,
    seats: Array.isArray(archive.seats) ? (archive.seats as History['seats']) : [],
    game,
  };
}

function datePart(value: string | undefined): string | undefined {
  const match = value ? /(\d{4}-\d{2}-\d{2})/.exec(value) : null;
  return match?.[1];
}

function endingFromResult(result: string | undefined, ownSeat: number): ImportedGame['ending'] | undefined {
  switch (result?.toLowerCase()) {
    case 'win':
      return { kind: 'win', seat: ownSeat };
    case 'loss':
      return { kind: 'loss' };
    case 'draw':
      return { kind: 'draw' };
    case 'unfinished':
    case 'abandoned':
      return { kind: 'abandon' };
    default:
      return undefined;
  }
}

/** Reads every game in a set of vault files. Files outside a deck's Games folder are ignored. */
export function readPluginGames(files: readonly VaultFile[]): PluginGamesResult {
  const problems: PluginGamesResult['problems'] = [];
  const histories = new Map<string, { deck: string; file: VaultFile; history: History }>();
  const journals: { deck: string; file: VaultFile; fields: Record<string, string | string[]>; body: string }[] = [];

  for (const file of files) {
    const match = gamesFolder.exec(file.path);
    if (!match) continue;
    const deck = match[1]!;
    if (/\/Games\/History\//i.test(file.path)) {
      const history = readHistory(file);
      if (typeof history === 'string') problems.push({ path: file.path, reason: history });
      else histories.set(file.path.split('/').pop()!.replace(/\.md$/i, ''), { deck, file, history });
    } else {
      journals.push({ deck, file, ...splitFrontmatter(file.text) });
    }
  }

  const games: ImportedGame[] = [];
  const usedHistories = new Set<string>();
  for (const journal of journals) {
    const trackerId = text(journal.fields.tracker_game_id);
    const tracked = trackerId ? histories.get(trackerId) : undefined;
    const fileDate = datePart(journal.file.path.split('/').pop());
    const playedOn = datePart(text(journal.fields.date)) ?? tracked?.history.date ?? fileDate;
    if (!playedOn) {
      problems.push({ path: journal.file.path, reason: 'The note has no date.' });
      continue;
    }
    const deckName = text(journal.fields.deck) ?? journal.deck;
    if (tracked && trackerId) {
      usedHistories.add(trackerId);
      games.push(trackedGame(trackerId, tracked, playedOn, journalText(journal.body), [journal.file.path, tracked.file.path]));
      continue;
    }
    const ending = endingFromResult(text(journal.fields.result), 0);
    if (!ending) {
      problems.push({ path: journal.file.path, reason: 'The note has no result (Win, Loss or Draw).' });
      continue;
    }
    const decks = list(journal.fields.opponent_decks).flatMap((link) => opponentDeck(link) ?? []);
    const opponents = [...new Set(list(journal.fields.opponents).map((name) => plainLinks(name)))];
    for (const deck of decks) if (!opponents.includes(deck.player)) opponents.push(deck.player);
    if (opponents.length > 5) {
      problems.push({ path: journal.file.path, reason: 'A game has at most 6 players.' });
      continue;
    }
    const seats: ImportedSeat[] = [
      { player: 'You', deck: deckName, self: true },
      ...opponents.map((player) => {
        const theirs = decks.filter((deck) => deck.player === player);
        return { player, deck: theirs.length === 1 ? theirs[0]!.deck : undefined, self: false };
      }),
    ];
    // A table of one is a note with no opponents: keep it, with an empty seat for the other player.
    if (seats.length === 1) seats.push({ player: '', self: false });
    games.push({
      id: trackerId ?? stableId(journal.file.path),
      playedOn,
      seats,
      ending,
      journal: journalText(journal.body),
      sources: [journal.file.path],
    });
  }
  // Tracked games whose journal is missing.
  for (const [id, tracked] of histories) {
    if (usedHistories.has(id)) continue;
    const playedOn = tracked.history.date ?? datePart(tracked.file.path);
    if (!playedOn) {
      problems.push({ path: tracked.file.path, reason: 'The note has no date.' });
      continue;
    }
    games.push(trackedGame(id, tracked, playedOn, undefined, [tracked.file.path]));
  }
  games.sort((a, b) => a.playedOn.localeCompare(b.playedOn) || a.id.localeCompare(b.id));
  return { games, problems };
}

function trackedGame(
  id: string,
  { deck, history }: { deck: string; history: History },
  playedOn: string,
  journal: string | undefined,
  sources: string[],
): ImportedGame {
  const { game, ownSeat, outcome } = history;
  const seats = Array.from({ length: game.seatCount }, (_, seat): ImportedSeat => {
    const saved = history.seats[seat];
    return seat === ownSeat
      ? { player: 'You', deck: saved?.deck ?? deck, self: true }
      : { player: saved?.player ?? `Player ${seat + 1}`, deck: saved?.deck, self: false };
  });
  const ending: ImportedGame['ending'] =
    typeof outcome === 'number' ? { kind: 'win', seat: outcome } : outcome === 'draw' ? { kind: 'draw' } : { kind: 'abandon' };
  return { id, playedOn, seats, ending, journal, tracker: game, sources };
}
