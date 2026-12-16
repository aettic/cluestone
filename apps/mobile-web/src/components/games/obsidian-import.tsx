import { type PluginImportReport, importPluginGames } from '@cluestone/db';
import { type PluginGamesResult, type VaultFile, readPluginGames } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { useDatabase } from '@/data/database';
import { useState } from 'react';
import { Platform } from 'react-native';

import { DialogActions, DialogButton } from '@/components/dialog';
import { Body, Card } from '@/components/screen';
import { describeError } from '@/components/error-details';

/** Game notes are in each deck's Games folder, and their tracker data in Games/History. */
const gameNote = /(?:^|\/)Deck\/[^/]+\/Games\/(?:History\/)?[^/]+\.md$/i;

/**
 * Asks for the vault folder (web only for now: browsers can read a whole
 * folder the person picks) and returns the game notes in it.
 */
function pickVaultFiles(): Promise<VaultFile[] | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.addEventListener('change', async () => {
      const files = [...(input.files ?? [])].filter((file) => gameNote.test(file.webkitRelativePath || file.name));
      resolve(await Promise.all(files.map(async (file) => ({ path: file.webkitRelativePath || file.name, text: await file.text() }))));
    });
    input.addEventListener('cancel', () => resolve(undefined));
    input.click();
  });
}

const describeList = (items: readonly string[]) => items.join(', ');

/**
 * Import games from the Obsidian plugin: the game journals and tracker
 * histories in each deck's Games folder. Your decks are matched by name;
 * friends and their decks are added as needed. Importing again skips games
 * already here. The rest of a vault (decks, card notes) comes with the full
 * plugin import later.
 */
export function ObsidianGamesImport() {
  const db = useDatabase();
  const [found, setFound] = useState<PluginGamesResult & { files: number }>();
  const [report, setReport] = useState<PluginImportReport>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (Platform.OS !== 'web') {
    return (
      <Card>
        <Body>Import games from Obsidian</Body>
        <Body muted>For now this works in the web app, which can read your vault folder.</Body>
      </Card>
    );
  }

  const choose = async () => {
    setProblem(undefined);
    setReport(undefined);
    const files = await pickVaultFiles();
    if (!files) return;
    if (files.length === 0) {
      setProblem('No game notes found. Choose the vault folder that holds your Deck folder.');
      setFound(undefined);
      return;
    }
    setFound({ ...readPluginGames(files), files: files.length });
  };

  const run = async () => {
    if (!found) return;
    setBusy(true);
    try {
      setReport(await importPluginGames(db, found.games, { newId: randomUUID }));
      setFound(undefined);
    } catch (reason) {
      setProblem(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  const tracked = found?.games.filter((game) => game.tracker).length ?? 0;
  return (
    <Card>
      <Body>Import games from Obsidian</Body>
      <Body muted>
        Choose your Cluestone vault folder. The game notes in each deck’s Games folder come in with their results, opponents and notes, and
        replays for games played with the tracker. Your decks are matched by name. Importing again skips games already here.
      </Body>
      {found && (
        <>
          <Body>
            Found {found.games.length} {found.games.length === 1 ? 'game' : 'games'} in {found.files} notes ({tracked} with a replay).
          </Body>
          {found.problems.map((entry) => (
            <Body key={entry.path} muted>
              Couldn’t read {entry.path}: {entry.reason}
            </Body>
          ))}
        </>
      )}
      {report && (
        <>
          <Body>
            Imported {report.imported} {report.imported === 1 ? 'game' : 'games'}
            {report.skipped ? `, skipped ${report.skipped} already here` : ''}.
          </Body>
          {report.missingDecks.length > 0 && (
            <Body muted>
              No deck here named {describeList(report.missingDecks)}, so those games have no deck on your seat. Add the deck with that name
              and import again, or choose the deck on each game’s page.
            </Body>
          )}
          {report.addedFriends.length > 0 && <Body muted>Added friends: {describeList(report.addedFriends)}.</Body>}
          {report.addedOpponentDecks.length > 0 && <Body muted>Added their decks: {describeList(report.addedOpponentDecks)}.</Body>}
        </>
      )}
      {problem && <Body muted>{problem}</Body>}
      <DialogActions>
        <DialogButton label={found ? 'Choose another folder' : 'Choose vault folder'} onPress={() => void choose()} />
        {found && found.games.length > 0 && (
          <DialogButton
            label={busy ? 'Importing…' : `Import ${found.games.length} ${found.games.length === 1 ? 'game' : 'games'}`}
            kind="primary"
            disabled={busy}
            onPress={() => void run()}
          />
        )}
      </DialogActions>
    </Card>
  );
}
