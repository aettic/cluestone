import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Shows its children above everything else on the page: they're drawn into
 * the document's body, outside any dialog or scroll area that would clip them.
 */
export function TopLayer({ children }: { children: ReactNode }) {
  return typeof document === 'undefined' ? <>{children}</> : createPortal(children, document.body);
}
