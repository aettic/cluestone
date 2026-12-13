import { type ProfileRow, latestVersion, schemaVersion } from '@cluestone/db';
import Constants from 'expo-constants';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { Body, Card, Screen } from '@/components/screen';
import { readSelfProfile } from '@/data/database';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const [status, setStatus] = useState<{ version: number; profile: ProfileRow | null } | undefined>();
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    Promise.all([schemaVersion(db), readSelfProfile(db)])
      .then(([version, profile]) => setStatus({ version, profile }))
      .catch((reason: unknown) => setError(String(reason)));
  }, [db]);

  return (
    <Screen title="Settings">
      <Card>
        <Body>Your profile: {status?.profile?.display_name ?? '…'}</Body>
        <Body muted>Everything is stored on this device. Sign-in and sync come later and stay optional.</Body>
      </Card>
      <Card>
        <Body>
          {error
            ? `Database problem: ${error}`
            : status
              ? `Database ready (schema ${status.version} of ${latestVersion})`
              : 'Opening database…'}
        </Body>
        <Body muted>App version {Constants.expoConfig?.version ?? 'unknown'}</Body>
      </Card>
      <Card>
        <Body muted>
          Cluestone is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards.
          Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
        </Body>
      </Card>
    </Screen>
  );
}
