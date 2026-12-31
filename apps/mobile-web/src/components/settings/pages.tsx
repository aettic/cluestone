import { type ProfileRow, getCards, latestVersion, schemaVersion } from '@cluestone/db';
import Constants from 'expo-constants';
import { Moon, Sun, SunMoon } from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';

import { useAppSettings } from '@/components/app-settings';
import { CardRoleSettings } from '@/components/deck/role-settings';
import { CustomStatusSettings } from '@/components/deck/status-settings';
import { ErrorDetails, errorText } from '@/components/error-details';
import { ObsidianGamesImport } from '@/components/games/obsidian-import';
import { ProfileDialog } from '@/components/players/profile-dialog';
import { ProfileAvatar } from '@/components/profile-avatar';
import { useProppedUp } from '@/components/propped-up';
import { Body, Card } from '@/components/screen';
import { SegmentedSwitch } from '@/components/segmented-switch';
import type { SettingsCategory } from '@/components/settings/categories';
import { SyncCard } from '@/components/sync/sync-card';
import { tentMinAngle } from '@/components/tent-pose';
import { useTrackerSettings } from '@/components/tracker-settings';
import { isIPhoneDuo } from '@/components/use-small-screen';
import { readSelfProfile, useDatabase } from '@/data/database';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { useHinge } from '../../../modules/duo-hinge';

const appearanceOptions = [
  { key: 'system', label: 'Same as system', Icon: SunMoon },
  { key: 'light', label: 'Light', Icon: Sun },
  { key: 'dark', label: 'Dark', Icon: Moon },
] as const;

const deckBannerOptions = [
  { key: 'off', label: 'Off' },
  { key: 'always', label: 'Always' },
  { key: 'custom', label: 'Custom art only' },
] as const;

const currencyOptions = [
  { key: 'usd', label: 'US dollars ($)' },
  { key: 'eur', label: 'Euros (€)' },
] as const;

/** The cards of one Settings page. */
export function SettingsCards({ category }: { category: SettingsCategory }) {
  switch (category) {
    case 'general':
      return <GeneralCards />;
    case 'play':
      return <PlayCards />;
    case 'decks':
      return <DeckCards />;
    case 'account':
      return <AccountCards />;
    case 'about':
      return <AboutCards />;
  }
}

/** A label and its explanation at the left, a switch at the right. */
function SwitchCard({ label, children, value, onChange }: { label: string; children: ReactNode; value: boolean; onChange: (value: boolean) => void }) {
  const colors = usePalette();
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Body>{label}</Body>
          <Body muted>{children}</Body>
        </View>
        <Switch
          accessibilityLabel={label}
          value={value}
          onValueChange={onChange}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
          {...{ activeThumbColor: '#fff' }}
        />
      </View>
    </Card>
  );
}

function GeneralCards() {
  const { appearance, setAppearance, currency, setCurrency, seenTips, resetTips } = useAppSettings();
  const colors = usePalette();
  return (
    <>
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
      {isIPhoneDuo && <TentArtCard />}
    </>
  );
}

function TentArtCard() {
  const { tentArtSlideshow, setTentArtSlideshow } = useAppSettings();
  const colors = usePalette();
  const hinge = useHinge(tentArtSlideshow);
  const motion = useProppedUp(tentArtSlideshow);
  const window = useWindowDimensions();
  return (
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
  );
}

function PlayCards() {
  const [tracker, setTracker] = useTrackerSettings();
  return (
    <>
    <SwitchCard
      label="Sync commander damage with life"
      value={tracker.syncCommanderDamage}
      onChange={(syncCommanderDamage) => setTracker({ ...tracker, syncCommanderDamage })}>
      When commander damage goes up, life goes down by the same amount. On by default.
    </SwitchCard>
    <SwitchCard
      label="Track turns"
      value={tracker.turnTracking}
      onChange={(turnTracking) => setTracker({ ...tracker, turnTracking })}>
      Shows whose turn it is, the round and the turn button. New games start this way, and a game can turn it off in the
      tracker&apos;s Settings. On by default.
    </SwitchCard>
    <SwitchCard
      label="Show turn time"
      value={tracker.showTurnTimer}
      onChange={(showTurnTimer) => setTracker({ ...tracker, showTurnTimer })}>
      Shows how long the current turn has lasted, beside the center button of the tracker. Needs turn tracking. Off by default.
    </SwitchCard>
    </>
  );
}

