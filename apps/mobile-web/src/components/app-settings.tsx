import { type Currency, isCurrency } from '@cluestone/domain';
import { readSetting, writeSetting } from '@cluestone/db';
import { startSchemeFade } from '@/components/scheme-fade';
import { palette } from '@/theme/colors';
import { type AppearanceChoice, isAppearanceChoice, setAppearanceChoice, useAppearanceChoice, useScheme } from '@/theme/color-scheme';
import { isIPhoneDuo } from '@/components/use-small-screen';
import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';

export type DeckBannerChoice = 'off' | 'always' | 'custom';

export function isDeckBannerChoice(value: unknown): value is DeckBannerChoice {
  return value === 'off' || value === 'always' || value === 'custom';
}

interface AppSettings {
  /** Light, dark, or the device's own setting (the default). */
  appearance: AppearanceChoice;
  setAppearance: (choice: AppearanceChoice) => void;
  /** Whether decks marked Archived show in the Decks gallery. Hidden by default. */
  showArchivedDecks: boolean;
  setShowArchivedDecks: (show: boolean) => void;
  /** Whether card searches start with Universes Beyond printings hidden. Off by default. */
  hideUniversesBeyond: boolean;
  setHideUniversesBeyond: (hide: boolean) => void;
  /** Whether the deck view shows its artwork banner: never, always (the default), or only when the deck has artwork chosen besides its commander's. */
  deckBanner: DeckBannerChoice;
  setDeckBanner: (choice: DeckBannerChoice) => void;
  /** Which currency card and deck price estimates show in. US dollars by default. */
  currency: Currency;
  setCurrency: (currency: Currency) => void;
  /** iPhone Duo only: whether standing the phone in tent pose shows a slideshow of card art on the outer screen. On by default there. */
  tentArtSlideshow: boolean;
  setTentArtSlideshow: (on: boolean) => void;
  /** Ids of the tips and the welcome card that have been dismissed. Synced, so a tip closed on one device stays closed on the others. */
  seenTips: string[];
  /** False until the saved list has been read, so a tip doesn't flash up for someone who already closed it. */
  tipsLoaded: boolean;
  markTipSeen: (id: string) => void;
  /** Forgets every dismissed tip, so they all show again. */
  resetTips: () => void;
}

const AppSettingsContext = createContext<AppSettings>({
  appearance: 'system',
  setAppearance: () => {},
  showArchivedDecks: false,
  setShowArchivedDecks: () => {},
  hideUniversesBeyond: false,
  setHideUniversesBeyond: () => {},
  deckBanner: 'always',
  setDeckBanner: () => {},
  currency: 'usd',
  setCurrency: () => {},
  tentArtSlideshow: isIPhoneDuo,
  setTentArtSlideshow: () => {},
  seenTips: [],
  tipsLoaded: false,
  markTipSeen: () => {},
  resetTips: () => {},
});

const appearanceKey = 'appearance';
const showArchivedKey = 'showArchivedDecks';
const hideUniversesBeyondKey = 'hideUniversesBeyond';
const currencyKey = 'currency';
const deckBannerKey = 'deckBanner';
const tentArtSlideshowKey = 'tentArtSlideshow';
const seenTipsKey = 'seenTips';

