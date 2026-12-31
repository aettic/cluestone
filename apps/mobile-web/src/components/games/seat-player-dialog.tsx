import { type SeatColor, seatColors } from '@cluestone/domain';
import { type SeatPlayer, createFriend, createOpponentDeck } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import { ArtImage } from '@/components/art-image';
import { useDatabase } from '@/data/database';
import { ChevronLeft, Layers, Plus, UserPlus } from 'lucide-react-native';
import { type ReactNode, createContext, useContext, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ProfileAvatar } from '@/components/profile-avatar';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { Drawer } from '@/components/drawer';
import { TextField } from '@/components/text-field';
import { loadTableOptions } from '@/data/games';
import { useQuery } from '@/data/use-query';
import { ColorWheel, WheelDisc } from '@/components/color-wheel';
import { radius, seatColorValue, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

const ids = { newId: randomUUID, now: () => new Date() };
const message = (reason: unknown) => describeError(reason);

/**
 * Chooses who sits in a seat and which deck they play, in two steps: first
 * the player, from a grid of you and your friends; then one of that player's
 * decks, as tiles with their art. Choosing a deck finishes. A new friend, or a
 * friend's new deck, can be added by name along the way.
 */
export function SeatPlayerDialog({
  title,
  current,
  onChoose,
  onClose,
  drawer,
  onMakeActive,
  activeSeat,
  seatColor,
  onColor,
}: {
  title: string;
  current?: SeatPlayer | null;
  /** Null clears the seat. color: the chosen player's own color when no deck was picked, for a seat to start in. */
  onChoose: (player: SeatPlayer | null, color?: string | null) => void;
  onClose: () => void;
  /** The live tracker: a Make active button replaces Nobody, which makes this seat's player the one whose turn it is. */
  onMakeActive?: () => void;
  /** This seat is already the active player. */
  activeSeat?: boolean;
  /** The seat's color, with the color button in front of the player circles; onColor picks a new one (a seat that had it moves to a free default). */
  seatColor?: SeatColor;
  onColor?: (color: SeatColor) => void;
  /** A drawer instead of a centered dialog: from which edge it slides in, and whether it fills only its parent (a seat). */
  drawer?: { from: 'top' | 'bottom'; inline?: boolean; topInset?: number; color?: string; open?: boolean; onClosed?: () => void };
}) {
  const db = useDatabase();
  const colors = usePalette();
  const { data, error, reload } = useQuery(() => loadTableOptions(db), 'table-options');
  /** The player whose decks are showing; undefined while choosing the player. */
  const [player, setPlayer] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [problem, setProblem] = useState<string>();
  /** Choosing a color: the named choices, or the wheel. */
  const [coloring, setColoring] = useState<'choices' | 'wheel'>();
  const [wheelColor, setWheelColor] = useState<string>(seatColor ? seatColorValue(seatColor) : '#2f6fb3');

  const people = data ? [data.self, ...data.friends] : [];
  const chosen = people.find((profile) => profile.id === player);
  const own = !!data && player === data.self.id;

  const add = async () => {
    try {
      setProblem(undefined);
      if (!player) {
        const friend = await createFriend(db, newName, ids);
        setPlayer(friend.id);
      } else {
        const deck = await createOpponentDeck(db, player, { name: newName, commander: null, bracketLevel: null }, ids);
        onChoose({ profileId: player, opponentDeckId: deck });
        return;
      }
      setNewName('');
      setAdding(false);
      reload();
    } catch (reason) {
      setProblem(message(reason));
    }
  };
  const showPlayers = () => {
    setPlayer(undefined);
    setAdding(false);
    setNewName('');
  };

  const decks =
    !data || !player
      ? []
      : own
        ? data.decks
            .filter((deck) => deck.status !== 'archived' || deck.id === current?.deckId)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((deck) => ({ id: deck.id, name: deck.name, detail: deck.commander_names, selected: current?.deckId === deck.id }))
        : data.opponentDecks
            .filter((deck) => deck.guest_profile_id === player)
            .map((deck) => ({ id: deck.id, name: deck.name, detail: null, selected: current?.opponentDeckId === deck.id }));

  const heading = chosen ? `${title} · ${chosen.display_name}` : title;
  const body = (
    <>
      {error && <DialogText muted>Couldn’t load the players: {error}</DialogText>}
      {coloring === 'choices' && onColor && (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setColoring(undefined)} style={styles.back} hitSlop={8}>
            <ChevronLeft size={18} color={colors.tint} />
            <Text style={[styles.backText, { color: colors.tint }]}>Back</Text>
          </Pressable>
          <DialogText muted>Seat color</DialogText>
          <Choices line={!!drawer}>
            {seatColors.map((name) => (
              <Tile key={name} label={name[0]!.toUpperCase() + name.slice(1)} selected={seatColor === name} onPress={() => { onColor(name); setColoring(undefined); }} style={styles.playerTile}>
                <View style={[styles.avatar, { backgroundColor: seatColorValue(name) }]} />
                <Text style={[styles.playerName, { color: colors.text }]}>{name[0]!.toUpperCase() + name.slice(1)}</Text>
              </Tile>
            ))}
            <Tile label="Custom color" selected={!!seatColor && !(seatColors as readonly string[]).includes(seatColor)} onPress={() => setColoring('wheel')} style={styles.playerTile}>
              <View style={styles.avatar}>
                <WheelDisc size={56} />
              </View>
              <Text style={[styles.playerName, { color: colors.text }]}>Custom</Text>
            </Tile>
          </Choices>
        </>
      )}
      {coloring === 'wheel' && onColor && (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to colors" onPress={() => setColoring('choices')} style={styles.back} hitSlop={8}>
            <ChevronLeft size={18} color={colors.tint} />
            <Text style={[styles.backText, { color: colors.tint }]}>Colors</Text>
          </Pressable>
          <ColorWheel value={wheelColor} onChange={setWheelColor} size={drawer ? 150 : 220} />
          <View style={styles.row}>
            <View style={[styles.avatar, { backgroundColor: wheelColor }]} />
            <DialogButton label="Use this color" onPress={() => { onColor(wheelColor as SeatColor); setColoring(undefined); }} />
          </View>
        </>
      )}
      {data && !player && !coloring && (
        <>
          <DialogText muted>Who’s sitting here?</DialogText>
          <Choices line={!!drawer}>
            {onColor && seatColor && (
              <Tile label="Seat color" onPress={() => setColoring('choices')} style={styles.playerTile}>
                <View style={[styles.avatar, { backgroundColor: seatColorValue(seatColor) }]} />
                <Text style={[styles.playerName, { color: colors.textMuted }]}>Color</Text>
              </Tile>
            )}
            {people.map((profile) => (
              <PlayerTile
                key={profile.id}
                name={profile.display_name}
                art={data.profileArt.get(profile.id)}
                color={profile.color}
                selected={current?.profileId === profile.id}
                onPress={() => setPlayer(profile.id)}
              />
            ))}
            <Tile label="Add friend" onPress={() => setAdding(true)} style={styles.playerTile}>
              <View style={[styles.avatar, { backgroundColor: colors.surfaceRaised }]}>
                <UserPlus size={24} color={colors.textMuted} />
              </View>
              <Text style={[styles.playerName, { color: colors.textMuted }]}>Add friend</Text>
            </Tile>
          </Choices>
        </>
      )}
      {data && player && !coloring && (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to players" onPress={showPlayers} style={styles.back} hitSlop={8}>
            <ChevronLeft size={18} color={colors.tint} />
            <Text style={[styles.backText, { color: colors.tint }]}>Players</Text>
          </Pressable>
          <DialogText muted>{own ? 'Which of your decks?' : `Which of ${chosen?.display_name ?? 'their'}’s decks?`}</DialogText>
          {own && decks.length === 0 && <DialogText muted>You have no decks yet. Make one in Decks.</DialogText>}
          <Choices line={!!drawer}>
            {decks.map((deck) => (
              <DeckTile
                key={deck.id}
                name={deck.name}
                detail={deck.detail}
                art={data.art.get(deck.id)}
                selected={deck.selected}
                onPress={() => onChoose(own ? { profileId: player, deckId: deck.id } : { profileId: player, opponentDeckId: deck.id })}
              />
            ))}
            <IconDeckTile label="No deck" onPress={() => onChoose({ profileId: player }, chosen?.color)}>
              <Layers size={26} color={colors.textMuted} />
            </IconDeckTile>
            {!own && (
              <IconDeckTile label="Add deck" onPress={() => setAdding(true)}>
                <Plus size={26} color={colors.textMuted} />
              </IconDeckTile>
            )}
          </Choices>
        </>
      )}
      {adding && (
        <View style={styles.row}>
          <View style={styles.grow}>
            <TextField
              label={player ? 'Deck name' : 'New friend’s name'}
              value={newName}
              onChangeText={setNewName}
              onSubmitEditing={() => void add()}
              autoFocus
              error={problem}
            />
          </View>
          <DialogButton label="Add" disabled={!newName.trim()} onPress={() => void add()} />
        </View>
      )}
      <DialogActions>
        {onMakeActive ? (
          <DialogButton label={activeSeat ? 'Active' : 'Make active'} disabled={activeSeat} onPress={onMakeActive} />
        ) : (
          <DialogButton label="Nobody" disabled={!current} onPress={() => onChoose(null)} />
        )}
        <DialogButton label="Cancel" onPress={onClose} />
      </DialogActions>
    </>
  );
  return drawer ? (
    <Drawer title={heading} onClose={onClose} from={drawer.from} inline={drawer.inline} topInset={drawer.topInset} color={drawer.color} open={drawer.open} onClosed={drawer.onClosed}>
      {body}
    </Drawer>
  ) : (
    <Dialog title={heading} onClose={onClose} maxWidth={620}>
      {body}
    </Dialog>
  );
}

