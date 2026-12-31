import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useLifeFont } from '@/components/life-font';

/** "0:42", or "1:05:09" once past an hour. */
export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
}

/**
 * How long the current turn has lasted. It starts over whenever the turn or the active player changes, and stops
 * while the game is paused. A game opened again later starts counting from that moment.
 */
export function TurnTimer({ turnKey, running }: { turnKey: string; running: boolean }) {
  const lifeFont = useLifeFont();
  const [elapsed, setElapsed] = useState(0);
  const state = useRef<{ key: string; before: number; since: number | undefined }>({ key: turnKey, before: 0, since: undefined });
  useEffect(() => {
    const current = state.current;
    if (current.key !== turnKey || (current.since === undefined && current.before === 0 && running)) {
      current.key = turnKey;
      current.before = 0;
      current.since = running ? Date.now() : undefined;
    } else if (running && current.since === undefined) {
      current.since = Date.now();
    } else if (!running && current.since !== undefined) {
      current.before += Date.now() - current.since;
      current.since = undefined;
    }
    const read = () => (current.before + (current.since === undefined ? 0 : Date.now() - current.since)) / 1000;
    setElapsed(read());
    if (!running) return;
    const id = setInterval(() => setElapsed(read()), 1000);
    return () => clearInterval(id);
  }, [turnKey, running]);
  return (
    <Text
      testID="turn-timer"
      accessibilityLabel={`Turn time ${formatElapsed(elapsed)}`}
      allowFontScaling={false}
      style={[styles.text, lifeFont]}>
      {formatElapsed(elapsed)}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 20, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, overflow: 'hidden', fontVariant: ['tabular-nums'], pointerEvents: 'none' },
});
