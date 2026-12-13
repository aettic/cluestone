# Open Questions: Design vs Plugin

Each item below is a place where the design documents in this repository and the Obsidian plugin disagreed. All fourteen were decided on 2026-12-13; the decision is recorded under each item. The other design documents (`database/*.md`, user stories, wireframes) still need updating to match.

## 1. Is playtesting (goldfishing) part of Cluestone?

* **Design:** README says Cluestone is not "a comprehensive rules engine" or "a digital tabletop".
* **Plugin:** Has a full solo battlefield with zones, tapping, counters, tokens, attachments and a simulated opponent that casts removal and blocks.
* **Recommendation:** Keep playtesting, but as a later, clearly separate mode, and reword the README: Cluestone is not a *multiplayer* digital tabletop and does not enforce rules. Leave it out of the first app release so the tracker, decks and analysis ship first.
* **Decision:** Yes, eventually, but not part of the first release (MVP). (Taylor, 2026-12-13)

## 2. Should commander damage change life by default?

* **Design:** Synchronization is on by default (definitions, game.md, tracking stories, wireframes).
* **Plugin:** Off by default (`syncCommanderDamage` defaults to `false`).
* **Recommendation:** On by default, as designed. It is what most tables expect, and the plugin default looks like an oversight rather than a choice.
* **Decision:** On by default, with an option to turn it off. (Taylor, 2026-12-13)

## 3. Do deck revisions stay in the first app release?

* **Design:** Immutable deck revisions, with every game linked to the revision it used. The Analysis timeline depends on them.
* **Plugin:** No revisions. Games point at the current deck.
* **Recommendation:** Yes, build revisions into the app's data model from the start, even if the revision UI comes later. Adding them after games exist means old games can never be linked to the list they were played with.
* **Decision:** Deck revisions are in the first release. (Taylor, 2026-12-13)

## 4. How does a game end?

* **Design:** Eliminations entered one at a time; eliminated players are greyed out and skipped; the last player standing wins automatically; alternate wins can be declared.
* **Plugin:** No eliminations. At the end, pick a winner, Draw, or Unfinished.
* **Recommendation:** Build the designed flow. It also gives analysis an elimination order and turn of elimination for free.
* **Decision:** No explicit eliminate action. A seat greys out automatically when its life reaches 0 or less, or when it has taken 21 or more commander damage from one source. A greyed-out seat counts as out and its turns are skipped. Elimination order is not recorded: a game has one winner and the rest lost, with no placings. If the values recover (for example a life correction), the seat un-greys. When one or no seats remain, Cluestone offers to end the game with that winner; players confirm, so a game can continue when a card keeps a player in at 0 life or less. End game from the menu also ends it. (Taylor, 2026-12-13)

## 5. What are the game outcomes called and how do they count?

* **Design:** Completed (one winner), Drawn, Abandoned, and Paused (in progress). Drawn and abandoned are excluded from statistics.
* **Plugin:** Winner seat, Draw, or Unfinished. Manual journal notes have a free-text `result`; anything other than win or loss counts as "other". Draws and unfinished games appear in the game count but not the win rate.
* **Recommendation:** Use the design's names (Abandoned rather than Unfinished), keep the plugin's display rule (count them, exclude them from rates), and import "Unfinished" as Abandoned.
* **Decision:** Go with the recommendation: Completed, Drawn, Abandoned and Paused; draws and abandoned games count as games but not in win rate; the plugin's "Unfinished" imports as Abandoned. (Taylor, 2026-12-13)

## 6. Who owns a game record?

* **Design:** A game has participants; each has a seat, a deck and optionally a profile.
* **Plugin:** Each game is written into one deck's journal from that deck's point of view. Opponent wins are inferred backwards from those journals, and only in one direction.
* **Recommendation:** One canonical game with seats and an outcome. Each deck's history, and each opponent's record, is a view of the same games.
* **Decision:** One shared game record. It belongs to every player who has an account linked to a seat in it. Players tracked only through a lightweight opponent deck do not own the game, until that opponent deck is linked to a real deck on their own account. (Taylor, 2026-12-13)

## 7. Are opponent decks the same thing as decks?