function Tile({
  label,
  onPress,
  selected,
  style,
  children,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  style: object | object[];
  children: ReactNode;
}) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, style, { borderColor: selected ? colors.accent : 'transparent' }, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

function PlayerTile({
  name,
  art,
  color,
  selected,
  onPress,
}: {
  name: string;
  art?: string;
  color: string | null;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = usePalette();
  return (
    <Tile label={name} selected={selected} onPress={onPress} style={styles.playerTile}>
      <ProfileAvatar art={art} color={color} />
      <Text numberOfLines={1} style={[styles.playerName, { color: colors.text }]}>
        {name}
      </Text>
    </Tile>
  );
}

function DeckTile({
  name,
  detail,
  art,
  selected,
  onPress,
}: {
  name: string;
  detail: string | null;
  art?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = usePalette();
  const size = useArtSize();
  const artStyle = size ? { height: size.height, aspectRatio: undefined } : null;
  return (
    <Tile label={name} selected={selected} onPress={onPress} style={[styles.deckTile, size && { width: size.width }]}>
      {art ? (
        <View style={[styles.art, artStyle]}>
          <ArtImage source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        </View>
      ) : (
        <View style={[styles.art, styles.empty, artStyle, { backgroundColor: colors.surfaceRaised }]}>
          <Layers size={26} color={colors.textMuted} />
        </View>
      )}
      <Text numberOfLines={2} style={[styles.deckName, { color: colors.text }]}>
        {name}
      </Text>
      {detail ? (
        <Text numberOfLines={1} style={[styles.deckDetail, { color: colors.textMuted }]}>
          {detail}
        </Text>
      ) : null}
    </Tile>
  );
}

/** A deck tile with an icon in place of art: No deck, Add deck. */
function IconDeckTile({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  const colors = usePalette();
  const size = useArtSize();
  return (
    <Tile label={label} onPress={onPress} style={[styles.deckTile, size && { width: size.width }]}>
      <View style={[styles.art, styles.empty, size && { height: size.height, aspectRatio: undefined }, { backgroundColor: colors.surfaceRaised }]}>
        {children}
      </View>
      <Text style={[styles.deckName, { color: colors.textMuted }]}>{label}</Text>
    </Tile>
  );
}

/** In a drawer the tiles share one short line, so deck art shrinks to leave room for the name. */
const LineHeight = createContext<number | null>(null);
// Room the tile spends on its border, padding, gaps and a two-line name plus the commander line.
const TILE_TEXT = 4 + 8 + 8 + 36 + 16;

/** How big a deck's art is: full size in a dialog, scaled down to what a drawer's line leaves. */
function useArtSize() {
  const line = useContext(LineHeight);
  if (line === null) return null;
  const h = Math.max(36, Math.min(116, line - TILE_TEXT));
  return { height: h, width: Math.max(112, Math.round(h * 1.45)) };
}

/** The tiles to pick from: a wrapping grid in a dialog, a single sideways-scrolling line in a drawer. */
function Choices({ line, children }: { line: boolean; children: ReactNode }) {
  const [height, setHeight] = useState<number | null>(null);
  return line ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.lineScroll}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      contentContainerStyle={styles.line}>
      <LineHeight.Provider value={height}>{children}</LineHeight.Provider>
    </ScrollView>
  ) : (
    <View style={styles.grid}>{children}</View>
  );
}

const styles = StyleSheet.create({
  lineScroll: { flex: 1, minHeight: 0 },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { borderRadius: radius.md, borderWidth: 2, padding: spacing.xs, gap: spacing.xs },
  pressed: { opacity: 0.7 },
  playerTile: { width: 92, alignItems: 'center' },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  playerName: { fontSize: 14, fontWeight: '600', textAlign: 'center', maxWidth: '100%' },
  deckTile: { width: 168 },
  art: { width: '100%', aspectRatio: 1.45, borderRadius: radius.sm },
  empty: { alignItems: 'center', justifyContent: 'center' },
  deckName: { fontSize: 14, fontWeight: '700' },
  deckDetail: { fontSize: 12 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
  backText: { fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  grow: { flex: 1 },
});
