import { type ReactNode, createContext, useContext, useMemo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/theme/colors';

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

/** On iPad each page sits below its own navigation bar, so its content starts a gap from the page's own top. */
export function PageToolbarInset({ children }: { children: ReactNode }) {
  const { top } = useSafeAreaInsets();
  const state = useMemo<InsetState>(() => [top + spacing.md, () => {}], [top]);
  return <ToolbarInsetContext.Provider value={state}>{children}</ToolbarInsetContext.Provider>;
}
