A Profile is a person in Cluestone.

* **Your profile** is created on the device without an account. Signing in (only needed for sync) attaches it to an account.
* A **guest profile** is a friend you play with. It has a name and any number of opponent decks, so the friend can be seated in a couple of taps. Guests do not own game records.

```
profile
  profile_id: REQUIRED UUID
  account_id: UUID (set when signed in; empty for local and guest profiles)
  kind: self | guest
  display_name: REQUIRED STRING
  profile_icon: image reference
  updated_at: TIMESTAMP

custom_card_status
  id, profile_id, label, icon, color (hex)

custom_card_role
  id, profile_id, label
```
