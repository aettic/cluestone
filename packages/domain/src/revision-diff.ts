/** A card in a deck revision, by what identifies it across printings. */
export interface DiffCard {
  /** The Oracle card, so a new printing of the same card isn't a change. */
  key: string;
  name: string;
  quantity: number;
}

export interface RevisionDiff {
  /** In the second list but not the first. */
  added: DiffCard[];
  /** In the first list but not the second. */
  removed: DiffCard[];
  /** In both, with a different number of copies. */
  changed: { key: string; name: string; from: number; to: number }[];
  /** Copies in both lists, unchanged, counted by card. */
  unchanged: number;
}

function merge(cards: readonly DiffCard[]): Map<string, DiffCard> {
  const merged = new Map<string, DiffCard>();
  for (const card of cards) {
    const have = merged.get(card.key);
    merged.set(card.key, have ? { ...have, quantity: have.quantity + card.quantity } : { ...card });
  }
  return merged;
}

/** What changed going from one card list to another, by name within each group. */
export function diffRevisions(from: readonly DiffCard[], to: readonly DiffCard[]): RevisionDiff {
  const before = merge(from);
  const after = merge(to);
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const added: DiffCard[] = [];
  const removed: DiffCard[] = [];
  const changed: RevisionDiff['changed'] = [];
  let unchanged = 0;
  for (const [key, card] of after) {
    const old = before.get(key);
    if (!old) added.push(card);
    else if (old.quantity !== card.quantity) changed.push({ key, name: card.name, from: old.quantity, to: card.quantity });
    else unchanged += 1;
  }
  for (const [key, card] of before) if (!after.has(key)) removed.push(card);
  return { added: added.sort(byName), removed: removed.sort(byName), changed: changed.sort(byName), unchanged };
}
