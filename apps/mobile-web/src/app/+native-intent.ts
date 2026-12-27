/**
 * Rewrites links that open the app from outside, before they are routed.
 *
 * The widget's New game link is the same every time, and the tracker acts when the request
 * changes. A new value for each tap, like the app's own New game buttons use, makes sure every
 * tap counts even if the last request is still on the page.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return path.replace(/([?&]new=)widget\b/, `$1${Date.now()}`);
}
