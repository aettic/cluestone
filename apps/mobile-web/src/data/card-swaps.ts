import { type SqlDatabase, readSetting, writeSetting } from '@cluestone/db';
import { type SwapChoice, chooseSwap } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';

/** What the player said about a revision's swaps, kept with the settings so it syncs without a table of its own. */
const swapsKey = (revisionId: string) => `revision-swaps:${revisionId}`;

const read = (db: SqlDatabase, revisionId: string) => readSetting<SwapChoice[]>(db, swapsKey(revisionId), []);

/** The player's choices for the swaps made in these revisions, in the order given. */
export async function loadSwapChoices(db: SqlDatabase, revisionIds: readonly string[]): Promise<SwapChoice[]> {
  return (await Promise.all(revisionIds.map((id) => read(db, id)))).flat();
}

/** Saves which card replaced another in a revision (null: none did). `was` is the pair it corrects. */
export async function saveSwapChoice(
  db: SqlDatabase,
  revisionId: string,
  choice: SwapChoice,
  copies: { out: number; in: number },
  was?: SwapChoice,
): Promise<void> {
  await writeSetting(db, swapsKey(revisionId), chooseSwap(await read(db, revisionId), choice, copies, was), randomUUID);
}

/** Forgets a choice, so the pair is guessed again. */
export async function forgetSwapChoice(db: SqlDatabase, revisionIds: readonly string[], choice: SwapChoice): Promise<void> {
  for (const id of revisionIds) {
    const choices = await read(db, id);
    const kept = choices.filter((older) => older.out !== choice.out || older.in !== choice.in);
    if (kept.length < choices.length) await writeSetting(db, swapsKey(id), kept, randomUUID);
  }
}
