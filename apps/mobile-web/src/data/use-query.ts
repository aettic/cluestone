import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { onDataChanged } from './data-changes';

/**
 * Loads data for a screen, again each time the screen comes into view (so a
 * change made on another screen shows up), when `key` changes, and on
 * `reload()` after a change, and when sync brings in changes from another device.
 */
export function useQuery<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const loader = useRef(load);
  const latest = useRef(0);
  useEffect(() => {
    loader.current = load;
  });
  const reload = useCallback(() => {
    const request = ++latest.current;
    loader.current().then(
      (data) => request === latest.current && setState({ data }),
      (error: unknown) => request === latest.current && setState((current) => ({ ...current, error: String(error) })),
    );
  }, []);
  useEffect(() => onDataChanged(reload), [reload]);
  useFocusEffect(
    useCallback(() => {
      reload();
      // `key` reloads when what to load changes, such as another deck's id.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reload, key]),
  );
  return { ...state, reload };
}
