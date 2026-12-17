import type { GameEnding } from '@cluestone/domain';
import { Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { Chip } from '@/components/games/chip';
import { spacing } from '@/theme/colors';

/** Chooses how a game ended: one winner (everyone else lost), a draw, or abandoned. */
export function ResultChoices({
  names,
  ending,
  onChange,
}: {
  /** Each seat's name, in seat order. */
  names: readonly string[];
  ending?: GameEnding;
  onChange: (ending: GameEnding) => void;
}) {
  return (
    <>
      <View style={styles.wrap}>
        {names.map((name, seat) => {
          const won = ending?.kind === 'win' && ending.seat === seat;
          return (
            <Chip
              key={seat}
              label={name}
              icon={won ? Trophy : undefined}
              accessibilityLabel={`${name} won`}
              selected={won}
              onPress={() => onChange({ kind: 'win', seat })}
            />
          );
        })}
      </View>
      <View style={styles.wrap}>
        <Chip label="Draw" selected={ending?.kind === 'draw'} onPress={() => onChange({ kind: 'draw' })} />
        <Chip label="Abandoned" selected={ending?.kind === 'abandon'} onPress={() => onChange({ kind: 'abandon' })} />
      </View>
      <DialogText muted>Draws and abandoned games don’t count toward win rate.</DialogText>
    </>
  );
}

export function ResultDialog({
  names,
  current,
  onSave,
  onClose,
}: {
  names: readonly string[];
  current?: GameEnding;
  onSave: (ending: GameEnding) => void;
  onClose: () => void;
}) {
  const [ending, setEnding] = useState(current);
  return (
    <Dialog title="Result" onClose={onClose}>
      <DialogText muted>Choose the winner. Everyone else lost.</DialogText>
      <ResultChoices names={names} ending={ending} onChange={setEnding} />
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label="Save" save kind="primary" disabled={!ending} onPress={() => ending && onSave(ending)} />
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
