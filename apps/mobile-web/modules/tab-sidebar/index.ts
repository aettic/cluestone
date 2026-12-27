import { type EventSubscription, requireOptionalNativeModule } from 'expo-modules-core';

/** One link in a sidebar section. */
export interface SidebarItem {
  /** Unique within its section; handed back when the link is tapped. */
  id: string;
  title: string;
  /** The address of a picture, shown as a small rounded square. */
  image?: string;
  /** Whether it is pinned: decides between Pin and Unpin in its press-and-hold menu. */
  pinned: boolean;
}

export interface SidebarSection {
  id: string;
  title: string;
  items: SidebarItem[];
}

interface Native {
  setSections(sections: SidebarSection[]): Promise<void>;
  addListener(event: 'onSelect' | 'onTogglePin', listener: (item: { id: string }) => void): EventSubscription;
}

// Null on the web, in tests, and in a build made before this module existed.
const native = requireOptionalNativeModule<Native>('TabSidebar');

/** Whether this build can add sections to the system sidebar. */
export const hasTabSidebar = native !== null;

/** Replaces the sections under the tabs in the iPad's sidebar. Sections without items are left out. */
export function setSidebarSections(sections: SidebarSection[]): void {
  native?.setSections(sections).catch((reason: unknown) => console.warn('Could not update the sidebar', reason));
}

/** Calls back when a link in a section is tapped, or Pin or Unpin is chosen from its menu. */
export function listenToSidebar(listeners: { onSelect: (id: string) => void; onTogglePin: (id: string) => void }): () => void {
  if (!native) return () => {};
  const subscriptions = [
    native.addListener('onSelect', ({ id }) => listeners.onSelect(id)),
    native.addListener('onTogglePin', ({ id }) => listeners.onTogglePin(id)),
  ];
  return () => subscriptions.forEach((subscription) => subscription.remove());
}
