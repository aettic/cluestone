import { useKeepAwake } from 'expo-keep-awake';
import { Image } from 'expo-image';
import { ArtImage } from '@/components/art-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PrintedCard } from '@cluestone/domain';
import { artistNib } from '@/components/card-symbol-data';
import { useAppSettings } from '@/components/app-settings';
import { useTentPose } from '@/components/tent-pose';
import { scryfall } from '@/data/scryfall';

/** How long each picture stays up, and how long the cross-fade between two takes. */
export const holdMs = 10_000;
export const fadeMs = 1_000;

// Every platform Cluestone runs on has timers; the shared TypeScript settings leave out platform types.
declare function setTimeout(callback: () => void, ms: number): unknown;
declare function clearTimeout(id: unknown): void;

/**
 * Standing an iPhone Duo in tent pose turns its outer screen into a slideshow of random card art
 * (standard-layout cards only; see Scryfall.randomArt). Off by default; Settings turns it on.
 * Tapping the screen puts the app back until the phone leaves tent pose.
 */
export function TentSlideshow() {
  const { tentArtSlideshow } = useAppSettings();
  const tent = useTentPose(tentArtSlideshow);
  const [dismissed, setDismissed] = useState(false);
  // Stays on screen after the pose ends or a tap, just long enough to fade back to the app.
  const [shown, setShown] = useState(false);
  // Leaving tent pose brings the slideshow back for the next time.
  if (!tent && dismissed) setDismissed(false);
  const active = tentArtSlideshow && tent && !dismissed;
  if (active && !shown) setShown(true);
  if (!shown) return null;
  return <Slides leaving={!active} onDismiss={() => setDismissed(true)} onGone={() => setShown(false)} />;
}

function Slides({ leaving, onDismiss, onGone }: { leaving: boolean; onDismiss: () => void; onGone: () => void }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { hideUniversesBeyond } = useAppSettings();
  // Two layers: the one on top fades in over the other, then they trade places.
  const [slides, setSlides] = useState<[PrintedCard | undefined, PrintedCard | undefined]>([undefined, undefined]);
  const [, setFront] = useState(0);
  const [fade] = useState(() => new Animated.Value(0)); // opacity of layer 1
  const frontRef = useRef(0);
  const first = useRef(true);
  // On start the app fades to black, then the art fades in out of the black.
  const [blackIn] = useState(() => new Animated.Value(0));
  const [entrance] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const ease = Easing.inOut(Easing.ease);
    Animated.sequence([
      Animated.timing(blackIn, { toValue: 1, duration: fadeMs, easing: ease, useNativeDriver: true }),
      Animated.timing(entrance, { toValue: 1, duration: fadeMs, easing: ease, useNativeDriver: true }),
    ]).start();
  }, [blackIn, entrance]);
  // The latest onGone, without restarting the fade when the parent renders again.
  const goneRef = useRef(onGone);
  useEffect(() => {
    goneRef.current = onGone;
  });
  // On leaving, the art fades out, then the black, back to the app.
  useEffect(() => {
    if (!leaving) return;
    entrance.stopAnimation();
    blackIn.stopAnimation();
    const ease = Easing.inOut(Easing.ease);
    Animated.sequence([
      Animated.timing(entrance, { toValue: 0, duration: fadeMs, easing: ease, useNativeDriver: true }),
      Animated.timing(blackIn, { toValue: 0, duration: fadeMs, easing: ease, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) goneRef.current();
    });
  }, [leaving, entrance, blackIn]);

  const next = useCallback(async (): Promise<PrintedCard | undefined> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const card = await scryfall.randomArt({ hideUniversesBeyond });
        if (card?.artCrop) {
          await Image.prefetch(card.artCrop);
          return card;
        }
      } catch {
        // No connection or Scryfall asked for a pause: keep the current picture and try again next round.
        return undefined;
      }
    }
    return undefined;
  }, [hideUniversesBeyond]);

  useEffect(() => {
    if (leaving) return;
    let cancelled = false;
    let timer: unknown;
    const step = async () => {
      const card = await next();
      if (cancelled) return;
      if (card) {
        const back = frontRef.current === 0 ? 1 : 0;
        setSlides((current) => (back === 0 ? [card, current[1]] : [current[0], card]));
        const wasFirst = first.current;
        first.current = false;
        Animated.timing(fade, {
          toValue: back === 1 ? 1 : 0,
          duration: wasFirst ? 0 : fadeMs,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }).start(() => {
          frontRef.current = back;
          setFront(back);
        });
      }
      timer = setTimeout(step, holdMs);
    };
    step();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [next, fade, leaving]);

  // Each layer carries its own caption, so the text cross-fades together with its art.
  const caption = (card: PrintedCard | undefined) =>
    card ? (
      <View style={styles.label} pointerEvents="none">
        <View style={{ paddingLeft: insets.left + CAPTION_INSET + 10, paddingBottom: CAPTION_INSET }}>
          <Text style={styles.name} numberOfLines={1}>
            {card.name}
          </Text>
          {card.artist ? (
            <View style={styles.artistRow}>
              <SvgXml xml={artistNib} width={12} height={12} color="#fff" />
              <Text style={styles.artist} numberOfLines={1}>
                {card.artist}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    ) : null;
  return (
    <Pressable accessibilityLabel="Card art slideshow. Tap to go back to the app." style={styles.root} onPress={leaving ? undefined : onDismiss} pointerEvents={leaving ? 'none' : 'auto'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.black, { opacity: blackIn }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: entrance }]}>
        <View style={StyleSheet.absoluteFill}>
          <ArtImage source={slides[0]?.artCrop} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
          {caption(slides[0])}
        </View>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
          <ArtImage source={slides[1]?.artCrop} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
          {caption(slides[1])}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

// Same gap from the left edge and from the bottom.
const CAPTION_INSET = 25;

const shadow = { textShadowColor: '#000', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 12 };

const styles = StyleSheet.create({
  root: { ...(StyleSheet.absoluteFill as object), zIndex: 1000 },
  black: { backgroundColor: '#000' },
  label: { position: 'absolute', left: 0, bottom: 0, maxWidth: '80%', paddingRight: 16 },
  name: { color: '#fff', fontSize: 18, fontWeight: '600', ...shadow },
  artistRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  artist: { color: '#fff', fontSize: 13, flexShrink: 1, ...shadow },
});
