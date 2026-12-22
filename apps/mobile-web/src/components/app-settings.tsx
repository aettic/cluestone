import { readSetting, writeSetting } from '@cluestone/db';
import { isIPhoneDuo } from '@/components/use-small-screen';
import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';

interface AppSettings {
  /** Whether decks marked Archived show in the Decks gallery. Hidden by default. */
  showArchivedDecks: boolean;
  setShowArchivedDecks: (show: boolean) => void;
  /** Whether card searches start with Universes Beyond printings hidden. Off by default. */
  hideUniversesBeyond: boolean;
  setHideUniversesBeyond: (hide: boolean) => void;
  /** iPhone Duo only: whether standing the phone in tent pose shows a slideshow of card art on the outer screen. On by default there. */
  tentArtSlideshow: boolean;
  setTentArtSlideshow: (on: boolean) => void;
}

const AppSettingsContext = createContext<AppSettings>({
  showArchivedDecks: false,
  setShowArchivedDecks: () => {},
  hideUniversesBeyond: false,
  setHideUniversesBeyond: () => {},
  tentArtSlideshow: isIPhoneDuo,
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
  const [tentArtSlideshow, setTent] = useState(isIPhoneDuo);
  // Settings being written right now. A read that starts before a write lands would bring back the old value
  // (sync refreshes happen at any time), so those keys are left alone until their write is done.
  const writing = useRef(new Set<string>());
  useEffect(() => {
    const read = (key: string, set: (value: boolean) => void, fallback = false) => {
      if (writing.current.has(key)) return;
      readSetting(db, key, fallback).then((value) => {
        if (!writing.current.has(key)) set(value);
      }, () => {});
    };
    const load = () => {
      read(showArchivedKey, setShow);
      read(hideUniversesBeyondKey, setHide);
      // On by default on iPhone Duo (the only phone with a tent pose), until someone turns it off.
      read(tentArtSlideshowKey, setTent, isIPhoneDuo);
    };
    load();
    // Sync brings in settings changed on another device.
    return onDataChanged(load);
  }, [db]);
  const save = (key: string, value: boolean) => {
    writing.current.add(key);
    writeSetting(db, key, value)
      .catch((reason: unknown) => console.warn(`Could not save the ${key} setting`, reason))
      .finally(() => writing.current.delete(key));
  };
  const setShowArchivedDecks = (show: boolean) => {
    setShow(show);
    save(showArchivedKey, show);
  };
  const setHideUniversesBeyond = (hide: boolean) => {
    setHide(hide);
    save(hideUniversesBeyondKey, hide);
  };
  const setTentArtSlideshow = (on: boolean) => {
    setTent(on);
    save(tentArtSlideshowKey, on);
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
