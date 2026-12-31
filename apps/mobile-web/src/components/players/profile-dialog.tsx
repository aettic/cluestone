import { type ProfileRow, getCards, playerNameLimit, renameProfile, saveCards, setProfileLook } from '@cluestone/db';
import { type PrintedCard, seatColors } from '@cluestone/domain';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ArtworkPicker } from '@/components/deck/artwork-picker';
import { ColorWheel, WheelDisc } from '@/components/color-wheel';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import { ProfileAvatar } from '@/components/profile-avatar';
import { TextField } from '@/components/text-field';
import { useDatabase } from '@/data/database';
import { radius, seatColorValue, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A player's name, picture and color: yours (Settings) or a friend's. The picture is a card's art, found with
 * the same card search as deck artwork, and always shows as a circle. The color is the player's seat color when
 * no deck is chosen, and tints their circle while they have no picture.
 */
export function ProfileDialog({
  profile,
  title,
  onClose,
  onSaved,
  onRemove,
  removeLabel,
}: {
  profile: ProfileRow;
  title: string;
  onClose: () => void;
  onSaved: () => void;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const db = useDatabase();
  const colors = usePalette();
  const [name, setName] = useState(profile.display_name);
  const [art, setArt] = useState<PrintedCard | undefined>();
  const [artId, setArtId] = useState<string | null>(profile.art);
  // The real printing behind the art, to keep in the card cache (a back-face artwork has its own id).
  const [artSource, setArtSource] = useState<PrintedCard>();
  const [color, setColor] = useState<string | null>(profile.color);
  const [wheel, setWheel] = useState(false);
  const [choosingArt, setChoosingArt] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!profile.art) return;
    void getCards(db, [profile.art]).then((cards) => setArt(cards.get(profile.art!)));
  }, [db, profile.art]);

  const save = async () => {
    try {
      if (name.trim() !== profile.display_name) await renameProfile(db, profile.id, name);
      if (artSource) await saveCards(db, [artSource]);
      await setProfileLook(db, profile.id, { art: artId, color });
      onSaved();
    } catch (reason) {
      setError(describeError(reason));
    }
  };
  const named = (value: string) => value[0]!.toUpperCase() + value.slice(1);
  const custom = color !== null && !(seatColors as readonly string[]).includes(color);

  return (
    <>
      <Dialog title={title} onClose={onClose}>
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose picture" onPress={() => setChoosingArt(true)}>
            <ProfileAvatar art={artId ? art?.artCrop : undefined} color={color} size={72} />
          </Pressable>
          <View style={styles.grow}>
            <DialogButton label={artId ? 'Change picture' : 'Choose picture'} onPress={() => setChoosingArt(true)} />
            {artId && (
              <DialogButton
                label="Remove picture"
                onPress={() => {
                  setArtId(null);
                  setArt(undefined);
                  setArtSource(undefined);
                }}
              />
            )}
          </View>
        </View>
        <TextField
          label="Name"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setError(undefined);
          }}
          maxLength={playerNameLimit}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          error={error}
        />
        <DialogText muted>Color</DialogText>
        <View style={styles.swatches}>
          <Swatch label="No color" selected={color === null} onPress={() => setColor(null)}>
            <View style={[styles.dot, { backgroundColor: colors.surfaceRaised }]} />
          </Swatch>
          {seatColors.map((name) => (
            <Swatch key={name} label={named(name)} selected={color === name} onPress={() => setColor(name)}>
              <View style={[styles.dot, { backgroundColor: seatColorValue(name) }]} />
            </Swatch>
          ))}
          <Swatch label="Custom color" selected={custom} onPress={() => { setWheel(true); if (color === null) setColor('#2f6fb3'); }}>
            <View style={styles.dot}>
              <WheelDisc size={32} />
            </View>
          </Swatch>
        </View>
        {wheel && <ColorWheel value={color ?? '#2f6fb3'} onChange={setColor} size={180} />}
        <DialogText muted>Their seat starts in this color when no deck is chosen.</DialogText>
        {onRemove && (
          <DialogActions>
            <DialogButton label={removeLabel ?? 'Remove'} kind="warning" onPress={onRemove} />
          </DialogActions>
        )}
        <DialogActions>
          <DialogButton label="Cancel" onPress={onClose} />
          <DialogButton label="Save" save kind="primary" disabled={!name.trim()} onPress={() => void save()} />
        </DialogActions>
      </Dialog>
      {choosingArt && (
        <ArtworkPicker
          commanders={[]}
          onChoose={async (artwork, printing) => {
            setArt(artwork);
            setArtId(artwork.id);
            setArtSource(printing);
          }}
          onUseCommander={async () => {}}
          onClose={() => setChoosingArt(false)}
        />
      )}
    </>
  );
}

function Swatch({ label, selected, onPress, children }: { label: string; selected: boolean; onPress: () => void; children: React.ReactNode }) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.swatch, { borderColor: selected ? colors.accent : 'transparent' }]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { borderWidth: 2, borderRadius: radius.md, padding: 3 },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
