import { type SeatPlayer, createFriend, createOpponentDeck } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { Chip } from '@/components/games/chip';
import { TextField } from '@/components/text-field';
import { type TableOptions, loadTableOptions } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { spacing } from '@/theme/colors';

const ids = { newId: randomUUID, now: () => new Date() };
const message = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/**
 * Chooses who sits in a seat and which deck they play: you with one of your
 * decks, or a friend with one of their deck shortcuts. A new friend or a
 * friend's new deck can be added right here, by name.
 */
export function SeatPlayerDialog({
  title,
  current,
  onChoose,
  onClose,
}: {
  title: string;
  current?: SeatPlayer | null;
  /** Null clears the seat. */
  onChoose: (player: SeatPlayer | null) => void;
  onClose: () => void;
}) {
  const db = useSQLiteContext();
  const { data, error, reload } = useQuery(() => loadTableOptions(db), 'table-options');
  const [choice, setChoice] = useState<SeatPlayer | null>(current ?? null);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState<'friend' | 'deck'>();
  const [problem, setProblem] = useState<string>();

  const add = async () => {
    try {
      setProblem(undefined);
      if (adding === 'friend') {
        const friend = await createFriend(db, newName, ids);
        setChoice({ profileId: friend.id });
      } else if (adding === 'deck' && choice) {
        const deck = await createOpponentDeck(db, choice.profileId, { name: newName, commander: null, bracketLevel: null }, ids);
        setChoice({ profileId: choice.profileId, opponentDeckId: deck });
      }
      setNewName('');
      setAdding(undefined);
      reload();
    } catch (reason) {
      setProblem(message(reason));
    }
  };

  return (
    <Dialog title={title} onClose={onClose}>
      {error && <DialogText muted>Couldn’t load the players: {error}</DialogText>}
      {data && (
        <>
          <DialogText>Player</DialogText>
          <View style={styles.wrap}>
            {[data.self, ...data.friends].map((profile) => (
              <Chip
                key={profile.id}
                label={profile.display_name}
                selected={choice?.profileId === profile.id}
                onPress={() => setChoice(choice?.profileId === profile.id ? choice : { profileId: profile.id })}
              />
            ))}
            <Chip label="+ Friend" selected={adding === 'friend'} onPress={() => setAdding(adding === 'friend' ? undefined : 'friend')} />
          </View>
          {adding === 'friend' && <NewName label="New friend’s name" value={newName} onChange={setNewName} onAdd={add} problem={problem} />}
          {choice && <DeckChoices data={data} choice={choice} adding={adding === 'deck'} onAdding={(on) => setAdding(on ? 'deck' : undefined)} onChoose={setChoice} />}
          {adding === 'deck' && <NewName label="Deck name" value={newName} onChange={setNewName} onAdd={add} problem={problem} />}
        </>
      )}
      <DialogActions>
        <DialogButton label="Nobody" disabled={!current && !choice} onPress={() => onChoose(null)} />
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label="Done" kind="primary" disabled={!choice} onPress={() => onChoose(choice)} />
      </DialogActions>
    </Dialog>
  );
}

function DeckChoices({
  data,
  choice,
  adding,
  onAdding,
  onChoose,
}: {
  data: TableOptions;
  choice: SeatPlayer;
  adding: boolean;
  onAdding: (adding: boolean) => void;
  onChoose: (choice: SeatPlayer) => void;
}) {
  const own = choice.profileId === data.self.id;
  const decks = own
    ? data.decks
        .filter((deck) => deck.status !== 'archived' || deck.id === choice.deckId)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((deck) => ({ id: deck.id, name: deck.name, selected: choice.deckId === deck.id }))
    : data.opponentDecks
        .filter((deck) => deck.guest_profile_id === choice.profileId)
        .map((deck) => ({ id: deck.id, name: deck.name, selected: choice.opponentDeckId === deck.id }));
  const none = !choice.deckId && !choice.opponentDeckId;
  return (
    <>
      <DialogText>Deck</DialogText>
      {own && decks.length === 0 && <DialogText muted>You have no decks yet. Make one in Decks.</DialogText>}
      <View style={styles.wrap}>
        {decks.map((deck) => (
          <Chip
            key={deck.id}
            label={deck.name}
            selected={deck.selected}
            onPress={() => onChoose(own ? { profileId: choice.profileId, deckId: deck.id } : { profileId: choice.profileId, opponentDeckId: deck.id })}
          />
        ))}
        <Chip label="No deck" selected={none} onPress={() => onChoose({ profileId: choice.profileId })} />
        {!own && <Chip label="+ Deck" selected={adding} onPress={() => onAdding(!adding)} />}
      </View>
    </>
  );
}

function NewName({
  label,
  value,
  onChange,
  onAdd,
  problem,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onAdd: () => void;
  problem?: string;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.grow}>
        <TextField label={label} value={value} onChangeText={onChange} onSubmitEditing={onAdd} autoFocus error={problem} />
      </View>
      <DialogButton label="Add" disabled={!value.trim()} onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  grow: { flex: 1 },
});
