import { type ProfileRow, latestVersion, renameProfile, schemaVersion } from '@cluestone/db';
import Constants from 'expo-constants';
import { useDatabase , readSelfProfile } from '@/data/database';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';

import { CustomStatusSettings } from '@/components/deck/status-settings';
import { CardRoleSettings } from '@/components/deck/role-settings';
import { ObsidianGamesImport } from '@/components/games/obsidian-import';
import { SyncCard } from '@/components/sync/sync-card';
import { NameDialog } from '@/components/players/friends';
import { useAppSettings } from '@/components/app-settings';
import { ErrorDetails, errorText } from '@/components/error-details';
import { Body, Card, Screen } from '@/components/screen';
import { useTrackerSettings } from '@/components/tracker-settings';
import { spacing } from '@/theme/colors';
import { isIPhoneDuo } from '@/components/use-small-screen';
import { useHinge } from '../../../../modules/duo-hinge';
import { tentMinAngle } from '@/components/tent-pose';
import { useProppedUp } from '@/components/propped-up';
import { Moon, Sun, SunMoon } from 'lucide-react-native';
import { SegmentedSwitch } from '@/components/segmented-switch';
import { usePalette } from '@/theme/use-palette';

const appearanceOptions = [
  { key: 'system', label: 'Same as system', Icon: SunMoon },
  { key: 'light', label: 'Light', Icon: Sun },
  { key: 'dark', label: 'Dark', Icon: Moon },
] as const;

const currencyOptions = [
  { key: 'usd', label: 'US dollars ($)' },
  { key: 'eur', label: 'Euros (€)' },
] as const;

