# Cluestone Definitions

This glossary establishes consistent language for Cluestone's product planning, user stories, data modeling, and interface design. It describes domain concepts rather than database tables or implementation details. When another document uses one of these terms, it should use the meaning given here.

## Product Terms

### Cluestone

A local-first companion application for Magic: The Gathering's Commander format. It connects deck management, in-game tracking, game history, and analysis.

### Local First

An approach in which core features and user data remain available on the current device without an internet connection. Online services may enhance, back up, or synchronize the experience but are not required for ordinary play.

### Tracker

The in-game interface used to manage the current game state, including life totals, commander damage, counters, turns, which players and decks are involved, eliminations, and the game result.

### Analysis

The part of Cluestone that turns recorded deck, revision, card, and game data into summaries or insights. Analysis should distinguish recorded facts from estimates or recommendations.

### Game History

The collection of saved completed, in-progress, drawn, and abandoned games. It preserves what occurred and which decks or deck revisions participated.

## People and Identity

### Profile

A reusable identity for a person in Cluestone. A profile can have a display name, visual preferences, and associated decks. A profile may participate in many games.

### Player

A person playing Commander. In general product language this may refer to the human being; in data-modeling discussions, use **Profile** or **Game Participant** when that distinction matters.

### Guest Profile

A lightweight local profile for someone who does not have a Cluestone account, usually a friend at the player's table. A guest has a name and can have opponent decks, so they can be seated in a couple of taps. A guest does not own game records; if they later create an account, their opponent decks can be linked to real decks they own.

### Game Participant

One player's presence in one specific game. A game participant has a seat, game-state values, and a selected deck, and may optionally be linked to a reusable profile.

### Starting Player

The game participant who takes the first turn in the first round. Chosen at random by default; players can change it manually.

### Active Player

The game participant whose turn is currently being tracked. Players can make any participant the active player at any time without changing the turn or round count.

### Eliminated Player

A participant who is out of the game. Cluestone treats a participant as out automatically when their life is 0 or less, or when they have received 21 or more commander damage from a single commander. Their tracker zone is greyed out and their turns are skipped, but they remain visible and in the game record. If a correction brings their values back, they are back in. There is no separate "eliminate" action, and the order in which players go out is not recorded.

### Winner

The single participant who wins a completed game. When one or no participants remain in, Cluestone offers to end the game with that winner; players confirm, so a game can continue when an effect keeps a player in. Players can also end the game and choose the winner directly, for example for an alternate win condition. Every other participant lost; there is no second or third place.

## Decks and Cards

### Deck

The continuing identity of a Commander deck across time. A deck belongs to a profile and has at least a name. It may also have one or more commanders, artwork, notes, tags, and a complete card list.

### Lightweight Deck

See **Opponent Deck**.

### Deck List

The cards and quantities that make up a deck at a particular point in time.

### Deck Revision

An immutable historical version of a deck list and any versioned deck properties. Games should be associated with the revision that was used when the game was played so later edits do not change historical context.

Every revision is shown to the player, so one is only made when it means something:

* a new deck starts with its first revision;
* the first change to the cards, their counts or the commanders after a game was played with the current revision;
* the player reverts the deck to an earlier revision.

Another printing or finish, tokens, the maybeboard and deck settings such as its status never make a revision. Undoing all of a new revision's changes removes it again, unless it has been played or has a note.

The player has two ways back. Reverting brings an earlier list back as a new revision and keeps everything in between, with its notes. Deleting removes a revision for good, and is only possible when no game was played with it. The other revisions keep their numbers.

### Deck Entry

A card and its quantity within a particular deck revision. A deck entry may also hold deck-specific information such as tags or ownership status if those properties are intended to vary by revision.

### Commander

A card designated as the leader of a Commander deck. A deck may have more than one commander when allowed by the rules, such as with Partner or a Background.

### Color Identity

The Commander-format color classification of a card or deck, conventionally represented with the codes W, U, B, R, and G. Colorless may be represented as C where appropriate.

### Card

A Magic card as players generally understand it, independent of a particular physical copy. When exact identity matters, use **Oracle Card** or **Card Printing**.

### Oracle Card

Scryfall's shared identity for printings that represent the same underlying Magic card and Oracle rules object. It is identified by a Scryfall `oracle_id`.

