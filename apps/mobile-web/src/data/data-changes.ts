/**
 * Tells screens that rows changed underneath them (sync applied changes from another device), so
 * they read again. Screens that use `useQuery` listen automatically.
 */
type Listener = () => void;
const listeners = new Set<Listener>();

export function notifyDataChanged(): void {
  for (const listener of [...listeners]) listener();
}

export function onDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
