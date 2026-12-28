# Statistics

This is the reference for how Cluestone computes every number it shows. It starts from the rules the [Obsidian plugin](https://github.com/aettic/cluestone-obsidian) uses today (v1.0.4), so the app can reproduce them exactly and any change is deliberate. Where the app deliberately differs from the plugin, the rule says so.

## Deck statistics

### Card counts

* The main count is the sum of quantities in the deck section, **including commanders**.
* Tokens and maybeboard are counted separately and never affect the main count or any other statistic.
* Category headers in the deck view sum quantities within each group.

### Mana curve

* Lands are excluded. A card is a land when the main type of its first face is Land.
* Each non-land copy goes in bucket `floor(mana value)`, capped at 8 (shown as "8+").
* Copies with no known mana value or cost are reported as "missing" rather than guessed.

### Average mana value

* `sum(quantity × mana value) / sum(quantity)` over non-land cards with a known mana value, shown to two decimals.
* Not shown when there are no such cards.
* Commanders are included, here and in the mana curve and other deck statistics. (Decided 2026-12-13.)

### Mana pips (color requirements)

* For each `{…}` symbol in a mana cost, every color letter in it (W, U, B, R, G, C) counts once per copy. So `{W/U}` adds one white and one blue pip; generic numbers and X add nothing.
* Each color's share is its pips divided by all pips.
* Filtering is done from the mana color bars and their labels. Colorless (`{C}`) is a pip like any color; generic costs such as `{3}` are not colorless pips.
* A card whose cost includes explicit colorless mana (`{C}`, as on many Eldrazi or Invisible Rainbows-style costs) appears only with no filter or when the filter includes colorless. (Decided 2026-12-13; a change from the plugin, which shows those cards under every color.)
* Cards with only generic mana (for example `{3}`) still match any color filter, as in the plugin. Filtering may be revisited later.

### Mana production (app rule)

The deck page's Production bar counts, for each color and colorless, how many copies in the main section can make that mana. A card can make a color if its front face has that basic land type (Plains, Island, Swamp, Mountain, Forest, Wastes) or its rules text says "Add" with that mana symbol. "One mana of any color" counts only for the colors in the deck's color identity (decided 2026-12-13: those are the colors it will be used for in deck building). Each copy counts once per color it can make, so a dual land counts toward both colors. Activation costs are ignored. Not in the plugin.

### Card roles

* Default roles come from Scryfall Tagger: ramp, draw, removal, board wipe, recursion, protection.
* Each card's roles are the defaults, minus roles the player removed for that card in that deck, plus custom roles.
* Counts sum quantities. A card can count toward several roles.

### Card statuses

* Counts sum quantities per status, including Game Changer (from Scryfall).
* "Untagged" counts copies with no status.
* A card can count toward several statuses.

### Color identity

* The union of the commanders' color identities, in WUBRG order. A colorless commander gives an empty identity.
* If any commander's identity is unknown, the last saved identity is kept.

### Commander legality and copy limits

* Copies are grouped by Oracle ID (falling back to name), so different printings of the same card count together.
* The limit is 1, except basic lands and cards whose rules text allows any number or a specific number.
* Cards over the limit, banned, or not legal in Commander are flagged with a warning. Nothing is blocked.

## Collection statistics (gallery)

* **Deck colors:** each non-archived deck you own counts once for each color in its identity.
* **Top deck tags:** tags are normalized (spaces and underscores collapsed, case ignored), counted once per deck, sorted by count then name, top 12. The panel lists only as many of those as fit beside the charts, always with any tag you are filtering by.
* **Layout:** the ring, bars, recent games (2 to 4) and tags are sized to the width the section has, so an open iPad sidebar or a narrow window gets a smaller set. Narrow phones use two rows. (`components/deck/stats-layout.ts`)

## Game statistics

### Wins, losses and win rate

* A game is a **win** or **loss** for a deck based on its recorded result. Every other result (draw, unfinished, anything else) is **other**.
* **Games played** counts every game, including other.
* **Win rate** = `wins / (wins + losses)`, rounded to a whole percent. Draws and unfinished games are excluded, matching the design's rule that drawn and abandoned games do not affect performance statistics.
* With no wins or losses, no win rate is shown.
* Playtest sessions never count.
* In multiplayer, a "loss" means "did not win". A game has one winner and everyone else lost; there is no second or third place, and elimination order is not tracked. (Decided 2026-12-13.)

### Opponent records

* An opponent deck's wins are inferred from your games: a game you lost counts as a win for the opponent deck in the winning seat.
* In the app, games are shared records, so every deck's record, yours or an opponent's, comes from the same games and this inference is no longer needed.

## Planned statistics not yet built

From the [analysis user stories](user_stories/analysis.md); each should show its sample size.

* Performance over time and by deck revision.
* Filters by date range, opponent, opposing deck or commander, and table size.
* Results when going first versus not.
* Typical length of games in turns and rounds.
* Card-level performance from recorded observations (not inferred from a card being in a winning deck).
* Milestones on the Analysis timeline (first win, 10th game, longest game, best streak, deck anniversary).

## Playtest simulation

The plugin's simulated opponent uses fixed probabilities by aggression level (1 to 5) for removal, counterspells and creature spawns. These are approximations for practice, not measurements, and they are not reported as statistics. The exact tables are in the plugin's `src/goldfish-*.ts` files.
