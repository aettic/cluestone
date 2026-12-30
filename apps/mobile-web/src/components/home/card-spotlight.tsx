import { type SpotlightEntry, getCards, listSpotlightCards } from '@cluestone/db';
import { type PrintedCard, pickSpotlight } from '@cluestone/domain';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useDatabase } from '@/data/database';
import { ExternalLink, Shuffle } from 'lucide-react-native';
import { useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ArtistCredit, CardRules } from '@/components/card-text';
import { FlipButton, useCardFlip } from '@/components/deck/card-flip';
import { noHover } from '@/components/hover';
import { NativeIconButton, NativePillButton } from '@/components/native-pill-button';
import { useSelfProfileId } from '@/data/profile';
import { useQuery } from '@/data/use-query';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/**
 * A random card from your decks, with its art, rules and artist, as in the
 * plugin. The art and the deck link open the deck with the card highlighted.
 * Basic lands and staples are left out (isSpotlightCard).
 */
export function CardSpotlight() {
  const db = useDatabase();
  const router = useRouter();
  const colors = usePalette();
  const profileId = useSelfProfileId();
  // The first card is picked at random once; Shuffle picks another.
  const [seed] = useState(Math.random);
  const [picked, setPicked] = useState<number>();

  const { data: pool } = useQuery(async () => (profileId ? listSpotlightCards(db, profileId) : undefined), `spotlight ${profileId ?? ''}`);
  const index = pool && pool.length > 0 ? (picked !== undefined && picked < pool.length ? picked : Math.floor(seed * pool.length)) : -1;
  const entry = pool?.[index];
  // The card and its entry load together; the last card stays up while the next one loads, so the page doesn't jump.
  const { data: shown } = useQuery(async () => {
    if (!entry) return undefined;
    const printing = (await getCards(db, [entry.printing_id])).get(entry.printing_id);
    return printing ? { entry, printing } : undefined;
  }, `spotlight card ${entry?.entry_id ?? ''}`);

  if (!pool || pool.length === 0) return null;
  const openInDeck = (entry: SpotlightEntry) => router.push(`/decks/${entry.deck_id}?card=${entry.entry_id}`);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
          Card spotlight
        </Text>
        {Platform.OS === 'ios' ? (
          <NativeIconButton label="Show another card" systemImage="shuffle" disabled={pool.length < 2} onPress={() => setPicked(pickSpotlight(pool.length, index))} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Show another card"
            disabled={pool.length < 2}
            onPress={() => setPicked(pickSpotlight(pool.length, index))}
            style={({ pressed }) => [styles.shuffle, { backgroundColor: colors.surfaceRaised }, pressed && styles.pressed, pool.length < 2 && styles.shuffleOff]}>
            <Shuffle size={18} color={colors.text} />
          </Pressable>
        )}
      </View>
      {shown && <SpotlightCard key={shown.entry.entry_id} entry={shown.entry} printing={shown.printing} onOpen={() => openInDeck(shown.entry)} />}
    </View>
  );
}

function SpotlightCard({ entry, printing, onOpen }: { entry: SpotlightEntry; printing: PrintedCard; onOpen: () => void }) {
  const colors = usePalette();
  // The art crop's own shape, so the whole crop shows; most are about 626 by 457.
  const [aspect, setAspect] = useState(626 / 457);
  // A double-faced card turns over to its other face's artwork. Only the front's crop is stored, but
  // Scryfall serves every face's crop at the same path as its card image.
  const faceCount = printing.images.length;
  const { face, flip, style: turning } = useCardFlip(faceCount);
  const art = face === 0 ? printing.artCrop : (printing.images[face]?.normal?.replace('/normal/', '/art_crop/') ?? printing.artCrop);
  return (
    <View style={styles.card}>
      <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Show ${printing.name} in ${entry.deck_name}`}
        onPress={onOpen}
        {...noHover}
        // Hovering (web) or pressing grows the whole picture a little and brightens it, as in the plugin.
        style={(state) => [
          styles.art,
          { aspectRatio: aspect, backgroundColor: colors.surfaceRaised },
          ((state as { hovered?: boolean }).hovered || state.pressed) && styles.artLit,
        ]}>
        {art && (
          <Animated.View style={[StyleSheet.absoluteFill, turning]}>
            <Image
              source={{ uri: art }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
              accessibilityIgnoresInvertColors
              onLoad={({ source }) => source.width > 0 && source.height > 0 && setAspect(source.width / source.height)}
            />
          </Animated.View>
        )}
      </Pressable>
      {faceCount > 1 && <FlipButton cardWidth={320} corner onFlip={flip} />}
      </View>
      <View style={styles.rules}>
        <CardRules name={printing.name} oracleText={printing.oracleText} setSymbol={{ code: printing.set, rarity: printing.rarity }} />
      </View>
      <View style={styles.footer}>
        {Platform.OS === 'ios' ? (
          <NativePillButton label={entry.deck_name} systemImage="arrow.up.right.square" selected={false} onPress={onOpen} />
        ) : (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Open ${entry.deck_name} at ${printing.name}`}
            onPress={onOpen}
            style={({ pressed }) => [styles.deckLink, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }, pressed && styles.pressed]}>
            <ExternalLink size={15} color={colors.textMuted} />
            <Text style={[styles.deckName, { color: colors.text }]}>{entry.deck_name}</Text>
          </Pressable>
        )}
        <ArtistCredit artist={printing.artist} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Nothing to shuffle to: visibly faded.
  shuffleOff: { opacity: 0.4 },
  section: { gap: spacing.sm, marginTop: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  heading: { fontSize: 22, fontWeight: '700' },
  shuffle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.75 },
  card: { gap: spacing.sm },
  // Room above and below the card text.
  rules: { marginVertical: spacing.md },
  art: {
    width: '100%',
    borderRadius: radius.md,
    overflow: 'hidden',
    zIndex: 1,
    transform: [{ scale: 1 }],
    filter: 'brightness(1)',
    transitionProperty: 'transform, filter, box-shadow',
    transitionDuration: '250ms',
    transitionTimingFunction: 'ease-out',
  } as object,
  artLit: { transform: [{ scale: 1.02 }], filter: 'brightness(1.12)', boxShadow: '0 10px 30px rgba(0,0,0,0.45)' } as object,
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  deckLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  deckName: { fontSize: 14, fontWeight: '600' },
});
