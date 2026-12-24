A Deck refers to the deck of cards a player is competing with in the game.

A full deck belongs to a Profile and has a card list that changes over time through **deck revisions**. Revisions are part of the first release: every game links to the revision that was played, so later edits never change the history of past games.

Decks belonging to friends who are not using their own account are **opponent decks**: a name, commander, bracket and artwork, with no card list. Cluestone does not store full deck lists on behalf of other players; a full list always belongs to the account of the player who owns it. An opponent deck can later be linked to that player's real deck.

Wins and losses are not stored on the deck. They are calculated from games (see `docs/stats.md`).

```
deck
  deck_id: REQUIRED UUID
  profile_id: REQUIRED UUID (owner)
  name: REQUIRED STRING (64 character limit)
  status: wip | ready | archived
  theorycrafted: BOOLEAN
  bracket_level: INTEGER (1 - 5)
  artwork: printing_id or image reference
  tags: STRING[]
  overview, primer: TEXT
  created_at, updated_at: TIMESTAMP

deck_revision (its cards are immutable once a game has used it; the note isn't)
  revision_id: REQUIRED UUID
  deck_id: REQUIRED UUID
  number: INTEGER (1, 2, 3 ...)
  note: TEXT (what the player changed, and why)
  created_at: TIMESTAMP

deck_entry
  revision_id: REQUIRED UUID
  printing_id: REQUIRED UUID (Scryfall printing id)
  quantity: INTEGER
  finish: nonfoil | foil | etched
  section: main | maybeboard | tokens
  commander: BOOLEAN

deck_card_annotation (per deck and Oracle card, so it survives printing swaps and revisions)
  deck_id: REQUIRED UUID
  oracle_id: REQUIRED UUID
  statuses: STRING[] (owned, proxy, missing, ordered, contender, possible-cut, or custom)
  added_roles: STRING[]
  removed_roles: STRING[]
  note: TEXT

opponent_deck
  opponent_deck_id: REQUIRED UUID
  guest_profile_id: REQUIRED UUID
  name: REQUIRED STRING
  commander: printing_id
  bracket_level: INTEGER (1 - 5)
  artwork: printing_id or image reference
  linked_deck_id: UUID (a real deck on the owner's account, once linked)
```

A new revision is created only when the deck's cards, their counts or its commanders change after the current revision has been played in a game. Another printing or finish, tokens and the maybeboard are changed in place. If nothing changes between games, the revision stays the same; edits made before the next game fold into the current revision.