### Card Printing

A specific printed version of a card, identified by a Scryfall `id` and typically associated with a set and collector number. Artwork and card images belong to a printing.

### Card Cache

Card data temporarily stored by Cluestone so deck lists and images can remain usable and load quickly without repeatedly requesting the same information from Scryfall.

### Finish

The physical treatment of a card printing: nonfoil, foil, or etched. A deck entry records which finish the player uses, because a printing may be available in several.

### Card Status

A label describing the physical card a player has for a deck entry. The built-in statuses are owned, proxy, missing, ordered, contender, and possible cut, and players can create custom ones. Statuses do not describe what the card does.

### Card Role

A label describing what a card does in a deck, such as ramp, draw, removal, board wipe, recursion, or protection. Default roles come from Scryfall Tagger's community tags and can be removed or supplemented per card in each deck. Players can create custom roles.

### Game Changer

A card on the official Commander Game Changers list, as reported by Scryfall. Shown alongside card statuses and relevant to bracket level.

### Deck Status

Where a deck stands in the player's library: work in progress, ready, or archived. Archived decks are hidden by default.

### Theorycrafted Deck

A deck that exists as a list but has not been physically built.

### Maybeboard

A side list of candidate cards kept with a deck. Maybeboard cards do not count toward the deck's size, legality or statistics, and keep their notes, statuses and roles when moved into or out of the deck.

### Token List

A side list of the tokens and game aids (such as the Monarch) a deck can create, kept so they are easy to find at the table. Token lists do not count toward the deck's size or statistics.

### Opponent Deck

A lightweight deck belonging to a friend or other player, recorded with just enough detail to seat them quickly: the owner's name, deck name, commander, bracket, and artwork. It has no card list. Full deck lists always belong to the account of the player who owns them; an opponent deck can be linked to such a deck if its owner has an account.

### Playtest

A solo practice session ("goldfishing") with one deck, used to test opening hands and early turns. Playtests are kept separately from games and never contribute to performance statistics. Planned for after the first release.

### Game Journal

The player's written reflection on a game, recorded when the game ends: how it went, what they learned, and whether the deck needs changes.

### Tag

A user-assigned label on a deck, used to organize or describe it, such as Artifacts or Tokens. Cards in a deck are labeled with **Card Statuses** and **Card Roles** instead, which are separate because they answer different questions.

### Note

User-entered text that records an observation about a deck, card within a deck, deck revision, or game. For now, each card in a deck has a single free-text note, as in the Obsidian plugin; dating notes so they can appear on the Analysis timeline will be revisited later.

### Bracket Level

A stated estimate or classification of a deck's expected play environment or power under the Commander bracket system. Because definitions may change, its source and date may need to be preserved.

## Games and Turn Structure

### Game

A single Commander match involving two or more game participants. It begins after participants and decks are selected and ends as completed, drawn, or abandoned. There is one shared record per game, owned by every participant who has a Cluestone account linked to their seat. Participants tracked only through a guest profile or opponent deck do not own it.

### Game State

The complete set of values Cluestone currently tracks for an in-progress game, including the active player, turn position, life totals, commander damage, counters, and participant status.

### Starting Life

The life total assigned to each participant when a game begins. The default for an ordinary Commander game is 40, but users may select a different starting life value.

### Turn

One participant's tracked turn. An extra turn is a distinct turn even when the same participant takes multiple consecutive turns.

### Turn Order

The ordered sequence in which participants normally become the active player. Eliminated participants are skipped without being removed from the game record. Turns typically progress in clockwise fashion. The tracker numbers seats in turn order: Seat 1 is the device owner's, on the near side of the screen (its left end with up to four players, its middle with five or six), and the numbers go up clockwise from there.

### Round

A tracker-level grouping representing one expected pass through the current turn order. Extra turns and eliminated players may cause a round to contain something other than exactly one turn for every original participant. A round begins with the starting player and ends after the turn of the player immediately counterclockwise from them.

### Extra Turn

An additional turn taken by a participant before normal turn order resumes. It does not automatically advance the active player to the next seat.

### Life Total