* **Design:** One Deck concept, with a "Lightweight Deck" being a deck that has no list yet. Decks belong to profiles, and guests have lightweight decks.
* **Plugin:** Two separate record types: full decks (which can have an `owner` other than you) and opponent decks (owner, name, commander, bracket, art), optionally linked to each other.
* **Recommendation:** One Deck record with an optional card list, owned by a profile, as designed. The plugin's opponent decks import as lightweight decks owned by guest profiles.
* **Decision:** Opponent decks stay as a lightweight shortcut: a friend's name plus some of their decks with artwork, so they can be seated in a couple of taps. Full deck lists owned by other people go away, because those decks will belong to the other player's own account. An opponent deck can later be linked to that real deck. (Taylor, 2026-12-13)

## 8. One kind of tag or two?

* **Design:** A single Tag concept covers both "owned, proxy, wanted" and "ramp, removal".
* **Plugin:** Card statuses (physical: owned, proxy, missing, ordered, contender, possible cut, custom) and card roles (function: ramp, draw, removal, board wipe, recursion, protection, custom) are separate, and roles come from Scryfall Tagger by default. Deck tags are a third, separate list.
* **Recommendation:** Adopt the plugin's split. Statuses and roles answer different questions and the plugin's stats depend on the difference.
* **Decision:** Two kinds, as in the plugin: card statuses (the six built-in ones: owned, proxy, missing, ordered, contender, possible cut) and card roles (ramp, removal and so on). Players can create custom ones of both. (Taylor, 2026-12-13)

## 9. Which counters does the tracker support?

* **Design:** Life, commander damage, poison, experience and energy.
* **Plugin:** Life and commander damage only.
* **Recommendation:** Keep the design's list, but hide poison, experience and energy until a player turns them on for that seat, so the default view stays minimal.
* **Decision:** First release tracks life and commander damage only. More trackable values later, beyond the design's list. (Taylor, 2026-12-13)

## 10. Previous Turn and Rewind: one action or two?

* **Design:** Previous Turn is an undo; Rewind lets players review any earlier turn or round before restoring it.
* **Plugin:** One Rewind action that steps back one turn and discards the snapshot it leaves. Full review exists only as replay after the game.
* **Recommendation:** Keep both as designed. The plugin's replay view is most of the way to the designed Rewind preview.
* **Decision:** Keep both Previous Turn and Rewind. (Taylor, 2026-12-13)

## 11. How are player colors chosen?

* **Design:** Random from a predefined palette, with a custom color picker (sliders, picker, hex) and optional deck art per section.
* **Plugin:** Six fixed colors (red, orange, yellow, green, blue, purple), swapped between seats.
* **Recommendation:** Keep the fixed palette as the default set and add custom colors later. Deck art backgrounds are worth prioritizing over custom hex colors.
* **Decision:** Fixed palette for now; custom colors later. (Taylor, 2026-12-13)

## 12. How is the starting player chosen?

* **Design:** Manually, or with Random Starting Player.
* **Plugin:** Always random when a game starts.
* **Recommendation:** Random by default with a manual override before the first turn.
* **Decision:** Random by default. Players can also mark any seat as the active player at any time without changing the turn count. (Taylor, 2026-12-13)

## 13. Which platforms are in scope?

* **Design:** README and ADR-001 list web, Android, iPhone and iPad.
* **Current goal:** An App Store app for iPhone and iPad, plus a web app. Android is not mentioned.
* **Recommendation:** Keep Android as a later target rather than removing it. If the app stays on React Native and Expo, Android costs little extra once iOS and web work.
* **Decision:** Web, iPhone and iPad for now. Android someday. (Taylor, 2026-12-13)

## 14. Where do per-card notes live?

* **Design:** A note belongs to a card in a deck (`database/notes.md`), and the definition says the historical scope of a note should always be identifiable.
* **Plugin:** Each card in a deck has one note file with free text. It is not tied to a date, game or revision.
* **Recommendation:** Notes on a card in a deck, each with a date and optionally a game, so they can appear on the Analysis timeline. Import the plugin's single note as one dated note.
* **Decision:** Keep the plugin's approach (one free-text note per card in a deck) for now; revisit later. (Taylor, 2026-12-13)
