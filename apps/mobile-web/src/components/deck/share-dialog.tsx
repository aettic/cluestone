import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import { currentShareToken, deckShareLink, startSharing, stopSharing } from '@/sync/deck-share';
import { getSupabase } from '@/sync/supabase';
import { useSession } from '@/sync/use-session';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * Share a deck: a link to a read-only copy of it on Cluestone's web app. Anyone with the link can open it
 * without an account, and it shows the deck's current cards, so it follows your edits. Stop sharing and the
 * link stops working.
 */
export function ShareDialog({ deckId, deckName, onClose }: { deckId: string; deckName: string; onClose: () => void }) {
  const colors = usePalette();
  const session = useSession();
  const [token, setToken] = useState<string | null>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Look the link up once per time the dialog is open (the session object changes on every refresh).
  const signedIn = Boolean(session);
  const asked = useRef(false);
  useEffect(() => {
    if (!signedIn || asked.current) return;
    asked.current = true;
    currentShareToken(getSupabase(), deckId).then(setToken, (reason: unknown) => {
      asked.current = false;
      setProblem(describeError(reason));
    });
  }, [signedIn, deckId]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
    } catch (reason) {
      setProblem(describeError(reason));
    } finally {
      setBusy(false);
    }
  };
  const link = token ? deckShareLink(token) : undefined;
  const copy = async () => {
    if (!link) return;
    await Clipboard.setStringAsync(link);
    setCopied(true);
  };
  const share = async () => {
    if (!link) return;
    try {
      await Share.share({ message: `${deckName} on Cluestone: ${link}`, url: link });
    } catch {
      await copy();
    }
  };

  return (
    <Dialog title="Share deck" onClose={onClose}>
      {session === null && <DialogText>Sign in under Settings › Sync first. A shared deck lives in your account, so people can open it on the web.</DialogText>}
      {session && token === undefined && !problem && <ActivityIndicator />}
      {problem && <DialogText>{problem}</DialogText>}
      {token === null && (
        <DialogText>
          Make a link to a read-only copy of {deckName}. Anyone with the link can look at its cards on the web without an account. It follows
          your changes, and it never includes your notes, statuses or game history. You can stop sharing at any time.
        </DialogText>
      )}
      {link && (
        <>
          <DialogText>Anyone with this link sees {deckName}’s current cards, read-only. Stop sharing and the link stops working.</DialogText>
          <View style={[styles.link, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
            <Text selectable numberOfLines={2} style={[styles.linkText, { color: colors.text }]}>
              {link}
            </Text>
          </View>
        </>
      )}
      <DialogActions>
        <DialogButton label="Close" onPress={onClose} />
        {token === null && <DialogButton label="Create link" kind="primary" disabled={busy} onPress={() => void run(async () => setToken(await startSharing(getSupabase(), deckId)))} />}
        {link && <DialogButton label={copied ? 'Copied' : 'Copy link'} onPress={() => void copy()} />}
        {link && <DialogButton label="Share" kind="primary" onPress={() => void share()} />}
      </DialogActions>
      {link && (
        <DialogActions>
          <DialogButton
            label="Stop sharing"
            kind="warning"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                await stopSharing(getSupabase(), deckId);
                setToken(null);
                setCopied(false);
              })
            }
          />
        </DialogActions>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  link: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: spacing.sm },
  linkText: { fontSize: 13 },
});
