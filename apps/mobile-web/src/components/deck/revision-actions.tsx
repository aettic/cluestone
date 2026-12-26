import { listPlayedRevisions } from '@cluestone/db';
import { Trash2, Undo2 } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';

import { ConfirmDialog, NoticeDialog } from '@/components/dialog';
import { Chip } from '@/components/games/chip';
import { useDatabase } from '@/data/database';
import { deleteDeckRevision, revertDeck } from '@/data/deck-list';
import { useQuery } from '@/data/use-query';

type Asking = { kind: 'revert' | 'delete'; id: string; number: number };

/**
 * The two ways back from a revision. Revert brings an earlier list back as a new revision, so the
 * history keeps what was tried. Delete takes a revision out of the history, which only one that no
 * game was played with allows. `chips` are the buttons for revision `number`, and `dialogs` goes
 * at the root of the page.
 */
export function useRevisionActions({
  deckId,
  revisions,
  number,
  onDone,
}: {
  deckId: string;
  /** The deck's revisions, oldest first. */
  revisions: readonly { id: string; number: number }[];
  number?: number;
  /** After the deck's revisions changed. */
  onDone: () => void;
}): { chips: ReactNode; dialogs: ReactNode; canDelete: (number: number) => boolean; askDelete: (number: number) => void } {
  const db = useDatabase();
  const [asking, setAsking] = useState<Asking>();
  const [notice, setNotice] = useState<{ title: string; message: string }>();
  const { data: played } = useQuery(async () => (deckId ? listPlayedRevisions(db, deckId) : new Set<string>()), `played-${deckId}-${revisions.length}`);
  const current = revisions[revisions.length - 1];
  const index = revisions.findIndex((revision) => revision.number === number);
  const viewed = revisions[index];
  // What Revert goes back to: this revision, or on the current one the revision before it, which undoes it.
  const target = viewed === current ? revisions[index - 1] : viewed;

  const canDelete = (which: number) => {
    const revision = revisions.find((entry) => entry.number === which);
    return !!revision && revisions.length > 1 && !!played && !played.has(revision.id);
  };
  const askDelete = (which: number) => {
    const revision = revisions.find((entry) => entry.number === which);
    if (revision) setAsking({ kind: 'delete', ...revision });
  };
  const confirm = async ({ kind, id, number: which }: Asking) => {
    setAsking(undefined);
    try {
      if (kind === 'delete') await deleteDeckRevision(db, deckId, id);
      else if (!(await revertDeck(db, deckId, id))) {
        setNotice({ title: 'Nothing to revert', message: `The deck already has the same cards as v${which}.` });
        return;
      }
      onDone();
    } catch {
      setNotice({ title: kind === 'delete' ? `Couldn’t delete v${which}` : 'Couldn’t revert', message: 'The deck was left as it was. Try again.' });
    }
  };

  const before = asking && revisions[revisions.findIndex((revision) => revision.id === asking.id) - 1];
  return {
    canDelete,
    askDelete,
    chips: (
      <>
        {target && <Chip label={`Revert to v${target.number}`} icon={Undo2} onPress={() => setAsking({ kind: 'revert', id: target.id, number: target.number })} />}
        {viewed && canDelete(viewed.number) && <Chip label={`Delete v${viewed.number}`} icon={Trash2} onPress={() => askDelete(viewed.number)} />}
      </>
    ),
    dialogs: (
      <>
        {asking?.kind === 'revert' && current && (
          <ConfirmDialog
            title={`Revert to v${asking.number}?`}
            message={`The deck gets the same cards as v${asking.number} again, saved as a new revision, v${current.number + 1}.`}
            detail={`v${current.number}, its notes and its games stay in the deck’s history. Your maybeboard is kept.`}
            confirmLabel="Revert"
            destructive={false}
            onConfirm={() => confirm(asking)}
            onClose={() => setAsking(undefined)}
          />
        )}
        {asking?.kind === 'delete' && (
          <ConfirmDialog
            title={`Delete v${asking.number}?`}
            message={
              asking.id === current?.id && before
                ? `The deck goes back to v${before.number}’s cards. v${asking.number}’s card list and note are deleted for good.`
                : `Its card list and note are deleted for good. The deck’s current cards don’t change.`
            }
            detail={asking.id === current?.id && before ? `To keep v${asking.number} in the history, use Revert to v${before.number} instead. Your maybeboard is kept.` : undefined}
            confirmLabel="Delete"
            onConfirm={() => confirm(asking)}
            onClose={() => setAsking(undefined)}
          />
        )}
        {notice && <NoticeDialog {...notice} onClose={() => setNotice(undefined)} />}
      </>
    ),
  };
}
