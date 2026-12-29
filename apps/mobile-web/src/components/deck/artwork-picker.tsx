import { type PrintedCard, asArtwork, backArtCrop } from '@cluestone/domain';
import { ArtImage } from '@/components/art-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { TextField } from '@/components/text-field';
import { UniversesBeyondMark, UniversesBeyondToggle, useHideUniversesBeyond } from '@/components/universes-beyond';
import type { ListEntry } from '@/data/deck-list';
import { scryfall } from '@/data/scryfall';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

/** One card's art, cropped the way the gallery tile shows it. */
function ArtTile({
  card,
  label,
  selected,
  universesBeyond,
  onPress,
}: {
  card: PrintedCard;
  label: string;
  selected?: boolean;
  /** Marks the art as a Universes Beyond printing. */
  universesBeyond?: boolean;
  onPress: () => void;
}) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={universesBeyond ? `${label}, Universes Beyond` : label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { borderColor: selected ? colors.tint : colors.border }, pressed && styles.pressed]}>
      {card.artCrop ? (
        <View style={styles.art}>
          <ArtImage source={{ uri: card.artCrop }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
        </View>
      ) : (
        <View style={[styles.art, { backgroundColor: colors.surfaceRaised }]} />
      )}
      {universesBeyond && (
        <View style={styles.ubMark}>
          <UniversesBeyondMark size={14} />
        </View>
      )}
      <Text numberOfLines={1} style={[styles.label, { color: colors.textMuted }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Pick a card's art for a deck's tile: search for a card by name, then choose
 * which printing's art to use. A card with only one printing is chosen at once.
 */
export function ArtworkPicker({
  commanders,
  onChoose,
  onUseCommander,
  onClose,
}: {
  /** The deck's commanders, for the Use Commander artwork button. */
  commanders: readonly Pick<ListEntry, 'id' | 'card' | 'printing_id'>[];
  /** artwork: the printing as the deck's art (a back face has its own id); printing: the real printing, to cache. */
  onChoose: (artwork: PrintedCard, printing: PrintedCard) => Promise<void>;
  /** Back to the commander's art: with one commander, no choice is kept; with several, the chosen one's printing. */
  onUseCommander: (printingId: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [choosingCommander, setChoosingCommander] = useState(false);
  // A chosen printing of a double-faced card, waiting for the front or back face.
  const [choosingFace, setChoosingFace] = useState<PrintedCard>();
  const [text, setText] = useState('');
  const [cards, setCards] = useState<PrintedCard[]>();
  const [printings, setPrintings] = useState<{ card: PrintedCard; all?: PrintedCard[]; universesBeyond?: Set<string> }>();
  const [hideUniversesBeyond, setHideUniversesBeyond] = useHideUniversesBeyond();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const latest = useRef(0);

  // Results show only while there is something to search for.
  const shownCards = text.trim().length >= 2 ? cards : undefined;

  // Search a moment after typing stops.
  useEffect(() => {
    const query = text.trim();
    if (query.length < 2) return;
    const request = ++latest.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      setError(undefined);
      try {
        const page = await scryfall.search(query, { extras: true, hideUniversesBeyond });
        if (request === latest.current) setCards(page.cards);
      } catch (reason) {
        if (request === latest.current) {
          setCards([]);
          setError(describeError(reason));
        }
      } finally {
        if (request === latest.current) setBusy(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [text, hideUniversesBeyond]);

  /** Picks a printing; a double-faced card then asks which face's art to use. */
  const pick = async (printing: PrintedCard) => {
    if (backArtCrop(printing)) setChoosingFace(printing);
    else await choose(printing);
  };

  const choose = async (printing: PrintedCard, artwork: PrintedCard = printing) => {
    try {
      await onChoose(artwork, printing);
      onClose();
    } catch (reason) {
      setError(describeError(reason));
    }
  };

  const showPrintings = async (card: PrintedCard) => {
    setPrintings({ card });
    setError(undefined);
    try {
      // Scryfall's card data doesn't say which printings are Universes Beyond, so a second search finds them.
      const ubIds = scryfall.universesBeyondPrintingIds(card.oracleId).catch(() => new Set<string>());
      let page = await scryfall.printings(card.oracleId);
      const all = [...page.cards];
      // A few cards have hundreds of printings; four pages is plenty to choose from.
      for (let pages = 1; page.next && pages < 4; pages++) {
        page = await page.next();
        all.push(...page.cards);
      }
      // Only distinct art matters here, so a reprint with the same artwork is skipped.
      const seen = new Set<string>();
      const distinct = all.filter((printing) => printing.artCrop && !seen.has(printing.artCrop) && seen.add(printing.artCrop));
      if (distinct.length <= 1) await pick(distinct[0] ?? card);
      else setPrintings({ card, all: distinct, universesBeyond: await ubIds });
    } catch (reason) {
      setPrintings(undefined);
      setError(describeError(reason));
    }
  };

  const pickCommander = async (printingId: string | null) => {
    try {
      await onUseCommander(printingId);
      onClose();
    } catch (reason) {
      setError(describeError(reason));
    }
  };

  // With more than one commander, pick which one's art to use.
  if (choosingCommander) {
    return (
      <Dialog title="Use Commander artwork" onClose={onClose} maxWidth={620}>
        {error && <DialogText muted>{error}</DialogText>}
        <DialogText muted>Which Commander’s art should the deck use?</DialogText>
        <View style={styles.grid}>
          {commanders.flatMap((entry) =>
            entry.card
              ? [<ArtTile key={entry.id} card={entry.card} label={entry.card.name} onPress={() => void pickCommander(entry.printing_id)} />]
              : [],
          )}
        </View>
        <DialogActions>
          <DialogButton label="Back to search" onPress={() => setChoosingCommander(false)} />
        </DialogActions>
      </Dialog>
    );
  }

  // A double-faced card: use the front's art or the back's.
  if (choosingFace) {
    const front = asArtwork(choosingFace, false);
    const back = asArtwork(choosingFace, true);
    return (
      <Dialog title={`Art for ${choosingFace.name}`} onClose={onClose} maxWidth={620}>
        {error && <DialogText muted>{error}</DialogText>}
        <DialogText muted>This card has two faces. Which face’s art should the deck use?</DialogText>
        <View style={styles.grid}>
          <ArtTile card={front} label="Front face" onPress={() => void choose(choosingFace, front)} />
          <ArtTile card={back} label="Back face" onPress={() => void choose(choosingFace, back)} />
        </View>
        <DialogActions>
          <DialogButton label="Back" onPress={() => setChoosingFace(undefined)} />
        </DialogActions>
      </Dialog>
    );
  }

  if (printings) {
    const shownPrintings = hideUniversesBeyond
      ? printings.all?.filter((printing) => !printings.universesBeyond?.has(printing.id))
      : printings.all;
    return (
      <Dialog title={`Art for ${printings.card.name}`} onClose={onClose} maxWidth={620}>
        {error && <DialogText muted>{error}</DialogText>}
        {!printings.all && !error && <ActivityIndicator />}
        <UniversesBeyondToggle value={hideUniversesBeyond} onChange={setHideUniversesBeyond} />
        {shownPrintings?.length === 0 && <DialogText muted>Every printing of this card is Universes Beyond.</DialogText>}
        <View style={styles.grid}>
          {shownPrintings?.map((printing) => (
            <ArtTile
              key={printing.id}
              card={printing}
              label={`${printing.set.toUpperCase()} ${printing.collectorNumber} · ${printing.setName}`}
              selected={printing.id === printings.card.id}
              universesBeyond={printings.universesBeyond?.has(printing.id)}
              onPress={() => void pick(printing)}
            />
          ))}
        </View>
        <DialogActions>
          <DialogButton label="Back to search" onPress={() => setPrintings(undefined)} />
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog title="Choose artwork" onClose={onClose} maxWidth={620}>
      <TextField
        label="Search for a card"
        clearable
        value={text}
        onChangeText={setText}
        autoFocus
        placeholder="Valgavoth, Harrower of Souls"
        returnKeyType="search"
      />
      <UniversesBeyondToggle value={hideUniversesBeyond} onChange={setHideUniversesBeyond} />
      {busy && <ActivityIndicator />}
      {error && <DialogText muted>{error}</DialogText>}
      {shownCards?.length === 0 && !busy && !error && <DialogText muted>No cards found.</DialogText>}
      {!shownCards && !busy && (
        <DialogText muted>
          The art of the card you choose shows on the deck’s tile. Tokens count too, and Scryfall’s search syntax works: t:dragon, set:mh3, a:&quot;rebecca guay&quot;, is:token.
        </DialogText>
      )}
      <View style={styles.grid}>
        {shownCards?.map((card) => (
          <ArtTile key={card.id} card={card} label={card.name} onPress={() => void showPrintings(card)} />
        ))}
      </View>
      <DialogActions>
        <DialogButton label="Cancel" onPress={onClose} />
        {commanders.length > 0 && (
          <DialogButton
            label="Use Commander artwork"
            onPress={() => (commanders.length === 1 ? void pickCommander(null) : setChoosingCommander(true))}
          />
        )}
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexBasis: '31%', minWidth: 150, borderWidth: 2, borderRadius: radius.md, overflow: 'hidden' },
  art: { width: '100%', aspectRatio: 32 / 19 },
  label: { fontSize: 13, paddingHorizontal: 8, paddingVertical: 5 },
  pressed: { opacity: 0.75 },
  ubMark: { position: 'absolute', top: 6, right: 6 },
});
