import { type ProfileRow, latestVersion, schemaVersion } from '@cluestone/db';
import Constants from 'expo-constants';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Body, Card, Screen } from '@/components/screen';
import { useTrackerSettings } from '@/components/tracker-settings';
import { readSelfProfile } from '@/data/database';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const [status, setStatus] = useState<{ version: number; profile: ProfileRow | null } | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [tracker, setTracker] = useTrackerSettings();
  const colors = usePalette();

  useEffect(() => {
    Promise.all([schemaVersion(db), readSelfProfile(db)])
      .then(([version, profile]) => setStatus({ version, profile }))
      .catch((reason: unknown) => setError(String(reason)));
  }, [db]);

  return (
    <Screen title="Settings">
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Sync commander damage with life</Body>
            <Body muted>When commander damage goes up, life goes down by the same amount. On by default.</Body>
          </View>
          <Switch
            accessibilityLabel="Sync commander damage with life"
            value={tracker.syncCommanderDamage}
            onValueChange={(syncCommanderDamage) => setTracker({ ...tracker, syncCommanderDamage })}
            trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
            thumbColor="#fff"
            {...{ activeThumbColor: '#fff' }}
          />
        </View>
      </Card>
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
          Cluestone is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the
          materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
        </Body>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1, gap: spacing.xs },
});
