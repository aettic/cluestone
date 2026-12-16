import { type ReactNode, createContext, useContext, useState } from 'react';

type StatusState = [string | undefined, (status: string | undefined) => void];
type FullScreenState = [boolean, (fullScreen: boolean) => void];

const TrackerStatusContext = createContext<StatusState>([undefined, () => {}]);
const TrackerFullScreenContext = createContext<FullScreenState>([false, () => {}]);

/**
 * Shares the tracker's round, turn and active player line with the toolbar, and whether the
 * tracker has hidden the rail to go full screen (iPhone Duo held wide).
 */
export function TrackerStatusProvider({ children }: { children: ReactNode }) {
  const state = useState<string | undefined>();
  const fullScreen = useState(false);
  return (
    <TrackerStatusContext.Provider value={state}>
      <TrackerFullScreenContext.Provider value={fullScreen}>{children}</TrackerFullScreenContext.Provider>
    </TrackerStatusContext.Provider>
  );
}

export function useTrackerStatus(): StatusState {
  return useContext(TrackerStatusContext);
}

export function useTrackerFullScreen(): FullScreenState {
  return useContext(TrackerFullScreenContext);
}
