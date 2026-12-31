import { readSetting, writeSetting } from '@cluestone/db';
import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';

import type { TrackerSettings } from '@/components/tracker-dialogs';
import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';

type SettingsState = [TrackerSettings, (settings: TrackerSettings) => void];

/** Commander damage syncs with life and turns are tracked by default; the turn timer is off. */
export const defaultTrackerSettings: TrackerSettings = { startingLife: 40, syncCommanderDamage: true, turnTracking: true, showTurnTimer: false };

const TrackerSettingsContext = createContext<SettingsState>([defaultTrackerSettings, () => {}]);

const settingsKey = 'trackerSettings';

/** Tracker settings, saved for the next game and shared by the tracker's own Settings menu and the Settings tab. */
export function TrackerSettingsProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const [settings, setSettings] = useState<TrackerSettings>(defaultTrackerSettings);
  // A read that starts before a write lands would bring back the old value.
  const writing = useRef(0);
  useEffect(() => {
    const load = () => {
      if (writing.current) return;
      readSetting<Partial<TrackerSettings>>(db, settingsKey, {}).then((saved) => {
        if (!writing.current) setSettings({ ...defaultTrackerSettings, ...saved });
      }, () => {});
    };
    load();
    return onDataChanged(load);
  }, [db]);
  const save = (next: TrackerSettings) => {
    setSettings(next);
    writing.current += 1;
    writeSetting(db, settingsKey, next)
      .catch((reason: unknown) => console.warn('Could not save the tracker settings', reason))
      .finally(() => (writing.current -= 1));
  };
  return <TrackerSettingsContext.Provider value={[settings, save]}>{children}</TrackerSettingsContext.Provider>;
}

export function useTrackerSettings(): SettingsState {
  return useContext(TrackerSettingsContext);
}
