import { readSetting, writeSetting } from '@cluestone/db';
import { useSQLiteContext } from 'expo-sqlite';
import { type ReactNode, createContext, useContext, useEffect, useState } from 'react';

interface AppSettings {
  /** Whether decks marked Archived show in the Decks gallery. Hidden by default. */
  showArchivedDecks: boolean;
  setShowArchivedDecks: (show: boolean) => void;
}

const AppSettingsContext = createContext<AppSettings>({ showArchivedDecks: false, setShowArchivedDecks: () => {} });

const showArchivedKey = 'showArchivedDecks';

/** Settings kept on this device, shared by the Settings tab and the screens they affect. */
export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [showArchivedDecks, setShow] = useState(false);
  useEffect(() => {
    readSetting(db, showArchivedKey, false).then(setShow, () => {});
  }, [db]);
  const setShowArchivedDecks = (show: boolean) => {
    setShow(show);
    writeSetting(db, showArchivedKey, show).catch(() => {});
  };
  return <AppSettingsContext.Provider value={{ showArchivedDecks, setShowArchivedDecks }}>{children}</AppSettingsContext.Provider>;
}

export function useAppSettings(): AppSettings {
  return useContext(AppSettingsContext);
}
