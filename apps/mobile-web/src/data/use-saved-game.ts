import { copyGameSeats, discardUnfinishedGame, loadUnfinishedGame, saveTrackerGame } from '@cluestone/db';
import type { TrackerGame } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';
import { useDatabase } from '@/data/database';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** Waits this long after the last change before writing, so quick taps make one save. */
const saveDelay = 400;

/**
 * The tracker's game, kept on the device: the last unfinished game comes back
 * when the app opens, and every change is saved shortly after it happens.
 *
 * `game` is undefined while the saved game is being read. `startOver` replaces
 * the game with a new one; an unfinished game it replaces is removed, while an
 * ended game stays saved for the game history. With `keepSeats`, the new game
 * gets the same players and decks. `withGame` runs a change to the game's
 * records (its seats, say) once the game is saved, and in order with saves.
 */
export function useSavedGame(create: () => TrackerGame) {
  const db = useDatabase();
  const [state, setState] = useState<{ id: string; game: TrackerGame }>();
  // Saves run one after another, never at the same time.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback((task: () => Promise<void>) => {
    const next = queue.current.then(task);
    queue.current = next.catch((error: unknown) => console.warn('Could not save the game', error));
    return next;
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
  // A layout effect, so it runs before the tracker's own effects: one of those may start a new game,
  // which this would otherwise put back to the old one.
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);
  const saved = useRef<TrackerGame>(undefined);
  const flush = useCallback(() => {
    const current = latest.current;
    if (!current || saved.current === current.game) return;
    saved.current = current.game;
    void run(() => saveTrackerGame(db, current.id, current.game, randomUUID));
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
    (game: TrackerGame, options: { keepSeats?: boolean } = {}) => {
      // Write the old game's last changes first, so a game that just ended is kept.
      flush();
      const replaced = latest.current;
      const id = randomUUID();
      if (replaced && options.keepSeats) {
        void run(async () => {
          await saveTrackerGame(db, id, game, randomUUID);
          await copyGameSeats(db, replaced.id, id, game.seatCount, randomUUID);
        });
      }
      if (replaced) void run(() => discardUnfinishedGame(db, replaced.id));
      const next = { id, game };
      latest.current = next;
      setState(next);
    },
    [db, flush, run],
  );

  const withGame = useCallback(
    (task: (id: string) => Promise<void>) => {
      flush();
      const current = latest.current;
      if (!current) return Promise.resolve();
      return run(async () => {
        // A game that has just started may not have been written yet.
        if (saved.current !== current.game) {
          saved.current = current.game;
          await saveTrackerGame(db, current.id, current.game, randomUUID);
        }
        await task(current.id);
      });
    },
    [db, flush, run],
  );

  return { id: state?.id, game: state?.game, setGame, startOver, withGame };
}
