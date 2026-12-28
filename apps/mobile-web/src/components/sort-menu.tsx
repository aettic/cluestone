import { ArrowDownUp } from 'lucide-react-native';
import { useState } from 'react';
import { Platform } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { PillButton } from '@/components/deck/list-controls';
import { NativeSortMenu } from '@/components/native-sort-menu';

/** One thing to choose in a sort menu (Group by, Then by, Sort by) and the choices for it. */
export interface SortGroup {
  title: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}

/**
 * The Sort button: on iPhone and iPad it opens the system's menu (SwiftUI, with a submenu for each thing to choose
 * and a check on the current one); elsewhere it opens a dialog with the same choices as buttons.
 * `changed` fills the button when the sort isn't the default one.
 */
export function SortButton({ groups, changed = false }: { groups: readonly SortGroup[]; changed?: boolean }) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'ios') return <NativeSortMenu groups={groups} changed={changed} />;
  return (
    <>
      <PillButton label="Sort" Icon={ArrowDownUp} selected={changed} onPress={() => setOpen(true)} />
      {open && <SortDialog groups={groups} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The choices of a sort as rows of buttons, the chosen one highlighted. */
export function SortDialog({ groups, onClose, title = 'Sort' }: { groups: readonly SortGroup[]; onClose: () => void; title?: string }) {
  return (
    <Dialog title={title} onClose={onClose}>
      {groups.map((group) => (
        <SortChoices key={group.title} group={group} />
      ))}
      <DialogActions>
        <DialogButton label="Done" kind="primary" onPress={onClose} />
      </DialogActions>
    </Dialog>
  );
}

function SortChoices({ group }: { group: SortGroup }) {
  return (
    <>
      <DialogText muted>{group.title}</DialogText>
      <DialogActions>
        {group.options.map((option) => (
          <DialogButton key={option.value} label={option.label} selected={group.value === option.value} onPress={() => group.onChange(option.value)} />
        ))}
      </DialogActions>
    </>
  );
}
