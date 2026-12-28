import { type GameSummary, type OpponentDeckRow, countPendingGames, countUnmatchedShortcuts, createDeckFromShortcut, listDecks, listPendingGames, type DeckSummary } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import { GameTile } from '@/components/games/game-tile';
import { Body, Card } from '@/components/screen';
import { SelectField } from '@/components/select-field';
import { useDatabase } from '@/data/database';
import { notifyDataChanged } from '@/data/data-changes';
import { loadSeatArt } from '@/data/games';
import { useSelfProfileId } from '@/data/profile';
import { useQuery } from '@/data/use-query';
import { approveAllGames, matchShortcut, respondToGame } from '@/sync/invites';
import { getSupabase } from '@/sync/supabase';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Games to approve and decks friends saved for you, as a link to the review page. Nothing when there are none. */
export function PendingGamesBanner() {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const { data } = useQuery(async () => ({ games: await countPendingGames(db), decks: await countUnmatchedShortcuts(db) }), 'pending-count');
  const games = data?.games ?? 0;
  const decks = data?.decks ?? 0;
  if (!games && !decks) return null;
  const parts = [
    games ? `${games} game${games === 1 ? '' : 's'} waiting for your approval` : '',
    decks ? `${decks} deck${decks === 1 ? '' : 's'} saved for you` : '',
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/games/review' as never)}
      style={({ pressed }) => [styles.banner, { backgroundColor: colors.surface, borderColor: colors.tint }, pressed && styles.pressed]}>
      <Text style={[styles.bannerTitle, { color: colors.text }]}>{parts.join(' · ')}</Text>
      <Text style={[styles.bannerText, { color: colors.textMuted }]}>
        {games
          ? 'Friends logged these with you. They count in your history and stats once you approve them.'
          : 'Match them to your own decks so games your friends log with them count for your decks.'}
      </Text>
    </Pressable>
  );
}

/**
 * Games other people logged that include you: look through them, then approve or decline each, or approve
 * them all. A declined game disappears from your account only; it stays as it is for whoever logged it.
 * Below, the decks friends saved for you, to match to your own so those games count for your decks.
 */
export function ReviewGames() {
  const db = useDatabase();
  const colors = usePalette();
  const profileId = useSelfProfileId();
  const { data, reload } = useQuery(async () => {
    const games = await listPendingGames(db);
    const shortcuts = await db.getAllAsync<OpponentDeckRow & { friend_name: string }>(
      `SELECT shortcut.*, profile.display_name AS friend_name FROM opponent_deck shortcut
       JOIN profile ON profile.id = shortcut.guest_profile_id
       WHERE profile.linked_account_id = (SELECT value FROM sync_state WHERE key = 'sync_user')
       ORDER BY shortcut.name COLLATE NOCASE`,
      [],
    );
    const decks = profileId ? await listDecks(db, profileId) : [];
    return { games, art: await loadSeatArt(db, games), shortcuts, decks };
  }, `review-${profileId}`);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [declining, setDeclining] = useState<GameSummary>();
  const [matching, setMatching] = useState<OpponentDeckRow & { friend_name: string }>();

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await task();
      notifyDataChanged();
      reload();
    } catch (reason) {
      setProblem(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
        Games to approve
      </Text>
      {problem && <Body muted>{problem}</Body>}
      {data && data.games.length === 0 && (
        <Card>
          <Body>Nothing to approve.</Body>
          <Body muted>When a friend logs a game with you in it, it waits here until you say it’s real.</Body>
        </Card>
      )}
      {data && data.games.length > 0 && (
        <>
          <DialogButton label={`Approve all ${data.games.length}`} kind="primary" fit disabled={busy} onPress={() => void run(() => approveAllGames(getSupabase()))} />
          {data.games.map((game) => (
            <View key={game.id} style={styles.game}>
              <GameTile game={game} art={data.art} onPress={() => {}} />
              <View style={styles.actions}>
                <DialogButton label="Decline" disabled={busy} onPress={() => setDeclining(game)} />
                <DialogButton label="Approve" kind="primary" disabled={busy} onPress={() => void run(() => respondToGame(getSupabase(), game.id, true))} />
              </View>
            </View>
          ))}
        </>
      )}

      {data && data.shortcuts.length > 0 && (
        <>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            Decks your friends saved for you
          </Text>
          <Body muted>Match each to your own deck so the games played with it count in that deck’s record.</Body>
          {data.shortcuts.map((shortcut) => (
            <Pressable
              key={shortcut.id}
              accessibilityRole="button"
              onPress={() => setMatching(shortcut)}
              style={({ pressed }) => [styles.shortcut, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && styles.pressed]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.shortcutName, { color: colors.text }]}>{shortcut.name}</Text>
                <Text style={[styles.bannerText, { color: colors.textMuted }]}>
                  {shortcut.linked_deck_id ? `Matched to ${data.decks.find((deck) => deck.id === shortcut.linked_deck_id)?.name ?? 'your deck'}` : `Saved by ${shortcut.friend_name}’s game log · not matched yet`}
                </Text>
              </View>
            </Pressable>
          ))}
        </>
      )}
      {busy && <ActivityIndicator />}

      {declining && (
        <Dialog title="Decline this game?" onClose={() => setDeclining(undefined)}>
          <DialogText>
            It disappears from your account and never counts in your history or stats. It stays as it is for the friend who logged it, and it can’t
            be brought back unless they send it again by changing it.
          </DialogText>
          <DialogActions>
            <DialogButton label="Cancel" onPress={() => setDeclining(undefined)} />
            <DialogButton
              label="Decline"
              kind="warning"
              onPress={() => {
                const game = declining;
                setDeclining(undefined);
                void run(() => respondToGame(getSupabase(), game.id, false));
              }}
            />
          </DialogActions>
        </Dialog>
      )}
      {matching && data && (
        <MatchDialog
          shortcut={matching}
          decks={data.decks}
          profileId={profileId}
          onClose={() => setMatching(undefined)}
          onDone={() => {
            setMatching(undefined);
            reload();
          }}
        />
      )}
    </View>
  );
}

