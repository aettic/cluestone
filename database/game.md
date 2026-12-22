A "Game" refers to whenever multiple Players sit down to play Commander. It starts when all Players have chosen their Decks and are ready to play. A completed game normally has exactly one winner. A game may instead end as a draw or be abandoned; drawn and abandoned games are recorded but excluded from performance statistics for now.

A game is made up of multiple rounds.

A round is made up of one turn per player by default.

If a player is out (life of 0 or less, or 21 commander damage from one commander), their turn slot is skipped. The player stays visible at the table and can still view the game state.

Each seat has a profile (yours, an account-holding friend's, or a guest) and a deck (a full deck revision or an opponent deck).

There is one shared record per game. It is owned by every participant who has an account linked to their seat; guests do not own it.

## Tracker Behavior

### Previous Turn and Rewind

The tracker preserves enough historical state to restore an earlier turn. Choosing **Previous Turn** functions like an undo: it moves the turn position and active player back one turn and restores all values tracked at that point, including life totals, commander damage, and other counters.

The broader **Rewind** action lets players review earlier turns or rounds and restore the game to a selected state. It is intended to help the table correct incorrectly entered values after a missed effect or rules mistake. Cluestone does not attempt to reproduce untracked tabletop actions or enforce Magic's rules.

### Commander Damage and Life

Commander damage begins at 0 and is tracked separately for each opposing commander card, so partner commanders are two separate sources.

A seat's options include a **Partner** toggle. When it is on, the seat shows each commander's artwork, and the commander damage control for that player opens one panel with a separate tracker for each commander. A player loses after receiving 21 commander damage from any one commander source, regardless of their life total.

Commander damage is synchronized with life by default. While synchronization is enabled, increasing commander damage reduces life by the same amount, and correcting commander damage applies the corresponding correction to life. Players can disable synchronization in the game settings and manage the two values independently.

### Ending a Game

There is no separate eliminate action. A seat greys out and counts as out automatically when its life is 0 or less, or when it has received 21 or more damage from a single commander. If a correction brings those values back, the seat is back in. The order in which players go out is not recorded.

When one or no seats remain in, Cluestone offers to end the game with that winner; players confirm, so play can continue when an effect keeps someone in. Players can also choose End game from the menu and pick the winner (for an alternate win), record a draw, or abandon the game. A game has one winner and everyone else lost.

### Starting and Active Player

The starting player is chosen at random by default and can be changed manually. Players can also make any seat the active player at any time without changing the turn or round count.

### What the First Release Tracks

Life and commander damage only. Poison, experience, energy and other values come later.

## Data Model

```
game
  game_id: REQUIRED UUID
  played_on: REQUIRED DATE (local calendar date)
  started_at, ended_at: TIMESTAMP (UTC)
  status: in_progress | paused | completed | drawn | abandoned
  winner_seat: INTEGER (null on a completed game only for an imported loss whose winner wasn't recorded: every seat lost)
  seat_count: INTEGER (2 to 6)
  starting_life: INTEGER (default 40)
  sync_commander_damage: BOOLEAN (default true)
  starting_seat: INTEGER
  live_state: JSON (values changed since the current turn's snapshot, so a game survives the app closing)

game_seat
  game_id: REQUIRED UUID
  seat: REQUIRED INTEGER
  profile_id: REQUIRED UUID
  deck_revision_id: UUID (a full deck) or opponent_deck_id: UUID
  color: red | orange | yellow | green | blue | purple
  partner: BOOLEAN (two commanders, tracked separately)
  journal: TEXT (how it went, what was learned, changes needed)

game_snapshot (one per turn boundary, used for Previous Turn, Rewind and replay)
  game_id, turn, round, active_seat
  life: INTEGER[]
  commander_damage: { receiving_seat, source_seat, commander (1 or 2), amount }[]
  An ended game also has one more row, one turn past the last, holding the final life
  and damage. Its active_seat is stored as -(seat + 1), which marks it as the end of the game.
```
