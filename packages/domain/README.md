# @cluestone/domain

Cluestone's rules in plain TypeScript, with no screens or storage, so they are easy to test.

| File | What it covers | Ported from the plugin |
| --- | --- | --- |
| `tracker.ts` | Life, commander damage per commander, turns and rounds, out seats, Previous Turn and Rewind, ending a game, dice | `life-game.ts`, extended per `database/game.md` |
| `plugin-tracker.ts` | Reading a tracker game saved by the plugin | `life-game.ts` (`restoreLifeGame`) |
| `deck-stats.ts` | Counts, mana curve, average mana value, pips, color filter, statuses, color identity | `deck-stats.ts`, `card-rules.ts`, `vault-decks.ts` |
| `legality.ts` | Banned, not legal and copy-limit warnings | `commander-legality.ts` |
| `card-roles.ts` | Default and custom card roles | `card-roles.ts` (the download cache moves to a later scryfall package) |
| `collection.ts` | Deck colors and top tags for the gallery | `ui/gallery-widgets.ts` |
| `game-record.ts` | Wins, losses, win rate | `game-log.ts` |

The rules follow [docs/stats.md](../../docs/stats.md). Where the app deliberately differs from the plugin, the code says "App rule" and a test pins it down. Run the tests with `npm test` from the repository root.
