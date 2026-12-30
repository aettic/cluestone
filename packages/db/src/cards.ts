import { type CardPrices, type Finish, type PrintedCard, priceMaxAgeMs, asArtwork, parseArtworkId, readCommanderLegality, rememberArtist } from '@cluestone/domain';

import type { SqlDatabase } from './migrate';
import { type CardPrintingRow, type OracleCardRow, readJsonList } from './rows';

/**
 * The card cache (database/cards.md): every printing a deck uses, with its
 * Oracle facts, saved from Scryfall so decks open and count offline.
 */

/** Saves cards from Scryfall, replacing older copies of the same printings. */
export async function saveCards(db: SqlDatabase, cards: readonly PrintedCard[], now: Date = new Date()): Promise<void> {
  if (cards.length === 0) return;
  const at = now.toISOString();
  await db.transaction(async (tx) => {
    for (const card of cards) {
      await tx.runAsync(
        `INSERT INTO oracle_card (id, name, type_line, mana_cost, oracle_text, mana_value, colors, color_identity, commander_legality,
           game_changer, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, type_line = excluded.type_line, mana_cost = excluded.mana_cost,
           oracle_text = excluded.oracle_text, mana_value = excluded.mana_value, colors = excluded.colors,
           color_identity = excluded.color_identity, commander_legality = excluded.commander_legality,
           game_changer = excluded.game_changer, updated_at = excluded.updated_at`,
        [
          card.oracleId,
          card.name,
          card.typeLine ?? null,
          card.manaCost ?? null,
          card.oracleText ?? null,
          card.manaValue ?? null,
          JSON.stringify(card.colors),
          JSON.stringify(card.colorIdentity),
          card.commanderLegality ?? null,
          card.gameChanger ? 1 : 0,
          at,
        ],
      );
      await tx.runAsync(
        `INSERT INTO card_printing (id, oracle_id, set_code, set_name, collector_number, language, finishes, image_uris, art_crop, artist,
           promo_types, rarity, prices, prices_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET oracle_id = excluded.oracle_id, set_code = excluded.set_code, set_name = excluded.set_name,
           collector_number = excluded.collector_number, language = excluded.language, finishes = excluded.finishes,
           image_uris = excluded.image_uris, art_crop = excluded.art_crop, artist = excluded.artist,
           promo_types = excluded.promo_types, rarity = excluded.rarity, prices = excluded.prices,
           prices_at = excluded.prices_at, updated_at = excluded.updated_at`,
        [
          card.id,
          card.oracleId,
          card.set,
          card.setName ?? null,
          card.collectorNumber,
          card.language,
          JSON.stringify(card.finishes),
          JSON.stringify(card.images),
          card.artCrop ?? null,
          card.artist ?? null,
          JSON.stringify(card.promoTypes),
          card.rarity ?? null,
          card.prices ? JSON.stringify(card.prices) : null,
          at,
          at,
        ],
      );
    }
  });
}

type CardRow = CardPrintingRow &
  Omit<OracleCardRow, 'id' | 'updated_at' | 'colors' | 'color_identity'> & { card_colors: string | null; card_color_identity: string | null };

function readPriceJson(value: string | null): CardPrices | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null ? (parsed as CardPrices) : undefined;
  } catch {
    return undefined;
  }
}

function readImages(value: string | null): PrintedCard['images'] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((face) => typeof face === 'object' && face !== null) : [];
  } catch {
    return [];
  }
}

function toCard(row: CardRow): PrintedCard {
  const card: PrintedCard = {
    id: row.id,
    oracleId: row.oracle_id,
    name: row.name,
    typeLine: row.type_line ?? undefined,
    manaCost: row.mana_cost ?? undefined,
    manaValue: row.mana_value ?? undefined,
    oracleText: row.oracle_text ?? undefined,
    colors: readJsonList(row.card_colors),
    colorIdentity: readJsonList(row.card_color_identity),
    commanderLegality: readCommanderLegality(row.commander_legality),
    gameChanger: row.game_changer === 1,
    set: row.set_code,
    setName: row.set_name ?? undefined,
    collectorNumber: row.collector_number,
    language: row.language,
    finishes: readJsonList(row.finishes) as Finish[],
    promoTypes: readJsonList(row.promo_types),
    rarity: row.rarity ?? undefined,
    prices: readPriceJson(row.prices),
    pricesAt: row.prices_at ?? undefined,
    artist: row.artist ?? undefined,
    images: readImages(row.image_uris),
    artCrop: row.art_crop ?? undefined,
  };
  rememberArtist(card.artCrop, card.artist);
  return card;
}

/** The cached cards for these printing ids, by id. Printings not cached yet are left out. */
export async function getCards(db: SqlDatabase, printingIds: readonly string[]): Promise<Map<string, PrintedCard>> {
  const cards = new Map<string, PrintedCard>();
  // A back-face artwork id asks for the same printing, shown with its back art.
  const unique = [...new Set(printingIds.map((id) => parseArtworkId(id).printingId))];
  for (let start = 0; start < unique.length; start += 400) {
    const batch = unique.slice(start, start + 400);
    const rows = await db.getAllAsync<CardRow>(
      `SELECT card_printing.*, oracle_card.name, oracle_card.type_line, oracle_card.mana_cost, oracle_card.oracle_text,
         oracle_card.mana_value, oracle_card.colors AS card_colors, oracle_card.color_identity AS card_color_identity,
         oracle_card.commander_legality, oracle_card.game_changer
       FROM card_printing JOIN oracle_card ON oracle_card.id = card_printing.oracle_id
       WHERE card_printing.id IN (${batch.map(() => '?').join(', ')})`,
      batch,
    );
    for (const row of rows) cards.set(row.id, toCard(row));
  }
  for (const id of new Set(printingIds)) {
    const { printingId, back } = parseArtworkId(id);
    const card = cards.get(printingId);
    if (back && card) cards.set(id, asArtwork(card, true));
  }
  return cards;
}

/**
 * Printings that decks and friends' deck shortcuts use but this device hasn't cached yet. That is
 * what a device has after syncing: the account carries the deck lists, never the card data, so
 * each device fetches it from Scryfall itself. A printing saved without its images, or without
 * its rarity (cached before that was kept), counts as missing too, so it is asked for again. So do
 * printings whose prices are over a day old, since Scryfall updates prices daily.
 */
export async function missingPrintingIds(db: SqlDatabase, now: Date = new Date()): Promise<string[]> {
  const staleBefore = new Date(now.getTime() - priceMaxAgeMs).toISOString();
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM (
       SELECT printing_id AS id FROM deck_entry
       UNION SELECT REPLACE(artwork, ':back', '') FROM deck WHERE artwork IS NOT NULL
       UNION SELECT commander FROM opponent_deck WHERE commander IS NOT NULL
       UNION SELECT partner_commander FROM opponent_deck WHERE partner_commander IS NOT NULL
       UNION SELECT REPLACE(artwork, ':back', '') FROM opponent_deck WHERE artwork IS NOT NULL
     ) WHERE id NOT IN (SELECT id FROM card_printing WHERE image_uris IS NOT NULL AND image_uris <> '[]' AND art_crop IS NOT NULL AND rarity IS NOT NULL
       AND prices_at IS NOT NULL AND prices_at > ?)
     ORDER BY id`,
    [staleBefore],
  );
  return rows.map((row) => row.id);
}
