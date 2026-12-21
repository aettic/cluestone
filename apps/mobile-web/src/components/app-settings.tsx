import { readSetting, writeSetting } from '@cluestone/db';
import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { type ReactNode, createContext, useContext, useEffect, useState } from 'react';

interface AppSettings {
  /** Whether decks marked Archived show in the Decks gallery. Hidden by default. */
  showArchivedDecks: boolean;
  setShowArchivedDecks: (show: boolean) => void;
  /** Whether card searches start with Universes Beyond printings hidden. Off by default. */
  hideUniversesBeyond: boolean;
  setHideUniversesBeyond: (hide: boolean) => void;
  /** iPhone Duo only: whether standing the phone in tent pose shows a slideshow of card art on the outer screen. Off by default. */
  tentArtSlideshow: boolean;
  setTentArtSlideshow: (on: boolean) => void;
}

const AppSettingsContext = createContext<AppSettings>({
  showArchivedDecks: false,
  setShowArchivedDecks: () => {},
  hideUniversesBeyond: false,
  setHideUniversesBeyond: () => {},
  tentArtSlideshow: false,
  setTentArtSlideshow: () => {},
});

const showArchivedKey = 'showArchivedDecks';
const hideUniversesBeyondKey = 'hideUniversesBeyond';
const tentArtSlideshowKey = 'tentArtSlideshow';

/** Settings shared by the Settings tab and the screens they affect. */
export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const [showArchivedDecks, setShow] = useState(false);
  const [hideUniversesBeyond, setHide] = useState(false);
  const [tentArtSlideshow, setTent] = useState(false);
  useEffect(() => {
    const load = () => {
      readSetting(db, showArchivedKey, false).then(setShow, () => {});
      readSetting(db, hideUniversesBeyondKey, false).then(setHide, () => {});
      readSetting(db, tentArtSlideshowKey, false).then(setTent, () => {});
    };
    load();
    // Sync brings in settings changed on another device.
    return onDataChanged(load);
  }, [db]);
  const setShowArchivedDecks = (show: boolean) => {
    setShow(show);
    writeSetting(db, showArchivedKey, show).catch(() => {});
  };
  const setHideUniversesBeyond = (hide: boolean) => {
    setHide(hide);
    writeSetting(db, hideUniversesBeyondKey, hide).catch(() => {});
  };
  const setTentArtSlideshow = (on: boolean) => {
    setTent(on);
    writeSetting(db, tentArtSlideshowKey, on).catch(() => {});
  };
  return (
    <AppSettingsContext.Provider
      value={{ showArchivedDecks, setShowArchivedDecks, hideUniversesBeyond, setHideUniversesBeyond, tentArtSlideshow, setTentArtSlideshow }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useAppSettings(): AppSettings {
  return useContext(AppSettingsContext);
}
