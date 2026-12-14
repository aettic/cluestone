import type { ReactNode } from 'react';

/** Shows its children above everything else on the page. Web only (top-layer.web.tsx); elsewhere it's a no-op. */
export function TopLayer({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
