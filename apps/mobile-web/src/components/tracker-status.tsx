import { type ReactNode, createContext, useContext, useState } from 'react';

type StatusState = [string | undefined, (status: string | undefined) => void];

const TrackerStatusContext = createContext<StatusState>([undefined, () => {}]);

/** Shares the tracker's round, turn and active player line with the toolbar. */
export function TrackerStatusProvider({ children }: { children: ReactNode }) {
  const state = useState<string | undefined>();
  return <TrackerStatusContext.Provider value={state}>{children}</TrackerStatusContext.Provider>;
}

export function useTrackerStatus(): StatusState {
  return useContext(TrackerStatusContext);
}
