import { discardUnfinishedGame, loadUnfinishedGame, saveTrackerGame } from '@cluestone/db';
import type { TrackerGame } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** Waits this long after the last change before writing, so quick taps make one save. */
const saveDelay = 400;

/**
 * The tracker's game, kept on the device: the last unfinished game comes back
 * when the app opens, and every change is saved shortly after it happens.
 *
 * `game` is undefined while the saved game is being read. `startOver` replaces
 * the game with a new one; an unfinished game it replaces is removed, while an
 * ended game stays saved for the game history.
 */
export function useSavedGame(create: () => TrackerGame) {
  const db = useSQLiteContext();
  const [state, setState] = useState<{ id: string; game: TrackerGame }>();
  // Saves run one after another, never at the same time.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current.then(task).catch((error: unknown) => console.warn('Could not save the game', error));
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadUnfinishedGame(db)
      .catch(() => null)
      .then((saved) => {
        if (!cancelled) setState(saved ?? { id: randomUUID(), game: create() });
      });
    return () => {
      cancelled = true;
    };
    // Only on first open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  // Save after changes settle, and right away when the app goes to the background or the screen closes.
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);
  const saved = useRef<TrackerGame>(undefined);
  const flush = useCallback(() => {
    const current = latest.current;
    if (!current || saved.current === current.game) return;
    saved.current = current.game;
    run(() => saveTrackerGame(db, current.id, current.game, randomUUID));
  }, [db, run]);
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(flush, saveDelay);
    return () => clearTimeout(timer);
  }, [flush, state]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') flush();
    });
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  const setGame = useCallback((update: (game: TrackerGame) => TrackerGame) => {
    setState((current) => (current ? { ...current, game: update(current.game) } : current));
  }, []);

  const startOver = useCallback(
    (game: TrackerGame) => {
      // Write the old game's last changes first, so a game that just ended is kept.
      flush();
      const replaced = latest.current;
      if (replaced) run(() => discardUnfinishedGame(db, replaced.id));
      setState({ id: randomUUID(), game });
    },
    [db, flush, run],
  );

  return { game: state?.game, setGame, startOver };
}