/** Pick one of your decks for a friend's shortcut, or make a new deck from it (its name, art and commander). */
function MatchDialog({
  shortcut,
  decks,
  profileId,
  onClose,
  onDone,
}: {
  shortcut: OpponentDeckRow & { friend_name: string };
  decks: DeckSummary[];
  profileId: string | undefined;
  onClose: () => void;
  onDone: () => void;
}) {
  const db = useDatabase();
  const colors = usePalette();
  const [deckId, setDeckId] = useState(shortcut.linked_deck_id ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await task();
      notifyDataChanged();
      onDone();
    } catch (reason) {
      setProblem(describeError(reason));
      setBusy(false);
    }
  };
  return (
    <Dialog title={shortcut.name} onClose={onClose}>
      <DialogText>Which of your decks is this? Games where {shortcut.friend_name} played it count for that deck.</DialogText>
      <SelectField
        label="My deck"
        value={deckId}
        options={[{ value: '', label: 'Not matched' }, ...decks.map((deck) => ({ value: deck.id, label: deck.name }))]}
        onChange={setDeckId}
      />
      {problem && <DialogText muted>{problem}</DialogText>}
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        <DialogButton
          label="Save"
          kind="primary"
          disabled={busy || deckId === (shortcut.linked_deck_id ?? '')}
          onPress={() => void run(() => matchShortcut(getSupabase(), shortcut.id, deckId || null))}
        />
      </DialogActions>
      <DialogActions>
        <DialogButton
          label="I don’t have it yet: make this deck"
          disabled={busy || !profileId}
          onPress={() =>
            void run(async () => {
              const made = await createDeckFromShortcut(db, shortcut.id, profileId!, { newId: randomUUID, now: () => new Date() });
              await matchShortcut(getSupabase(), shortcut.id, made);
            })
          }
        />
      </DialogActions>
      {busy && <ActivityIndicator color={colors.textMuted} />}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.md },
  heading: { fontSize: 22, fontWeight: '700' },
  banner: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2, marginBottom: spacing.md },
  bannerTitle: { fontSize: 16, fontWeight: '700' },
  bannerText: { fontSize: 14 },
  game: { gap: spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  shortcut: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.md },
  shortcutName: { fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
