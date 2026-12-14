import { useDatabase , readSelfProfile } from '@/data/database';
import { useEffect, useState } from 'react';


/** Your profile's id, once the database has given it. */
export function useSelfProfileId(): string | undefined {
  const db = useDatabase();
  const [id, setId] = useState<string>();
  useEffect(() => {
    readSelfProfile(db).then((profile) => setId(profile?.id));
  }, [db]);
  return id;
}
