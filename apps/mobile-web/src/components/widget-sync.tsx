import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { useSelfProfileId } from '@/data/profile';
import { syncWidget } from '@/data/widget-sync';

/**
 * Keeps the Home Screen widget's copy of your decks fresh: on start, when sync brings changes from
 * another device, and whenever the app goes to the background (where local edits and new games land).
 */
export function WidgetSync() {
  const db = useDatabase();
  const profileId = useSelfProfileId();
  useEffect(() => {
    if (Platform.OS !== 'ios' || !profileId) return;
    const run = () => void syncWidget(db, profileId).catch(() => undefined);
    run();
    const stopChanges = onDataChanged(run);
    const stopState = AppState.addEventListener('change', (state) => state !== 'active' && run());
    return () => {
      stopChanges();
      stopState.remove();
    };
  }, [db, profileId]);
  return null;
}
