# Data Model as Built in the Obsidian Plugin

This records what the [Obsidian plugin](https://github.com/aettic/cluestone-obsidian) actually stores (v1.0.4), and how each record maps to the model planned in this folder. It is a reference for building the app's schema and its importer. The model planned for the app is in `decks.md`, `cards.md`, `game.md`, `player.md` and `notes.md`.

## Storage layout in the vault

```
Cluestone/
  Deck/<deck name>/
    Decklist.md                deck properties + "## Cards" list of links
    Cards/<card>.md            one note per card: printing data, statuses, roles, notes
    Tokens/Tokens.md + Cards/  token side list
    Maybeboard/Maybeboard.md + Cards/
    Games/YYYY-MM-DD.md        game journal (one per game, from this deck's view)
    Games/History/<game id>.md JSON tracker history for replay
    Goldfish/<timestamp> <rev>.md  playtest session with JSON saved position
  Opponents/<owner>/<name>.md  lightweight opponent deck
  Assets/Images/...            cached card faces, art crops, set symbols
  Assets/Card roles.json       cached Scryfall Tagger roles
```

The deck's name comes from its folder, and records point to each other by file path. The app should give every record a stable ID instead, and keep the original path only as import metadata.

## Records

### Deck

| Field | Type | Notes |
| --- | --- | --- |
| name | string | From the folder name. |
| cards, tokens, maybeboard | DeckCard[] | Three sections. Only `cards` counts toward size and stats. |
| commander flag | per DeckCard | Commanders are rows marked `*C*`, not a deck field. Supports partners and backgrounds naturally. |
| status | `wip`, `ready`, `archived` | New. |
| theorycrafting | boolean | New. The deck is not physically built. |
| owner | string | New. Empty means you. |
| opponent_deck | link | Links a full list to an opponent deck record. |
| bracket | string "1" to "5" | |
| color_identity | WUBRG list | Derived from commanders when known; frontmatter is a fallback. |
| tags | string[] | Deck tags (for example "Artifacts", "Tokens"). |
| artwork | image reference | Cover art. |
| overview, primer, notes | Markdown | Free text sections. |
| maybeboard_categories, maybeboard_assignments | string[], map | Maybeboard grouping. |

**Compared with `decks.md`:** the original plan's `cards_list: string[]` had no quantity, finish or section, and `commander` was a single card. The plan's stored `wins`, `losses` and `version` counters do not exist; records are computed from games and there are no revisions yet (the app adds them).

### DeckCard (a card's membership in a deck)

| Field | Type | Notes |
| --- | --- | --- |
| printing | Printing | The exact printing. |
| quantity | number | |
| finish | `nonfoil`, `foil`, `etched` | |
| commander | boolean | |
| statuses | string[] | Physical status: owned, proxy, missing, ordered, contender, possible-cut, or a custom status. |
| customRoles, excludedRoles | string[] | Adjustments to the default Scryfall Tagger roles for this card in this deck. |
| note | Markdown | Free-text card note for this deck. |

This is the plan's "Deck Entry". Statuses, roles and notes belong to the card *in this deck*, so the same card can be owned in one deck and proxied in another.

### Printing (cached card data)

Required: `id` (Scryfall printing ID), `name`, `set`, `setName`, `number` (string; can have leading zeros or letters), `language`, `finishes`, `images`, `printsUrl`.
Optional: `oracleId`, `type`, `manaCost`, `manaValue`, `colors`, `colorIdentity`, `cardText`, `powerToughness`, `artist`, `thumbnail`, `artCrop`, `gameChanger`, `commanderLegality`, `promoTypes`, `tokenIds`.

**Compared with `cards.md`:** the original plan stored `scryfall_id`, `name`, `set` and `collector_number` and fetched everything else. The plugin found it needs `oracleId` (copy limits across printings), mana value and cost, type and colors (stats and filters), and legality, stored locally so decks work offline. In the app this belongs in a card cache shared by all decks rather than copied into each deck.

### Custom card status

`{ id: "custom-…", label, icon, color (hex) }`, stored in settings.

### Opponent deck

`owner`, `name`, `commander`, `bracket`, `artwork`, `colorIdentity`, commander `manaCost`, `manaValue`, `cardText`, `commanderPromoTypes`. Close to the plan's Lightweight Deck owned by a Guest Profile.

### Game

The plugin stores a game as a journal note in one deck's folder:

| Field | Notes |
| --- | --- |
| date | Local calendar date, `YYYY-MM-DD`. |
| deck | The deck whose journal this is. |
| result | `Win`, `Loss`, `Draw`, `Unfinished` (or free text in manual notes). |
| opponents | Seat names. |
| opponent_decks | Links to the other seats' decks. |
| winner_deck | Link to the winning deck when it was not yours. |
| tracker_history, tracker_game_id | Link and ID of the JSON history. |
| body | Answers to "How did it go?", "What did you learn?", "Any changes needed?" |

The JSON history holds `ownSeat`, the seats (`player`, `deck`, `path`, final `life`), and the full tracker state below.

**Compared with `game.md`:** the original plan's game has participants with seats and an outcome shared by everyone. The plugin's game is seen from one deck. The app uses one shared game record.

### Tracker state (`LifeGame`)

| Field | Notes |
| --- | --- |
| startingPlayer, player | Seat indexes (0-based). |
| turn, round | Turn counts every turn including extra turns. Round increments when play returns to the starting player. |
| life | number per seat. |
| damage | Matrix `damage[receivingSeat][sourceSeat]`. One commander source per seat, so a partner pair counts as one source. |
| colors | One of red, orange, yellow, green, blue, purple per seat. |
| history | Map from turn number to a snapshot `{ round, player, life, damage }`, taken at each turn boundary. |

Settings: `startingLife` (default 40), `syncCommanderDamage` (default false; the app defaults to true).

Gaps against the plan: no elimination state, no poison/experience/energy counters, no per-commander tracking for partner pairs.

### Playtest session

`GoldfishSession`: `version: 1`, deck name, the printings used, zones (library, hand, command, battlefield, graveyard, exile) with per-card state (tapped, face down, counters, attachments, position), mulligans, phase, the playtest's own life state, simulated opponent state, chips, an action log, and a revision string to stop two windows overwriting each other. Playtests never count toward game statistics.

## Suggested shape for the app

Based on the plugin, the app's schema would need roughly these tables. This is a starting point for the build plan, not a decision.

* `profile` (you, friends, guests)
* `oracle_card` and `card_printing` (a shared, refreshable card cache)
* `deck` (owner profile, status, theorycrafted, bracket, art, tags; a lightweight deck simply has no revisions with cards)
* `deck_revision` (immutable) and `deck_entry` (revision, printing, quantity, finish, section, commander)
* `deck_card_annotation` (statuses, role edits, per deck and Oracle card, so they survive printing swaps and revisions)
* `note` (subject, date, optional game, text)
* `game` (date, started/ended times, outcome, winner seat, settings) and `game_seat` (seat, profile, deck, deck revision, color)
* `game_snapshot` (turn, round, active seat, life, counters, commander damage)
* `playtest_session` (later)
* `custom_status`, `custom_role`, preferences

Keep the plugin's Markdown layout as an import and export format, so existing vault data can move into the app and back out.