function DeckCards() {
  const { showArchivedDecks, setShowArchivedDecks, hideUniversesBeyond, setHideUniversesBeyond, deckBanner, setDeckBanner } = useAppSettings();
  return (
    <>
      <SwitchCard label="Show archived decks" value={showArchivedDecks} onChange={setShowArchivedDecks}>
        Decks you mark as Archived stay out of the Decks gallery unless this is on. Off by default.
      </SwitchCard>
      <SwitchCard label="Hide Universes Beyond printings" value={hideUniversesBeyond} onChange={setHideUniversesBeyond}>
        Card searches and printing lists start with Universes Beyond printings hidden. Each search has its own switch to show them for a
        while. Off by default.
      </SwitchCard>
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Body>Deck artwork background</Body>
            <Body muted>
              The faded artwork behind a deck’s page. Always shows it, using the commander’s art unless you chose other artwork. Custom
              art only shows it just for decks where you chose artwork other than the commander’s. Always by default.
            </Body>
          </View>
        </View>
        <SegmentedSwitch options={deckBannerOptions} value={deckBanner} onChange={setDeckBanner} />
      </Card>
      <Card>
        <Body>Card statuses</Body>
        <CustomStatusSettings />
      </Card>
      <Card>
        <Body>Card roles</Body>
        <CardRoleSettings />
      </Card>
    </>
  );
}

/** What the on-device database says: its version and the profile (your name). */
function useDatabaseStatus() {
  const db = useDatabase();
  const [status, setStatus] = useState<{ version: number; profile: ProfileRow | null } | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    Promise.all([schemaVersion(db), readSelfProfile(db)])
      .then(([version, profile]) => setStatus({ version, profile }))
      .catch((reason: unknown) => {
        console.warn('Settings could not read the database', reason);
        setError(errorText(reason));
      });
  }, [db, loaded]);
  const reload = useCallback(() => setLoaded((count) => count + 1), []);
  return { db, status, error, reload };
}

function AccountCards() {
  const { db, status, reload } = useDatabaseStatus();
  const colors = usePalette();
  const [renaming, setRenaming] = useState(false);
  const [art, setArt] = useState<string>();
  const artId = status?.profile?.art;
  useEffect(() => {
    if (artId) void getCards(db, [artId]).then((cards) => setArt(cards.get(artId)?.artCrop));
  }, [db, artId]);
  return (
    <>
      <Card>
        <View style={styles.row}>
          {status?.profile && <ProfileAvatar art={artId ? art : undefined} color={status.profile.color} size={48} />}
          <View style={styles.rowText}>
            <Body>Your name: {status?.profile?.display_name ?? '…'}</Body>
            <Body muted>
              Shown on your seat and in your games, with your picture and color. Everything is stored on this device; signing in is optional.
            </Body>
          </View>
          {status?.profile && (
            <Pressable accessibilityRole="button" accessibilityLabel="Edit your profile" onPress={() => setRenaming(true)} hitSlop={8}>
              <Text style={[styles.link, { color: colors.tint }]}>Change</Text>
            </Pressable>
          )}
        </View>
      </Card>
      <SyncCard />
      <ObsidianGamesImport />
      {renaming && status?.profile && (
        <ProfileDialog
          profile={status.profile}
          title="Your profile"
          onClose={() => setRenaming(false)}
          onSaved={() => {
            setRenaming(false);
            reload();
          }}
        />
      )}
    </>
  );
}

function AboutCards() {
  const { status, error } = useDatabaseStatus();
  const colors = usePalette();
  return (
    <>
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
          onPress={() => Linking.openURL('https://cluestone.app/privacy')}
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
    </>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 16, fontWeight: '700' },
  linkButton: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1, gap: spacing.xs },
});
