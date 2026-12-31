import { PendingGamesBanner } from '@/components/games/pending-games';
import {
  type OpponentDeckFields,
  type OpponentDeckRow,
  type ProfileRow,
  createFriend,
  createOpponentDeck,
  deleteFriend,
  deleteOpponentDeck,
  friendUsage,
  getCards,
  listFriends,
  listOpponentDecks,
  playerNameLimit,
  saveCards,
  updateOpponentDeck,
} from '@cluestone/db';
import { type PrintedCard, parseArtworkId } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { ArtImage } from '@/components/art-image';
import { useDatabase } from '@/data/database';
import { Check, Image as ImageIcon, Layers, Link2, Send, Trash, UserPlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { type FriendsView, defaultFriendsView, noBracket, sortFriendDecks } from '@/components/deck/gallery-controls';
import { ArtworkPicker } from '@/components/deck/artwork-picker';
import { ArtistCredit } from '@/components/card-text';
import { NewTile } from '@/components/new-tile';
import { ArtBanner } from '@/components/deck/deck-dialogs';
import { useToolbarActions, useToolbarBack } from '@/components/toolbar-actions';
import { isNativeChrome } from '@/components/use-small-screen';
import { ConfirmDialog, Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { Body, Card } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { UniversesBeyondToggle, useHideUniversesBeyond } from '@/components/universes-beyond';
import { scryfall } from '@/data/scryfall';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';
import { ProfileDialog } from '@/components/players/profile-dialog';
import { ProfileAvatar } from '@/components/profile-avatar';
import { InviteDialog } from '@/components/players/invite-dialog';
import { refreshFriendDecks } from '@/sync/invites';
import { getSupabase } from '@/sync/supabase';
import { useSession } from '@/sync/use-session';

const ids = { newId: randomUUID, now: () => new Date() };

type Editing =
  | { kind: 'new-friend' }
  | { kind: 'rename'; friend: ProfileRow }
  | { kind: 'invite'; friend: ProfileRow }
  | { kind: 'remove'; friend: ProfileRow; games: number; decks: number }
  | { kind: 'deck'; friend: ProfileRow; deck?: OpponentDeckRow; commander?: PrintedCard; partner?: PrintedCard; artwork?: PrintedCard };

const message = (reason: unknown) => describeError(reason);

/**
 * The other players at your table and their decks. A friend's deck is only a
 * shortcut for picking it in the tracker and the game history: a name, the
 * commander (whose art shows on the tile) and a bracket, never a full list.
 */
export function Friends({ onPage, view = defaultFriendsView }: { onPage?: (open: boolean) => void; view?: FriendsView }) {
  const db = useDatabase();
  const [gridWidth, setGridWidth] = useState(0);
  const columns = Math.max(1, Math.floor((gridWidth + tileGap) / (minTileWidth + tileGap)));
  const tileWidth = gridWidth > 0 ? Math.floor((gridWidth - tileGap * (columns - 1)) / columns) : minTileWidth;
  const colors = usePalette();
  const { data, error, reload } = useQuery(async () => {
    const [friends, decks] = await Promise.all([listFriends(db), listOpponentDecks(db)]);
    const cards = await getCards(db, [
      ...decks.flatMap((deck) => [deck.commander, deck.partner_commander, deck.artwork].filter((id): id is string => id !== null)),
      ...friends.flatMap((friend) => (friend.art ? [friend.art] : [])),
    ]);
    return { friends, decks, cards };
  }, 'friends');
  const [editing, setEditing] = useState<Editing>();
  const close = () => setEditing(undefined);
  // A connected friend's decks stay up to date in your account: new decks, names and art come in when you open Friends.
  const session = useSession();
  const connected = data?.friends.filter((friend) => friend.linked_account_id).map((friend) => friend.id).join(',') ?? '';
  useEffect(() => {
    if (!session || !connected) return;
    void Promise.all(connected.split(',').map((id) => refreshFriendDecks(getSupabase(), id))).catch(() => {});
  }, [session, connected]);
  // Players in the chosen order, each with their decks sorted and filtered by bracket. While a bracket filter is on,
  // players with no deck that matches are left out.
  const filteringBrackets = view.brackets.length > 0;
  const shownFriends = (data?.friends ?? [])
    .map((friend) => {
      const own = (data?.decks ?? []).filter((deck) => deck.guest_profile_id === friend.id);
      const decks = filteringBrackets ? own.filter((deck) => view.brackets.includes(deck.bracket_level ?? noBracket)) : own;
      return { friend, total: own.length, decks: sortFriendDecks(decks, view.decks, view.decksDescending) };
    })
    .filter((entry) => !filteringBrackets || entry.decks.length > 0)
    .sort((a, b) => {
      const direction = view.playersDescending ? -1 : 1;
      return direction * (view.players === 'decks' ? a.total - b.total : a.friend.display_name.localeCompare(b.friend.display_name)) || a.friend.display_name.localeCompare(b.friend.display_name);
    });
  const deckPage = isNativeChrome && editing?.kind === 'deck';
  useEffect(() => {
    onPage?.(deckPage);
    return () => onPage?.(false);
  }, [deckPage, onPage]);

  return (
    <>
      <View style={[styles.list, deckPage && styles.hidden]}>
      <PendingGamesBanner />
      {error && <Body muted>Couldn’t load your friends: {error}</Body>}
      {data?.friends.length === 0 && (
        <Card>
          <Body>No friends yet.</Body>
          <Body muted>Add the people you play with, and their decks, to pick them when you start a game and see how you do against them.</Body>
        </Card>
      )}
      {shownFriends.map(({ friend, decks }) => (
        <View key={friend.id} style={styles.friend}>
          <View style={styles.friendHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${friend.display_name}`}
              onPress={() => setEditing({ kind: 'rename', friend })}
              style={styles.who}>
              <ProfileAvatar art={friend.art ? data?.cards.get(friend.art)?.artCrop : undefined} color={friend.color} size={32} />
              <Text style={[styles.friendName, { color: colors.text }]}>{friend.display_name}</Text>
            </Pressable>
            {friend.linked_account_id ? (
              <View style={styles.connected}>
                <Link2 size={14} color={colors.textMuted} />
                <Text style={[styles.connectedText, { color: colors.textMuted }]}>On Cluestone</Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Invite ${friend.display_name} to Cluestone`}
                onPress={() => setEditing({ kind: 'invite', friend })}
                hitSlop={8}
                style={({ pressed }) => [styles.invite, pressed && styles.pressed]}>
                <Send size={15} color={colors.textMuted} />
                <Text style={[styles.connectedText, { color: colors.textMuted }]}>Invite</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${friend.display_name}`}
              hitSlop={8}
              onPress={() =>
                void friendUsage(db, friend.id).then((usage) => setEditing({ kind: 'remove', friend, ...usage }))
              }
              style={({ pressed }) => pressed && styles.pressed}>
              <Trash size={18} color={colors.textMuted} />
            </Pressable>
          </View>
          <View style={styles.grid} onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
            {decks.map((deck) => {
                const commander = deck.commander ? data?.cards.get(deck.commander) : undefined;
                const artwork = deck.artwork ? data?.cards.get(deck.artwork) : undefined;
                const art = (artwork ?? commander)?.artCrop;
                return (
                  <Pressable
                    key={deck.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${friend.display_name}’s ${deck.name}`}
                    onPress={() => setEditing({ kind: 'deck', friend, deck, commander, partner: deck.partner_commander ? data?.cards.get(deck.partner_commander) : undefined, artwork })}
                    style={({ pressed }) => [
                      styles.tile,
                      { width: tileWidth, backgroundColor: colors.surface, borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}>
                    {art ? (
                      <ArtImage source={{ uri: art }} style={styles.art} contentFit="cover" cachePolicy="memory-disk" />
                    ) : (
                      <View style={[styles.art, { backgroundColor: colors.surfaceRaised }]}>
                        <Layers size={28} color={colors.textMuted} />
                      </View>
                    )}
                    <View style={styles.tileInfo}>
                      <Text numberOfLines={2} style={[styles.tileName, { color: colors.text }]}>
                        {deck.name}
                      </Text>
                      <Text numberOfLines={1} style={[styles.tileMeta, { color: colors.textMuted }]}>
                        {[deck.bracket_level ? `Bracket ${deck.bracket_level}` : undefined, commander?.name === deck.name ? undefined : commander?.name]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            <NewTile
              label={`Add a deck for ${friend.display_name}`}
              text="Add deck"
              onPress={() => setEditing({ kind: 'deck', friend })}
              style={{ width: tileWidth, height: 190 }}
            />
          </View>
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={() => setEditing({ kind: 'new-friend' })}
        style={({ pressed }) => [styles.addFriend, { backgroundColor: colors.tint }, pressed && styles.pressed]}>
        <UserPlus size={18} color="#fff" />
        <Text style={styles.addFriendText}>Add friend</Text>
      </Pressable>
      </View>

      {editing?.kind === 'invite' && <InviteDialog friend={editing.friend} onClose={close} />}
      {editing?.kind === 'new-friend' && (
        <NameDialog
          title="Add friend"
          action="Add"
          onClose={close}
          onSave={async (name) => {
            await createFriend(db, name, ids);
            close();
            reload();
          }}
        />
      )}
      {editing?.kind === 'rename' && (
        <ProfileDialog
          profile={editing.friend}
          title={editing.friend.display_name}
          onClose={close}
          onSaved={() => {
            close();
            reload();
          }}
          onRemove={async () => {
            const usage = await friendUsage(db, editing.friend.id);
            setEditing({ kind: 'remove', friend: editing.friend, ...usage });
          }}
          removeLabel="Remove friend"
        />
      )}
      {editing?.kind === 'remove' && (
        <ConfirmDialog
          title={`Remove ${editing.friend.display_name}?`}
          message={removeMessage(editing.decks, editing.games)}
          confirmLabel="Remove"
          onClose={close}
          onConfirm={async () => {
            await deleteFriend(db, editing.friend.id);
            close();
            reload();
          }}
        />
      )}
      {editing?.kind === 'deck' && (
        <OpponentDeckDialog
          friend={editing.friend}
          deck={editing.deck}
          commander={editing.commander}
          partner={editing.partner}
          artwork={editing.artwork}
          onClose={close}
          onSave={async (fields, cards) => {
            await saveCards(db, cards);
            if (editing.deck) await updateOpponentDeck(db, editing.deck.id, fields);
            else await createOpponentDeck(db, editing.friend.id, fields, ids);
            close();
            reload();
          }}
          onDelete={
            editing.deck
              ? async () => {
                  if (editing.deck) await deleteOpponentDeck(db, editing.deck.id);
                  close();
                  reload();
                }
              : undefined
          }
        />
      )}
    </>
  );
}

function removeMessage(decks: number, games: number): string {
  const deckText = decks === 0 ? 'no decks' : `${decks} deck${decks === 1 ? '' : 's'}`;
  const gameText = games === 0 ? 'has not played in any saved games' : `played in ${games} saved game${games === 1 ? '' : 's'}`;
  const kept = games === 0 ? '' : ' Those games keep their record and still show this friend’s name.';
  return `They have ${deckText} and ${gameText}. Their decks are removed.${kept}`;
}

/** A name to type, for a new friend or to rename one (or yourself). */
export function NameDialog({
  title,
  initial = '',
  action,
  onSave,
  onClose,
  onDelete,
  deleteLabel,
}: {
  title: string;
  initial?: string;
  action: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
  onDelete?: () => Promise<void>;
  deleteLabel?: string;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string>();
  const save = () => onSave(name).catch((reason: unknown) => setError(message(reason)));
  return (
    <Dialog title={title} onClose={onClose}>
      <TextField
        label="Name"
        value={name}
        onChangeText={(text) => {
          setName(text);
          setError(undefined);
        }}
        maxLength={playerNameLimit}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
        error={error}
      />
      {onDelete && (
        <DialogActions>
          <DialogButton
            label={deleteLabel ?? 'Remove'}
            kind="warning"
            onPress={() => onDelete().catch((reason: unknown) => setError(message(reason)))}
          />
        </DialogActions>
      )}
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton label={action} save={action === 'Save'} kind="primary" disabled={!name.trim()} onPress={save} />
      </DialogActions>
    </Dialog>
  );
}

/** A card search for a commander: type a name, tap a result. */
function CommanderSearch({ label, onChoose }: { label: string; onChoose: (card: PrintedCard) => void }) {
  const colors = usePalette();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<PrintedCard[]>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string>();
  const [hideUniversesBeyond, setHideUniversesBeyond] = useHideUniversesBeyond();

  const find = async (hide = hideUniversesBeyond) => {
    if (!search.trim()) return;
    setSearching(true);
    setError(undefined);
    try {
      const page = await scryfall.search(`${search} is:commander`, { hideUniversesBeyond: hide });
      setResults(page.cards.slice(0, 8));
    } catch (reason) {
      setError(message(reason));
    } finally {
      setSearching(false);
    }
  };
  return (
    <>
      <TextField
        label={label}
        clearable
        value={search}
        onChangeText={setSearch}
        onSubmitEditing={() => void find()}
        returnKeyType="search"
        autoCorrect={false}
        placeholder="Card name"
      />
      <UniversesBeyondToggle
        value={hideUniversesBeyond}
        onChange={(hide) => {
          setHideUniversesBeyond(hide);
          // Search again so the results follow the switch.
          if (results) void find(hide);
        }}
      />
      {searching && <ActivityIndicator />}
      {error && <DialogText>{error}</DialogText>}
      {results?.length === 0 && <DialogText muted>No commanders found.</DialogText>}
      {results?.map((card) => (
        <Pressable
          key={card.id}
          accessibilityRole="button"
          accessibilityLabel={`Choose ${card.name}`}
          onPress={() => {
            onChoose(card);
            setResults(undefined);
            setSearch('');
          }}
          style={({ pressed }) => [styles.result, { borderColor: colors.border }, pressed && styles.pressed]}>
          {card.artCrop && <ArtImage source={{ uri: card.artCrop }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />}
          <Text style={[styles.resultName, { color: colors.text }]}>{card.name}</Text>
        </Pressable>
      ))}
    </>
  );
}

function OpponentDeckDialog({
  friend,
  deck,
  commander: initialCommander,
  partner: initialPartner,
  artwork: initialArtwork,
  onSave,
  onClose,
  onDelete,
}: {
  friend: ProfileRow;
  deck?: OpponentDeckRow;
  commander?: PrintedCard;
  partner?: PrintedCard;
  artwork?: PrintedCard;
  /** cards: the commander and artwork cards to keep in the cache. */
  onSave: (fields: OpponentDeckFields, cards: PrintedCard[]) => Promise<void>;
  onClose: () => void;
  onDelete?: () => Promise<void>;
}) {
  const colors = usePalette();
  const [name, setName] = useState(deck?.name ?? '');
  const [bracket, setBracket] = useState<number | null>(deck?.bracket_level ?? null);
  const [commander, setCommander] = useState<PrintedCard | undefined>(initialCommander);
  const [commanderId, setCommanderId] = useState<string | null>(deck?.commander ?? null);
  // A deck with two commanders (Partner): the second one, found by search like the first.
  const [hasPartner, setHasPartner] = useState(!!deck?.partner_commander);
  const [partner, setPartner] = useState<PrintedCard | undefined>(initialPartner);
  // Other art for the tile; without it, the commander's art shows.
  const [artwork, setArtwork] = useState<PrintedCard | undefined>(initialArtwork);
  // The real printing behind the artwork, to keep in the card cache (a back-face artwork has its own id).
  const [artworkSource, setArtworkSource] = useState<PrintedCard | undefined>(
    initialArtwork && !parseArtworkId(initialArtwork.id).back ? initialArtwork : undefined,
  );
  const [choosingArt, setChoosingArt] = useState(false);
  const [error, setError] = useState<string>();

  const save = () =>
    onSave(
      {
        name: name.trim() || commander?.name || '',
        commander: commanderId,
        partnerCommander: hasPartner && partner ? partner.id : null,
        bracketLevel: bracket,
        artwork: artwork?.id ?? null,
      },
      [commander, hasPartner ? partner : undefined, artworkSource].filter((card): card is PrintedCard => card !== undefined),
    ).catch((reason: unknown) =>
      setError(message(reason)),
    );

  const confirmDelete = () => {
    const remove = () => void onDelete?.().catch((reason: unknown) => setError(message(reason)));
    if (Platform.OS === 'web') remove();
    else
      Alert.alert('Delete this deck?', 'It is removed from your friend’s decks. Games that used it keep their record.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: remove },
      ]);
  };
  // On iPhone Duo the deck fills the page, and its buttons are in the side bar: Back (cancel), Done,
  // then Delete as a trash.
  const canSave = !!name.trim() || !!commander;
  useToolbarBack(isNativeChrome ? { label: 'Back', sfSymbol: 'chevron.left', onPress: onClose } : undefined);
  useToolbarActions(
    isNativeChrome
      ? [
          { key: 'done', label: 'Done', Icon: Check, sfSymbol: 'checkmark', primary: true, disabled: !canSave, onPress: () => void save() },
          ...(onDelete
            ? [
                {
                  key: 'delete',
                  label: 'Delete deck',
                  Icon: Trash,
                  sfSymbol: 'trash' as const,
                  destructive: true,
                  onPress: confirmDelete,
                },
              ]
            : []),
        ]
      : [],
    `${deck?.id ?? 'new'} ${canSave} ${name} ${commanderId} ${hasPartner} ${partner?.id} ${bracket} ${artwork?.id}`,
  );

  const artCard = artwork ?? commander;
  const banner = <ArtBanner uri={(artwork ?? commander)?.artCrop} onPress={() => setChoosingArt(true)} />;
  const body = (
    <>
      {choosingArt && (
        <ArtworkPicker
          commanders={[
            ...(commander && commanderId ? [{ id: commanderId, card: commander, printing_id: commanderId }] : []),
            ...(hasPartner && partner ? [{ id: partner.id, card: partner, printing_id: partner.id }] : []),
          ]}
          onChoose={async (art, printing) => {
            setArtwork(art);
            setArtworkSource(printing);
          }}
          onUseCommander={async () => {
            setArtwork(undefined);
            setArtworkSource(undefined);
          }}
          onClose={() => setChoosingArt(false)}
        />
      )}
      <TextField label="Deck name" value={name} onChangeText={setName} maxLength={64} placeholder={commander?.name ?? 'Elfball'} />

      <DialogText muted>Commander</DialogText>
      {commander && (
        <View style={styles.chosen}>
          {commander.artCrop && <ArtImage source={{ uri: commander.artCrop }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />}
          <View style={styles.chosenInfo}>
            <Text style={[styles.resultName, { color: colors.text }]}>{commander.name}</Text>
            <ArtistCredit artist={commander.artist} />
          </View>
        </View>
      )}
      <CommanderSearch
        label="Find a commander"
        onChoose={(card) => {
          setCommander(card);
          setCommanderId(card.id);
        }}
      />

      <View style={styles.partnerRow}>
        <Text style={[styles.resultName, { color: colors.text }]}>Partner</Text>
        <Switch
          accessibilityLabel="Partner"
          value={hasPartner}
          onValueChange={setHasPartner}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
          {...{ activeThumbColor: '#fff' }}
        />
      </View>
      {hasPartner && (
        <>
          {partner && (
            <View style={styles.chosen}>
              {partner.artCrop && <ArtImage source={{ uri: partner.artCrop }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />}
              <View style={styles.chosenInfo}>
                <Text style={[styles.resultName, { color: colors.text }]}>{partner.name}</Text>
                <ArtistCredit artist={partner.artist} />
              </View>
            </View>
          )}
          <CommanderSearch label="Find the partner" onChoose={setPartner} />
        </>
      )}

      <DialogText muted>Deck artwork</DialogText>
      <View style={styles.chosen}>
        <View style={styles.artColumn}>
          {artCard?.artCrop ? (
            <ArtImage source={{ uri: artCard.artCrop }} style={styles.thumbWide} contentFit="cover" cachePolicy="memory-disk" />
          ) : (
            <View style={[styles.thumbWide, { backgroundColor: colors.surfaceRaised }]} />
          )}
          <DialogButton fit label="Browse cards" icon={ImageIcon} onPress={() => setChoosingArt(true)} />
        </View>
        <View style={styles.chosenInfo}>
          <Text style={[styles.resultName, { color: colors.text }]}>{artCard?.name ?? 'No artwork yet'}</Text>
          {artwork && <ArtistCredit artist={artwork.artist} />}
        </View>
      </View>

      <DialogText muted>Bracket</DialogText>
      <DialogActions>
        {[1, 2, 3, 4, 5].map((level) => (
          <DialogButton key={level} label={String(level)} selected={bracket === level} onPress={() => setBracket(level)} />
        ))}
        <DialogButton label="Not set" selected={bracket === null} onPress={() => setBracket(null)} />
      </DialogActions>

      {error && <DialogText>{error}</DialogText>}
      {!isNativeChrome && onDelete && (
        <DialogActions>
          <DialogButton label="Delete deck" kind="warning" onPress={() => onDelete().catch((reason: unknown) => setError(message(reason)))} />
        </DialogActions>
      )}
      {!isNativeChrome && (
        <DialogActions>
          <DialogButton label="Cancel" onPress={onClose} />
          <DialogButton label={deck ? 'Save' : 'Add'} save={!!deck} kind="primary" disabled={!name.trim() && !commander} onPress={save} />
        </DialogActions>
      )}
    </>
  );
  // On iPhone Duo the deck is a page of its own, inside the safe area; elsewhere, a dialog.
  if (isNativeChrome) {
    return (
      <View style={styles.page}>
        {banner}
        {body}
      </View>
    );
  }
  return (
    <Dialog title={deck ? deck.name : `${friend.display_name}’s new deck`} onClose={onClose} banner={banner}>
      {body}
    </Dialog>
  );
}

/** Tiles are at least this wide and grow to share each row's width, so no space is left over at the end. */
const minTileWidth = 156;
const tileGap = spacing.md;

const styles = StyleSheet.create({
  page: { gap: spacing.md },
  list: { gap: spacing.md },
  hidden: { display: 'none' },
  friend: { gap: spacing.sm },
  friendHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  friendName: { fontSize: 22, fontWeight: '700' },
  connected: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  connectedText: { fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tileGap },
  tile: { height: 190, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  art: { height: 110, alignItems: 'center', justifyContent: 'center' },
  tileInfo: { flex: 1, padding: spacing.sm, justifyContent: 'space-between' },
  tileName: { fontSize: 16, fontWeight: '700' },
  tileMeta: { fontSize: 13 },
  addFriend: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  addFriendText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  partnerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  chosen: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, zIndex: 5 },
  chosenInfo: { flex: 1, minWidth: 0, gap: 4 },
  artColumn: { gap: spacing.sm, alignItems: 'flex-start' },
  thumbWide: { width: 112, height: 66, borderRadius: 4 },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 6, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 64, height: 46, borderRadius: 4 },
  resultName: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  pressed: { opacity: 0.7 },
});
