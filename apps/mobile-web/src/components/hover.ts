/**
 * Hover brightening on the web (src/app/_layout.tsx): under the pointer, a
 * button's own background lightens a little. The light is a layer between the
 * button's background and its content, so text, icons and card art inside
 * stay exactly as they are, and nothing flickers.
 */

/** Spread on a button that shouldn't brighten, such as a seat's life zones or a dialog's backdrop. */
export const noHover = { dataSet: { hover: 'none' } } as object;

const roles = ['button', 'link', 'tab', 'checkbox', 'switch', 'menuitem'];
const buttons = roles.map((role) => `[role="${role}"]:not([data-hover="none"])`);
const layers = buttons.map((selector) => `${selector}::before`).join(', ');
const lit = buttons.map((selector) => `${selector}:not([aria-disabled="true"]):hover::before`).join(', ');

/** The CSS for the rules above (web only). */
export const hoverCss = `@media (hover: hover) {
  ${buttons.join(', ')} { isolation: isolate; }
  ${layers} {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background: rgba(255, 255, 255, 0.06);
    opacity: 0;
    pointer-events: none;
    transition: opacity 120ms ease-out;
  }
  ${lit} { opacity: 1; }
}
@media (hover: hover) and (prefers-color-scheme: light) {
  ${layers} { background: rgba(0, 0, 0, 0.045); }
}`;
