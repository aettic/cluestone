import {
  type BuiltInStatusChange,
  type CustomCardStatus,
  deleteBuiltInStatus,
  deleteCustomStatus,
  listBuiltInStatusChanges,
  listCustomStatuses,
  saveBuiltInStatus,
  saveCustomStatus,
} from '@cluestone/db';
import { type BuiltInCardStatus, cardStatusDefaults } from '@cluestone/domain';
import { useDatabase , readSelfProfile } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';


/** A default status as you have it now: the shipped name, color and icon unless you changed them. */
export interface BuiltInStatus {
  id: BuiltInCardStatus;
  label: string;
  color: string;
  icon: string;
}

interface CustomStatuses {
  /** The default statuses you haven't deleted, with your changes applied. */
  builtIns: readonly BuiltInStatus[];
  saveBuiltIn: (id: BuiltInCardStatus, change: { label: string; color: string; icon: string }) => Promise<void>;
  removeBuiltIn: (id: BuiltInCardStatus) => Promise<void>;
  /** Your custom card statuses, by label. */
  statuses: readonly CustomCardStatus[];
  /** Counts changes, so screens showing cards can reload after a rename or delete. */
  revision: number;
  /** `previousLabel`: the label cards use, for a status saved for the first time under a new name. */
  save: (status: CustomCardStatus, previousLabel?: string) => Promise<void>;
  remove: (status: CustomCardStatus) => Promise<void>;
}

const CustomStatusesContext = createContext<CustomStatuses>({
  builtIns: cardStatusDefaults,
  saveBuiltIn: async () => {},
  removeBuiltIn: async () => {},
  statuses: [],
  revision: 0,
  save: async () => {},
  remove: async () => {},
});

/** Your custom card statuses (color and icon), shared by every deck. */
export function CustomStatusesProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const [statuses, setStatuses] = useState<readonly CustomCardStatus[]>([]);
  const [changes, setChanges] = useState<Record<string, BuiltInStatusChange>>({});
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
      listBuiltInStatusChanges(db).then(setChanges, () => {});
    load();
    // Sync brings in statuses changed on another device.
    return onDataChanged(() => void load());
  }, [db, profileId, revision]);
  const save = async (status: CustomCardStatus, previousLabel?: string) => {
    await saveCustomStatus(db, await profileId(), status, previousLabel);
    setRevision((count) => count + 1);
  };
  const builtIns = useMemo(
    () =>
      cardStatusDefaults
        .filter((status) => !changes[status.id]?.deleted)
        .map((status) => ({
          id: status.id,
          label: changes[status.id]?.label ?? status.label,
          color: changes[status.id]?.color ?? status.color,
          icon: changes[status.id]?.icon ?? status.icon,
        })),
    [changes],
  );
  const saveBuiltIn = async (id: BuiltInCardStatus, change: { label: string; color: string; icon: string }) => {
    await saveBuiltInStatus(db, await profileId(), id, change);
    setRevision((count) => count + 1);
  };
  const removeBuiltIn = async (id: BuiltInCardStatus) => {
    await deleteBuiltInStatus(db, id);
    setRevision((count) => count + 1);
  };
  const remove = async (status: CustomCardStatus) => {
    await deleteCustomStatus(db, status.id, status.label);
    setRevision((count) => count + 1);
  };
  return <CustomStatusesContext.Provider value={{ statuses, revision, save, remove, builtIns, saveBuiltIn, removeBuiltIn }}>{children}</CustomStatusesContext.Provider>;
}

export function useCustomStatuses(): CustomStatuses {
  return useContext(CustomStatusesContext);
}
