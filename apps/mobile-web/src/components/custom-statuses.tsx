import { type CustomCardStatus, deleteCustomStatus, listCustomStatuses, saveCustomStatus } from '@cluestone/db';
import { useDatabase , readSelfProfile } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';


interface CustomStatuses {
  /** Your custom card statuses, by label. */
  statuses: readonly CustomCardStatus[];
  /** Counts changes, so screens showing cards can reload after a rename or delete. */
  revision: number;
  /** `previousLabel`: the label cards use, for a status saved for the first time under a new name. */
  save: (status: CustomCardStatus, previousLabel?: string) => Promise<void>;
  remove: (status: CustomCardStatus) => Promise<void>;
}

const CustomStatusesContext = createContext<CustomStatuses>({
  statuses: [],
  revision: 0,
  save: async () => {},
  remove: async () => {},
});

/** Your custom card statuses (color and icon), shared by every deck. */
export function CustomStatusesProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const [statuses, setStatuses] = useState<readonly CustomCardStatus[]>([]);
  const [revision, setRevision] = useState(0);
  const profileId = useCallback(async () => {
    const profile = await readSelfProfile(db);
    if (!profile) throw new Error('Your profile is missing.');
    return profile.id;
  }, [db]);
  useEffect(() => {
    const load = () =>
      profileId()
        .then((id) => listCustomStatuses(db, id))
        .then(setStatuses, () => {});
    load();
    // Sync brings in statuses changed on another device.
    return onDataChanged(() => void load());
  }, [db, profileId, revision]);
  const save = async (status: CustomCardStatus, previousLabel?: string) => {
    await saveCustomStatus(db, await profileId(), status, previousLabel);
    setRevision((count) => count + 1);
  };
  const remove = async (status: CustomCardStatus) => {
    await deleteCustomStatus(db, status.id, status.label);
    setRevision((count) => count + 1);
  };
  return <CustomStatusesContext.Provider value={{ statuses, revision, save, remove }}>{children}</CustomStatusesContext.Provider>;
}

export function useCustomStatuses(): CustomStatuses {
  return useContext(CustomStatusesContext);
}
