import { readSetting, writeSetting } from '@cluestone/db';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useDatabase } from '@/data/database';

/**
 * A choice that stays between visits, kept in the app's settings: `read` turns whatever was saved back into a
 * valid value (the fallback for anything else). Shows the fallback until the saved choice has been read.
 */
export function useSavedChoice<T>(key: string, fallback: T, read: (saved: unknown) => T): [T, (value: T) => void] {
  const db = useDatabase();
  const [value, setValue] = useState(fallback);
  const changed = useRef(false);
  const parse = useRef(read);
  useEffect(() => {
    parse.current = read;
  });
  useEffect(() => {
    readSetting<unknown>(db, key, undefined).then(
      (saved) => {
        // A choice made before the read came back wins.
        if (!changed.current && saved !== undefined) setValue(parse.current(saved));
      },
      () => {},
    );
  }, [db, key]);
  const choose = useCallback(
    (next: T) => {
      changed.current = true;
      setValue(next);
      writeSetting(db, key, next).catch((reason: unknown) => console.warn(`Could not save the ${key} choice`, reason));
    },
    [db, key],
  );
  return [value, choose];
}
