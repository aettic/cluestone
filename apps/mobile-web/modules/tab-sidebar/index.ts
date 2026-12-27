import { type EventSubscription, requireOptionalNativeModule } from 'expo-modules-core';

/** One link in a sidebar section. */
export interface SidebarItem {
  /** Unique within its section; handed back when the link is tapped. */
  id: string;
  title: string;
  /** A smaller second line. */
  subtitle?: string;
  /** The address of a picture, shown as a small rounded square. */
  image?: string;
  /** Whether it is pinned: decides between Pin and Unpin in its press-and-hold menu. Left out, it has no menu. */
  pinned?: boolean;
}

export interface SidebarSection {
  id: string;
  title: string;
  /** Folded until it is opened. */
  collapsed?: boolean;
  items: SidebarItem[];
}

/** A button fixed under the sidebar's list. */
export interface SidebarButton {
  id: string;
  title: string;
  /** Its SF Symbol. */
  symbol: string;
}

interface Native {
  setSections(sections: SidebarSection[], buttons: SidebarButton[]): Promise<void>;
  addListener(event: 'onSelect', listener: (item: { section: string; id: string }) => void): EventSubscription;
  addListener(event: 'onTogglePin', listener: (item: { id: string }) => void): EventSubscription;
  addListener(event: 'onButton', listener: (item: { id: string }) => void): EventSubscription;
}

// Null on the web, in tests, and in a build made before this module existed.
const native = requireOptionalNativeModule<Native>('TabSidebar');

/** Whether this build can add sections to the system sidebar. */
export const hasTabSidebar = native !== null;

/** Replaces the sections under the tabs in the iPad's sidebar, over buttons that are always in view. Sections without items are left out. */
export function setSidebarSections(sections: SidebarSection[], buttons: SidebarButton[]): void {
  native?.setSections(sections, buttons).catch((reason: unknown) => console.warn('Could not update the sidebar', reason));
}

/** Calls back when a link in a section is tapped, Pin or Unpin is chosen from its menu, or a button is tapped. */
export function listenToSidebar(listeners: {
  onSelect: (section: string, id: string) => void;
  onTogglePin: (id: string) => void;
  onButton: (id: string) => void;
}): () => void {
  if (!native) return () => {};
  const subscriptions = [
    native.addListener('onSelect', ({ section, id }) => listeners.onSelect(section, id)),
    native.addListener('onTogglePin', ({ id }) => listeners.onTogglePin(id)),
    native.addListener('onButton', ({ id }) => listeners.onButton(id)),
  ];
  return () => subscriptions.forEach((subscription) => subscription.remove());
}
