import { readSetting, writeSetting } from '@cluestone/db';
import { useDatabase } from '@/data/database';
import { type ReactNode, createContext, useContext, useEffect, useState } from 'react';

interface AppSettings {
  /** Whether decks marked Archived show in the Decks gallery. Hidden by default. */
  showArchivedDecks: boolean;
  setShowArchivedDecks: (show: boolean) => void;
  /** Whether card searches start with Universes Beyond printings hidden. Off by default. */
  hideUniversesBeyond: boolean;
  setHideUniversesBeyond: (hide: boolean) => void;
}

const AppSettingsContext = createContext<AppSettings>({
  showArchivedDecks: false,
  setShowArchivedDecks: () => {},
  hideUniversesBeyond: false,
  setHideUniversesBeyond: () => {},
});

const showArchivedKey = 'showArchivedDecks';
const hideUniversesBeyondKey = 'hideUniversesBeyond';

/** Settings shared by the Settings tab and the screens they affect. */
export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const [showArchivedDecks, setShow] = useState(false);
  const [hideUniversesBeyond, setHide] = useState(false);
  useEffect(() => {
    readSetting(db, showArchivedKey, false).then(setShow, () => {});
    readSetting(db, hideUniversesBeyondKey, false).then(setHide, () => {});
  }, [db]);
  const setShowArchivedDecks = (show: boolean) => {
    setShow(show);
    writeSetting(db, showArchivedKey, show).catch(() => {});
  };
  const setHideUniversesBeyond = (hide: boolean) => {
    setHide(hide);
    writeSetting(db, hideUniversesBeyondKey, hide).catch(() => {});
  };
  return (
    <AppSettingsContext.Provider value={{ showArchivedDecks, setShowArchivedDecks, hideUniversesBeyond, setHideUniversesBeyond }}>
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useAppSettings(): AppSettings {
  return useContext(AppSettingsContext);
}