A participant's current life. Life may fall below zero because the tracker records the entered value rather than acting as a comprehensive rules engine. Sometimes game actions and card effects can cause a player to have a life total less than zero without losing the game (such as Platinum Angel).

### Counter

A numeric player-state value tracked in addition to life, such as poison counters, experience counters, and energy counters. This is distinct from a counter placed on a permanent in the game, which Cluestone does not currently track. The first release tracks only life and commander damage; counters, and other trackable values beyond the ones listed here, come later.

### Poison Counter

A counter received by a participant that may cause that participant to lose under the rules of the game.

### Experience Counter

A player-specific counter which is tracked for the purposes of resolving certain card effects, such as Azlask, the Swelling Scourge.

### Energy Counter

A non-mana resource type which is accrued by card effects and can be spent for various card abilities.

### Commander Damage

Combat damage a participant has received from a particular opposing commander over the course of a game. It begins at zero and is tracked separately for each commander source. Receiving 21 commander damage from any single commander causes that participant to lose.

### Commander-Damage Synchronization

A tracker setting, enabled by default, that applies commander-damage adjustments to life as well. Increasing commander damage reduces life by the same amount and vice-versa; correcting commander damage applies the corresponding life correction. When disabled, the values are managed independently.

### Elimination

A participant going out of the game. Cluestone detects it from life (0 or less) and commander damage (21 or more from one commander); see **Eliminated Player**.

### Concession

A participant voluntarily leaving and losing the game.

### Alternate Win Condition

A card or game effect that causes a participant to win without first eliminating every opponent. Cluestone allows the table to declare that participant the winner directly.

### Completed Game

A game that ended with exactly one winner. Completed games contribute to applicable performance statistics.

### Drawn Game

A game that ended without a winner and was intentionally recorded as a draw. Drawn games count toward games played but are excluded from win rate and other performance statistics.

### Abandoned Game

A game that stopped without a result and will not be resumed. Abandoned games count toward games played but are excluded from win rate and other performance statistics. Games recorded as "Unfinished" in the Obsidian plugin import as abandoned.

### Paused Game

An in-progress game saved with the intention of resuming it later. It has not yet produced a result.

## History and Corrections

### Tracked Value

Any piece of game state recorded by Cluestone, such as life, poison, commander damage, active player, or elimination status. Physical game actions not entered into Cluestone are not tracked values.

### Game Event

A recorded change to game state, such as adjusting life, passing the turn, or eliminating a participant. Events may be used to support history, recovery, and analysis.

### Snapshot

The tracked game state as it existed at a particular point, commonly at a turn boundary. A snapshot can be displayed or restored during rewind.

### Previous Turn

An undo-style action that returns to the preceding turn, restores its active player and turn position, and restores all tracked values to their state at that point.

### Rewind

An action that lets players review an earlier turn or round and restore its tracked state. Rewind helps correct entered values after a missed effect or rules mistake; it does not reconstruct physical actions that Cluestone did not record.

### Life Adjustment

A change to a player’s tracked life total. Consecutive inputs may be grouped temporarily to show the net adjustment, such as −17, regardless of how many taps or holds were used. A life adjustment records the change in the tracked total but does not attempt to identify individual damage, life-loss, or life-gain events.

## Data and Integration

### Scryfall

An external Magic card-data service used by Cluestone to identify cards and retrieve card details and images. Scryfall data supplements Cluestone's own deck and gameplay data.

### Import

Creating or updating a Cluestone deck list from data produced elsewhere, such as a plain-text list or another deck-building service.

### Export

Producing deck or game data in a form that can be used outside Cluestone.

### Synchronization

The process of reconciling Cluestone data between a local device and an online service or another device. Synchronization is an enhancement to, rather than a prerequisite for, core local use.

### Reference ID

An identifier used to associate one Cluestone record with another. Documents should name the specific identifier when possible, such as `deck_id`, `profile_id`, Scryfall `id`, or Scryfall `oracle_id`, rather than relying on the generic term.

### Performance Statistics

Calculated summaries based on eligible completed games, such as games played, wins, losses, and win rate. Drawn and abandoned games are excluded unless a future decision changes that policy.

### Card-Level Performance

Evidence about how a card performs within a particular deck or revision. It must be based on explicitly recorded observations or events and should not be inferred solely from a card's presence in a winning or losing deck.