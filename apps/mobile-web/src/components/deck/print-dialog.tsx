import { type PrintPaperSize, buildPrintPdf, printImages, printPaperSizes } from '@cluestone/domain';
import { Printer } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Switch, View } from 'react-native';

import { StatusFilter, entryHasStatuses } from '@/components/deck/deck-text-dialogs';
import { Dialog, DialogActions, DialogButton, DialogText } from '@/components/dialog';
import { describeError } from '@/components/error-details';
import type { ListEntry } from '@/data/deck-list';
import { spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Saves the PDF: a download on the web, the share sheet (Print, Save to Files and the rest) on a device. */
async function savePdf(name: string, bytes: Uint8Array): Promise<void> {
  const fileName = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Deck'}.pdf`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const { File, Paths } = await import('expo-file-system');
  const Sharing = await import('expo-sharing');
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileName });
}

/** Print the deck as a PDF of cards at real size, ready to cut out. */
export function PrintDialog({ deckName, entries, onClose }: { deckName: string; entries: readonly ListEntry[]; onClose: () => void }) {
  const colors = usePalette();
  const [excludeBasics, setExcludeBasics] = useState(true);
  const [blackCorners, setBlackCorners] = useState(true);
  const [paper, setPaper] = useState<PrintPaperSize>('letter');
  const [onlyStatuses, setOnlyStatuses] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const images = printImages(
    entries.flatMap((entry) =>
      entry.card && entry.section === 'main' && entryHasStatuses(entry, onlyStatuses)
        ? [{ name: entry.card.name, typeLine: entry.card.typeLine, quantity: entry.quantity, images: entry.card.images.flatMap((face) => (face.normal ? [face.normal] : [])) }]
        : [],
    ),
    { excludeBasicLands: excludeBasics },
  );

  const generate = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const cache = new Map<string, Uint8Array>();
      for (const address of new Set(images)) {
        const response = await fetch(address);
        if (!response.ok) throw new Error(`A card image could not be loaded (${response.status}).`);
        cache.set(address, new Uint8Array(await response.arrayBuffer()));
      }
      await savePdf(deckName, buildPrintPdf(images.map((address) => cache.get(address) as Uint8Array), paper, { blackCorners }));
      onClose();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Print deck" onClose={onClose}>
      <DialogText muted>Makes a PDF with the cards at full size, 8 to a page, to cut out. Double-faced cards print the back right after the front.</DialogText>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <DialogText>Exclude basic lands</DialogText>
        </View>
        <Switch
          accessibilityLabel="Exclude basic lands"
          value={excludeBasics}
          onValueChange={setExcludeBasics}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
        />
      </View>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <DialogText>Black corners</DialogText>
        </View>
        <Switch
          accessibilityLabel="Black corners"
          value={blackCorners}
          onValueChange={setBlackCorners}
          trackColor={{ true: colors.tint, false: colors.surfaceRaised }}
          thumbColor="#fff"
        />
      </View>
      <StatusFilter entries={entries} chosen={onlyStatuses} onChange={setOnlyStatuses} hint="Only cards with a colored status are printed. None colored: every card." />
      <DialogText muted>Paper size</DialogText>
      <DialogActions>
        {printPaperSizes.map((size) => (
          <DialogButton key={size.key} fit label={size.label} selected={paper === size.key} onPress={() => setPaper(size.key)} />
        ))}
      </DialogActions>
      <DialogText muted>
        {images.length} {images.length === 1 ? 'card' : 'cards'}, {Math.max(1, Math.ceil(images.length / 8))} {Math.ceil(images.length / 8) <= 1 ? 'page' : 'pages'}
      </DialogText>
      {error && <DialogText>{error}</DialogText>}
      <DialogActions>
        <DialogButton label="Close" onPress={onClose} />
        {busy ? (
          <ActivityIndicator color={colors.tint} />
        ) : (
          <DialogButton label="Make PDF" kind="primary" icon={Printer} disabled={images.length === 0} onPress={() => void generate()} />
        )}
      </DialogActions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  switchText: { flex: 1 },
});
