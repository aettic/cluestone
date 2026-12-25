import { type DeckRevisionRow, setRevisionNote } from '@cluestone/db';
import { NotebookPen } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/games/chip';
import { LinkedNote, type NoteCard } from '@/components/linked-note';
import { useDatabase } from '@/data/database';
import { usePalette } from '@/theme/use-palette';

/**
 * Your note on one revision of a deck: a button until there is one, then text that links the
 * cards it names and edits in place. Give it a `key` with the revision and its note, so it
 * starts over when either changes.
 */
export function RevisionNote({
  revision,
  cards,
  onOpenCard,
  onSaved,
}: {
  revision: Pick<DeckRevisionRow, 'id' | 'number' | 'note'>;
  cards: readonly NoteCard[];
  onOpenCard?: (key: string) => void;
  onSaved: () => void;
}) {
  const db = useDatabase();
  const colors = usePalette();
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState(false);
  if (!revision.note && !adding)
    return (
      <View style={styles.add}>
        <Chip label={`Add a note to v${revision.number}`} icon={NotebookPen} onPress={() => setAdding(true)} />
      </View>
    );
  return (
    <View style={styles.note}>
      <Text style={[styles.label, { color: colors.textMuted }]}>Note on v{revision.number}</Text>
      <LinkedNote
        value={revision.note ?? ''}
        autoFocus={adding}
        cards={cards}
        onOpenCard={onOpenCard}
        label={`Note on v${revision.number}`}
        placeholder="What did you change, and why?"
        onSave={(text) => {
          setRevisionNote(db, revision.id, text).then(
            () => {
              setProblem(false);
              onSaved();
            },
            () => setProblem(true),
          );
        }}
      />
      {problem && <Text style={{ color: colors.textMuted }}>Your note couldn’t be saved. Change it and try again.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  add: { flexDirection: 'row' },
  note: { gap: 4 },
  label: { fontSize: 14, fontWeight: '600' },
});
