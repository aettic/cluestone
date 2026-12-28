import type { ProfileRow } from '@cluestone/db';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { createInviteLink } from '@/sync/invites';
import { getSupabase } from '@/sync/supabase';
import { useSession } from '@/sync/use-session';

/**
 * Invite a friend to Cluestone: makes a one-time link that lasts 7 days. When they open it, sign in
 * and accept, the friend entry is connected to their account: the games you logged together wait for
 * their approval, and you and your decks appear as a friend in their account.
 */
export function InviteDialog({ friend, onClose }: { friend: ProfileRow; onClose: () => void }) {
  const colors = usePalette();
  const session = useSession();
  const [link, setLink] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [copied, setCopied] = useState(false);

  // One link per time the dialog is open. The session object changes whenever the sign-in is
  // refreshed or the tab comes back into focus, and that must not make another link.
  const signedIn = Boolean(session);
  const made = useRef(false);
  useEffect(() => {
    if (!signedIn || made.current) return;
    made.current = true;
    createInviteLink(getSupabase(), friend.id).then(setLink, (reason: unknown) => {
      made.current = false;
      setProblem(describeError(reason));
    });
  }, [signedIn, friend.id]);

  const share = async () => {
    if (!link) return;
    try {
      await Share.share({ message: `${friend.display_name}, join me on Cluestone: ${link}`, url: link });
    } catch {
      await copy();
    }
  };
  const copy = async () => {
    if (!link) return;
    await Clipboard.setStringAsync(link);
    setCopied(true);
  };

  return (
    <Dialog title={`Invite ${friend.display_name}`} onClose={onClose}>
      {session === null && (
        <DialogText>Sign in under Settings › Sync first. Invites connect your account to your friend’s, so you both need one.</DialogText>
      )}
      {session && !link && !problem && <ActivityIndicator />}
      {problem && <DialogText>{problem}</DialogText>}
      {link && (
        <>
          <DialogText>
            Send this link to {friend.display_name}. It works once and lasts 7 days. When they accept, the games you’ve logged
            with them wait for their approval, and you and your decks show up as a friend in their account.
          </DialogText>
          <View style={[styles.link, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
            <Text selectable numberOfLines={2} style={[styles.linkText, { color: colors.text }]}>
              {link}
            </Text>
          </View>
        </>
      )}
      <DialogActions>
        <DialogButton label="Close" onPress={onClose} />
        {link && <DialogButton label={copied ? 'Copied' : 'Copy link'} onPress={() => void copy()} />}
        {link && <DialogButton label="Share" kind="primary" onPress={() => void share()} />}
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  link: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: spacing.sm },
  linkText: { fontSize: 13 },
});