export default function SettingsScreen() {
  const db = useDatabase();
  const [status, setStatus] = useState<{ version: number; profile: ProfileRow | null } | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [tracker, setTracker] = useTrackerSettings();
  const { appearance, setAppearance, showArchivedDecks, setShowArchivedDecks, hideUniversesBeyond, setHideUniversesBeyond, currency, setCurrency, tentArtSlideshow, setTentArtSlideshow, seenTips, resetTips } = useAppSettings();
  const colors = usePalette();
  const hinge = useHinge(isIPhoneDuo && tentArtSlideshow);
  const motion = useProppedUp(isIPhoneDuo && tentArtSlideshow);
  const window = useWindowDimensions();
  const [renaming, setRenaming] = useState(false);
  const [loaded, setLoaded] = useState(0);

  useEffect(() => {
    Promise.all([schemaVersion(db), readSelfProfile(db)])
      .then(([version, profile]) => setStatus({ version, profile }))
      .catch((reason: unknown) => {
        console.warn('Settings could not read the database', reason);
        setError(errorText(reason));
      });
  }, [db, loaded]);

  return (
    <Screen title="Settings">
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Show tips again</Body>
            <Body muted>Brings back the welcome and the one-time tips on each screen.</Body>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Show tips again"
            disabled={seenTips.length === 0}
            onPress={resetTips}
            style={({ pressed }) => [{ opacity: seenTips.length === 0 ? 0.4 : pressed ? 0.7 : 1 }]}>
            <Text style={{ color: colors.tint, fontWeight: '600', fontSize: 16 }}>Show again</Text>
          </Pressable>
        </View>
      </Card>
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
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Appearance</Body>
            <Body muted>Same as system follows your device’s light or dark setting. Or always use one of them.</Body>
          </View>
        </View>
        <SegmentedSwitch options={appearanceOptions} value={appearance} onChange={setAppearance} />
      </Card>
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Card prices</Body>
            <Body muted>Price estimates from Scryfall, updated daily. They are rough guides, not offers to buy or sell.</Body>
          </View>
        </View>
        <SegmentedSwitch options={currencyOptions} value={currency} onChange={setCurrency} />
      </Card>
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Show archived decks</Body>
            <Body muted>Decks you mark as Archived stay out of the Decks gallery unless this is on. Off by default.</Body>
          </View>
          <Switch
            accessibilityLabel="Show archived decks"
            value={showArchivedDecks}
            onValueChange={setShowArchivedDecks}
            trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
            thumbColor="#fff"
            {...{ activeThumbColor: '#fff' }}
          />
        </View>
      </Card>
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Hide Universes Beyond printings</Body>
            <Body muted>
              Card searches and printing lists start with Universes Beyond printings hidden. Each search has its own switch to show them
              for a while. Off by default.
            </Body>
          </View>
          <Switch
            accessibilityLabel="Hide Universes Beyond printings"
            value={hideUniversesBeyond}
            onValueChange={setHideUniversesBeyond}
            trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
            thumbColor="#fff"
            {...{ activeThumbColor: '#fff' }}
          />
        </View>
      </Card>
      {isIPhoneDuo && (
        <Card>
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Body>Card art in tent pose</Body>
              <Body muted>
                Stand your iPhone Duo like a tent and the outer screen shows a slideshow of random card art from Scryfall, with the card’s
                name and artist. Tap it to go back to the app. On by default.
              </Body>
            </View>
            <Switch
              accessibilityLabel="Card art in tent pose"
              value={tentArtSlideshow}
              onValueChange={setTentArtSlideshow}
              trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
              thumbColor="#fff"
              {...{ activeThumbColor: '#fff' }}
            />
          </View>
          {tentArtSlideshow && (
            <Body muted>
              Hinge reading: {hinge.status}, {Math.round((hinge.angle * 180) / Math.PI)}°. Window {Math.round(window.width)}×
              {Math.round(window.height)}. Tent pose needs “closed” over {Math.round((tentMinAngle * 180) / Math.PI)}° and a wider-than-tall window,
              standing up and still (now: {motion.available ? `${Math.round(motion.upright * 100)}% upright, ${motion.still ? 'still' : 'moving'}, ${motion.propped ? 'propped' : 'not propped'}` : 'no motion sensor'}).
              {hinge.status === 'unknown' ? ' “unknown” means this build has no hinge support: rebuild the dev client with Xcode 27.1 or later.' : ''}
            </Body>
          )}
        </Card>
      )}
      <Card>
        <Body>Card statuses</Body>
        <CustomStatusSettings />
      </Card>
      <Card>
        <Body>Card roles</Body>
        <CardRoleSettings />
      </Card>
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Your name: {status?.profile?.display_name ?? '…'}</Body>
            <Body muted>
              Shown on your seat and in your games. Everything is stored on this device; signing in is optional.
            </Body>
          </View>
          {status?.profile && (
            <Pressable accessibilityRole="button" accessibilityLabel="Change your name" onPress={() => setRenaming(true)} hitSlop={8}>
              <Text style={[styles.link, { color: colors.tint }]}>Change</Text>
            </Pressable>
          )}
        </View>
      </Card>
      <SyncCard />
      <ObsidianGamesImport />
      <Card>
        <Body>
          {error
            ? "Couldn't read the app's database here. Your data is safe; try reopening Cluestone."
            : status
              ? `Database ready (schema ${status.version} of ${latestVersion})`
              : 'Opening database…'}
        </Body>
        <ErrorDetails detail={error} />
        <Body muted>App version {Constants.expoConfig?.version ?? 'unknown'}</Body>
      </Card>
      <Card>
        <Body muted>
          Cluestone is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the
          materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
        </Body>
      </Card>
      <Card>
        <Body muted>Cluestone uses Scryfall images and data, with permission, under Scryfall’s API terms.</Body>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Scryfall API terms"
          onPress={() => Linking.openURL('https://scryfall.com/docs/api')}
          style={styles.linkButton}>
          <Text style={[styles.link, { color: colors.tint }]}>scryfall.com/docs/api</Text>
        </Pressable>
      </Card>
      <Card>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Privacy policy"
          onPress={() => Linking.openURL('https://cluestoneapp.com/privacy')}
          style={styles.linkButton}>
          <Text style={[styles.link, { color: colors.tint }]}>Privacy policy</Text>
        </Pressable>
      </Card>
      <Card>
        <Body muted>Icons by Lucide, used under the ISC License.</Body>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Lucide license"
          onPress={() => Linking.openURL('https://lucide.dev/license')}
          style={styles.linkButton}>
          <Text style={[styles.link, { color: colors.tint }]}>Lucide license</Text>
        </Pressable>
      </Card>
      {renaming && status?.profile && (
        <NameDialog
          title="Your name"
          initial={status.profile.display_name}
          action="Save"
          onClose={() => setRenaming(false)}
          onSave={async (name) => {
            if (status.profile) await renameProfile(db, status.profile.id, name);
            setRenaming(false);
            setLoaded((count) => count + 1);
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 16, fontWeight: '700' },
  linkButton: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1, gap: spacing.xs },
});
