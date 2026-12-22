import { readSetting, writeSetting } from '@cluestone/db';
import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import * as SecureStore from 'expo-secure-store';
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
/** Kept in this device's own storage, not app_setting, because that table syncs and only some devices (iPhone Duo) have a tent pose. */
const tentArtSlideshowKey = 'cluestone.tentArtSlideshow';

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
  useEffect(() => {
    SecureStore.getItemAsync(tentArtSlideshowKey).then((value) => setTent(value === 'on'), () => {});
  }, []);
  const setTentArtSlideshow = (on: boolean) => {
    setTent(on);
    SecureStore.setItemAsync(tentArtSlideshowKey, on ? 'on' : 'off').catch((reason: unknown) => console.warn('Could not save the tent slideshow setting', reason));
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
