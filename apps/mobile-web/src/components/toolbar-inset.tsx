import { type ReactNode, createContext, useContext, useState } from 'react';

type InsetState = [number, (height: number) => void];

const ToolbarInsetContext = createContext<InsetState>([0, () => {}]);

/**
 * The toolbar floats over the page so it can blur what scrolls under it. Pages
 * read its height here and start their content below it.
 */
export function ToolbarInsetProvider({ children }: { children: ReactNode }) {
  const state = useState(0);
  return <ToolbarInsetContext.Provider value={state}>{children}</ToolbarInsetContext.Provider>;
}

/** How far from the top a page's content should start, below the toolbar. */
export function useToolbarInset(): number {
  return useContext(ToolbarInsetContext)[0];
}

export function useSetToolbarInset(): (height: number) => void {
  return useContext(ToolbarInsetContext)[1];
}
