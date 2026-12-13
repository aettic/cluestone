# Lessons from the Obsidian Plugin

The [Cluestone Obsidian plugin](https://github.com/aettic/cluestone-obsidian) (v1.0.4, December 2026) is the first working build of Cluestone. It was built for local use, syncing between devices through an Obsidian vault, and getting real feedback on the data and the UI. This document records what building it taught us, and where it ended up differing from the plans in this repository.

Related documents:

* [Data model as built](../../database/obsidian-plugin-model.md): the plugin's records and how they map to the planned model.
* [Statistics as built](../stats.md): the exact rules the plugin uses for every number it shows.
* [App build plan](../app-build-plan.md): the decisions made from these lessons, and the plan for the real app. Where the design and the plugin disagreed, the decision has been written into the design documents themselves (definitions, user stories, wireframes and `database/`).

## What the plugin does today

| Area | What it does |
| --- | --- |
| Deck library | Create and edit Commander decks down to the exact printing (set, collector number, language, finish). Commanders, deck status, bracket, colors, owner, tags, cover art and notes. Gallery grouped by status and owner; archived decks hidden by default. |
| Deck editing | Scryfall search, printing browser, pasted-list import with validation, configurable text export, per-card notes, status tags and roles, a categorized maybeboard and a token list. |
| Deck insight | Mana curve, average mana value, mana pips by color, card roles (ramp, draw, removal, board wipes, recursion, protection), status counts, Commander legality and copy-limit warnings. |
| Opponents | Lightweight opponent decks grouped by owner, usable as seats at the table, optionally linked to a full deck list. |
| Tracker | 2 to 6 seats, life, commander damage per source, turn and round, extra turns, step-back rewind, dice and random player, deck picker per seat, end-of-game result and journal, replay of saved games. |
| Game journal | One Markdown note per game per deck, with prompts ("How did it go?", "What did you learn?", "Any changes needed?") plus a JSON history file for replay. |
| Playtest | Solo goldfishing: opening hand, mulligans, all zones, tapping, counters, tokens, attachments, a simulated opponent with removal and blockers, and observations. Kept separate from real game statistics. |
| Offline | Everything already saved works offline, including cached card images and roles. New Scryfall lookups need a connection. |

## Where the implementation went beyond the plan

These features were not in the design documents and were added because they proved useful while building and playing.

* **Exact printings and finishes.** The design stored only a Scryfall ID per card. In practice the deck needs the printing (for art), the finish (foil, etched), and the Oracle ID (to count copies of the same card across printings). See the data model document.
* **Card statuses and card roles as two separate kinds of tag.** The design had one "Tag" concept covering both "owned/proxy" and "ramp/removal". The plugin split them: statuses describe the physical card (owned, proxy, missing, ordered, contender, possible cut, plus custom ones), and roles describe what the card does in the deck. Roles come from Scryfall Tagger's community tags by default, and can be added to or removed per card per deck.
* **Deck status.** Work in progress, ready, and archived, plus a separate "theorycrafted" flag for decks that are not physically built.
* **Maybeboard and token lists** as side sections of a deck that never count toward the deck's size or statistics. A card keeps its notes, statuses and roles when it moves between the maybeboard and the deck.
* **Commander legality warnings.** Banned, not legal, and over the copy limit are flagged, but nothing is blocked.
* **Opponent decks.** A small record (owner, name, commander, bracket, art) for the decks you play against, so the tracker can name every seat without needing full deck lists.
* **Playtest (goldfish) mode.** A full solo battlefield. Decided: playtesting stays in Cluestone, but after the first release.
* **Game replay.** Saved games can be stepped through turn by turn after they end.
* **Home dashboard.** The home page grew from the planned "Decks and Games rows" into navigation to Decks, Opponents, Playtest and Tracker, plus recent activity and a card spotlight.

## Where the implementation fell short of the plan

These are planned features that the plugin does not have yet. Each one is a known gap, not a decision to drop it.

* **Deck revisions.** The design treats immutable revisions as the backbone of analysis: games link to the revision they were played with, and the Analysis timeline is built from them. The plugin has no revisions. Games link to the deck as it is now, so editing a deck changes the historical context of every past game.
* **Eliminations.** The design enters eliminations one at a time, greys the player out, skips their turn, and declares the last player standing the winner. The plugin has no elimination; the winner is picked from a list at the end.
* **Poison, experience and energy counters.** Only life and commander damage are tracked.
* **Rewind to an arbitrary turn with a preview.** The plugin's Rewind steps back exactly one turn and discards the turn it leaves. Review of earlier turns exists only as replay after the game ends.
* **Profiles and guest profiles.** The plugin has one implied owner (you). Other players exist only as an owner name on opponent decks, and as seat names in a game.
* **Shared game record.** The design's game has participants, each with a seat and deck. The plugin writes a game into one deck's journal from that deck's point of view. Opponent wins are inferred by reading those journals back, which only works in one direction (decided: the app uses one shared game record).
* **Structured card-level observations.** Per-card notes and free-text journals exist, but there is no structured "this card overperformed in this game" record that analysis could count.
* **The Analysis timeline.** Deck statistics exist; the timeline of revisions, games, milestones and notes does not.
* **Deck-level filters** such as by opponent, table size, starting player, or date range.

## Lessons about data

1. **Markdown is a good interchange format and a hard primary store.** Keeping decks and games editable as notes needed section-aware rewriting, backups, conflict checks, link resolution, and a careful split between printing data, list rows, card notes and side sections. The real app should store typed records with stable IDs, and keep the plugin's Markdown layout as an import and export format.
2. **Store the printing, not just the card.** Art, finish and set symbols all depend on the exact printing. Copy limits and statistics depend on the Oracle card. Both IDs are needed.
3. **Cache enough card data to work offline.** The design said to keep only a Scryfall ID and fetch the rest. The plugin stores name, type, mana cost, mana value, colors, rules text and image references with each card, because without them the deck view and stats break offline. Images are cached separately with refresh windows (7 days for card faces, 30 days for art crops) and stale copies are still shown when offline.
4. **Derive wins and losses; never store them as counters on the deck.** The plugin computes every record from saved games. This lets rules change (for example how draws count) without corrupting stored totals.
5. **Keep one game record and derive each player's view of it.** Writing the game into each deck's journal led to asymmetric, path-based inference of opponent wins. One game with seats and an outcome is simpler and works for every seat.
6. **Game dates are local calendar dates.** A game played at 11pm belongs to that day, wherever it is later viewed. Timestamps for ordering are stored separately in UTC.
7. **Snapshots at turn boundaries were enough for undo and replay.** The plugin never needed a full event log of every life tap. Whether analysis will need finer events (for example, which player damage came from) is still open.
8. **Version every saved format from the start.** Playtest and game history files carry `version: 1`, which already made migration of older notes possible.
9. **Respect Scryfall's limits.** The plugin spaces requests at least 550 ms apart, batches collection lookups at 75 cards, backs off for at least 30 seconds on HTTP 429, and only talks to Scryfall's own hosts. A multi-user app will need a shared cache or server-side proxy rather than every device calling Scryfall directly.

## Lessons about the UI

1. **The tracker's hold-for-menu center button works.** "Tap to pass the turn, hold for options" from the wireframe survived into the build. The options that turned out to be needed were Random, Settings, Players, Extra turn, Rewind, Reset and End game (the wireframe had Home, Previous Turn, Rewind, Reset, Settings).
2. **Tap for 1, hold for 10 also works**, with right-click as decrement on desktop.
3. **Recording a game must happen at the end of the tracker, not in a separate form.** The end-of-game screen with winner selection plus a short journal is the moment people will actually record results.
4. **Collections of different heights should flow in independent columns.** A grid with shared rows left big gaps under short groups in the Opponents and Playtest lists. The Decks gallery's independent column stacks became the standard. Test layouts with uneven group sizes, not one-row fixtures.
5. **Show sample size next to every rate.** Win rate is hidden until there is at least one decisive game, and game counts include draws and unfinished games so the numbers add up.
6. **Network use needs a visible switch and a plain-language privacy note.** The plugin lists exactly what is sent to Scryfall and GitHub (set symbols). The app should do the same.
7. **Keyboard, touch and screen reader support need to be designed in.** The plugin added ARIA labels and hold/press handling for every counter; it is much easier to keep that than to retrofit it.

## Lessons about process

* Before each coding session, confirm the repository root, branch, status and the actual build target. The installed vault copy and the source checkout drifted apart once and edits went to the wrong place.
* Build and lint checks from the Obsidian review process caught real issues. The app should have equivalent automated checks from day one.
