import { type ReactNode, createContext, useContext, useState } from 'react';

import type { TrackerSettings } from '@/components/tracker-dialogs';

type SettingsState = [TrackerSettings, (settings: TrackerSettings) => void];

/** Commander damage syncs with life by default. */
export const defaultTrackerSettings: TrackerSettings = { startingLife: 40, syncCommanderDamage: true };

const TrackerSettingsContext = createContext<SettingsState>([defaultTrackerSettings, () => {}]);

/** Tracker settings, shared by the tracker's own Settings menu and the Settings tab. */
export function TrackerSettingsProvider({ children }: { children: ReactNode }) {
  const state = useState<TrackerSettings>(defaultTrackerSettings);
  return <TrackerSettingsContext.Provider value={state}>{children}</TrackerSettingsContext.Provider>;
}

export function useTrackerSettings(): SettingsState {
  return useContext(TrackerSettingsContext);
}
