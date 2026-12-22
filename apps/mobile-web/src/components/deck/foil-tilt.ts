import { DeviceMotion } from 'expo-sensors';
import { AppState } from 'react-native';

/**
 * One shared tilt reading for every foil card on screen (native only). The motion sensor runs only while at
 * least one foil card is mounted and the app is in the foreground, and at a modest rate, to spare the battery.
 * Listeners get a smoothed value from -1 (tipped left) to 1 (tipped right), 0 when held level.
 */
const intervalMs = 50;
/** Tilt, in radians, that moves the sheen all the way across (about 25 degrees). */
const fullTilt = 0.44;
/** Share of each new reading that is kept; the rest smooths out hand shake. */
const smoothing = 0.25;
/** Readings closer than this to the last one sent are skipped, so a still phone costs nothing. */
const deadband = 0.004;

type Listener = (tilt: number) => void;
const listeners = new Set<Listener>();
let sensor: { remove(): void } | undefined;
let appState: { remove(): void } | undefined;
let starting = false;
let smoothed = 0;
let sent = 0;

function stopSensor() {
  sensor?.remove();
  sensor = undefined;
}

function startSensor() {
  if (sensor || starting || listeners.size === 0 || AppState.currentState !== 'active') return;
  starting = true;
  DeviceMotion.isAvailableAsync().then(
    (ok) => {
      starting = false;
      if (!ok || sensor || listeners.size === 0) return;
      DeviceMotion.setUpdateInterval(intervalMs);
      sensor = DeviceMotion.addListener((data) => {
        const gamma = data.rotation?.gamma;
        if (typeof gamma !== 'number') return;
        const target = Math.max(-1, Math.min(1, gamma / fullTilt));
        smoothed += (target - smoothed) * smoothing;
        if (Math.abs(smoothed - sent) < deadband) return;
        sent = smoothed;
        listeners.forEach((listener) => listener(sent));
      });
    },
    () => {
      starting = false;
    },
  );
}

/** Start following the tilt; returns the function that stops. The sensor is off whenever nobody listens. */
export function subscribeFoilTilt(listener: Listener): () => void {
  listeners.add(listener);
  listener(sent);
  if (listeners.size === 1) {
    appState = AppState.addEventListener('change', (state) => (state === 'active' ? startSensor() : stopSensor()));
  }
  startSensor();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopSensor();
      appState?.remove();
      appState = undefined;
    }
  };
}

/** Whether this device has a motion sensor to follow; when it doesn't, the slow idle shimmer is used. */
export function foilTiltAvailable(): Promise<boolean> {
  return DeviceMotion.isAvailableAsync().catch(() => false);
}
