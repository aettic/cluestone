import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { readSelfProfile } from '@/data/database';

/** Your profile's id, once the database has given it. */
export function useSelfProfileId(): string | undefined {
  const db = useSQLiteContext();
  const [id, setId] = useState<string>();
  useEffect(() => {
    readSelfProfile(db).then((profile) => setId(profile?.id));
  }, [db]);
  return id;
}