/** Settings shared by the Settings tab and the screens they affect. */
export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const appearance = useAppearanceChoice();
  const scheme = useScheme();
  const [showArchivedDecks, setShow] = useState(false);
  const [hideUniversesBeyond, setHide] = useState(false);
  const [deckBanner, setDeckBannerState] = useState<DeckBannerChoice>('always');
  const [currency, setCurrencyState] = useState<Currency>('usd');
  const [tentArtSlideshow, setTent] = useState(isIPhoneDuo);
  const [seenTips, setSeenTips] = useState<string[]>([]);
  const [tipsLoaded, setTipsLoaded] = useState(false);
  const seenRef = useRef<string[]>([]);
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
      if (!writing.current.has(appearanceKey)) {
        readSetting<unknown>(db, appearanceKey, 'system').then((value) => {
          if (!writing.current.has(appearanceKey)) setAppearanceChoice(isAppearanceChoice(value) ? value : 'system');
        }, () => {});
      }
      read(showArchivedKey, setShow);
      read(hideUniversesBeyondKey, setHide);
      if (!writing.current.has(deckBannerKey)) {
        readSetting<unknown>(db, deckBannerKey, 'always').then((value) => {
          if (!writing.current.has(deckBannerKey)) setDeckBannerState(isDeckBannerChoice(value) ? value : 'always');
        }, () => {});
      }
      if (!writing.current.has(currencyKey)) {
        readSetting<unknown>(db, currencyKey, 'usd').then((value) => {
          if (!writing.current.has(currencyKey)) setCurrencyState(isCurrency(value) ? value : 'usd');
        }, () => {});
      }
      // On by default on iPhone Duo (the only phone with a tent pose), until someone turns it off.
      read(tentArtSlideshowKey, setTent, isIPhoneDuo);
      if (!writing.current.has(seenTipsKey)) {
        readSetting<unknown>(db, seenTipsKey, []).then((value) => {
          if (writing.current.has(seenTipsKey)) return;
          const ids = Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
          // A tip closed here stays closed, whatever a reload brings back: only closing adds to the list (and
          // "Show tips again" clears it, which sets the list itself), so what this device already knows is kept.
          const merged = [...new Set([...seenRef.current, ...ids])];
          seenRef.current = merged;
          setSeenTips(merged);
          setTipsLoaded(true);
        }, () => setTipsLoaded(true));
      }
    };
    load();
    // Sync brings in settings changed on another device.
    return onDataChanged(load);
  }, [db]);
  const save = (key: string, value: unknown) => {
    writing.current.add(key);
    writeSetting(db, key, value)
      .catch((reason: unknown) => console.warn(`Could not save the ${key} setting`, reason))
      .finally(() => writing.current.delete(key));
  };
  const setAppearance = (choice: AppearanceChoice) => {
    startSchemeFade(palette[scheme].background);
    setAppearanceChoice(choice);
    save(appearanceKey, choice);
  };
  const setShowArchivedDecks = (show: boolean) => {
    setShow(show);
    save(showArchivedKey, show);
  };
  const setHideUniversesBeyond = (hide: boolean) => {
    setHide(hide);
    save(hideUniversesBeyondKey, hide);
  };
  const setDeckBanner = (choice: DeckBannerChoice) => {
    setDeckBannerState(choice);
    save(deckBannerKey, choice);
  };
  const setCurrency = (choice: Currency) => {
    setCurrencyState(choice);
    save(currencyKey, choice);
  };
  const setTentArtSlideshow = (on: boolean) => {
    setTent(on);
    save(tentArtSlideshowKey, on);
  };
  const saveTips = (ids: string[]) => {
    seenRef.current = ids;
    setSeenTips(ids);
    writing.current.add(seenTipsKey);
    writeSetting(db, seenTipsKey, ids)
      .catch((reason: unknown) => console.warn('Could not save which tips were seen', reason))
      .finally(() => writing.current.delete(seenTipsKey));
  };
  const markTipSeen = (id: string) => {
    if (!seenRef.current.includes(id)) saveTips([...seenRef.current, id]);
  };
  const resetTips = () => saveTips([]);
  return (
    <AppSettingsContext.Provider
      value={{
        appearance,
        setAppearance,
        showArchivedDecks,
        setShowArchivedDecks,
        hideUniversesBeyond,
        setHideUniversesBeyond,
        deckBanner,
        setDeckBanner,
        currency,
        setCurrency,
        tentArtSlideshow,
        setTentArtSlideshow,
        seenTips,
        tipsLoaded,
        markTipSeen,
        resetTips,
      }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useAppSettings(): AppSettings {
  return useContext(AppSettingsContext);
}
