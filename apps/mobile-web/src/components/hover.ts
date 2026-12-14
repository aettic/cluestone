/**
 * Hover brightening on the web (src/app/_layout.tsx): every button, link and
 * tab brightens a little under the pointer, but the card art inside one keeps
 * its own brightness. These props mark the exceptions.
 */

/** Spread on a button that shouldn't brighten, such as a seat's life zones or a dialog's backdrop. */
export const noHover = { dataSet: { hover: 'none' } } as object;

/** Spread on a view to brighten it as if hovered, for a tile whose button lies behind its content. */
export function hoverLit(lit: boolean): object {
  return lit ? { dataSet: { hover: 'lit' } } : {};
}

/** The CSS for the rules above (web only). */
export const hoverCss = `@media (hover: hover) {
  [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="switch"], [role="menuitem"], [data-hover="lit"] {
    transition: filter 120ms ease-out;
  }
  [role="button"]:not([data-hover="none"]):not(:disabled):not([aria-disabled="true"]):hover,
  [role="link"]:hover, [role="tab"]:hover, [role="checkbox"]:hover, [role="switch"]:hover, [role="menuitem"]:hover,
  [data-hover="lit"] {
    filter: brightness(1.2);
  }
  /* Card art keeps its brightness: undo the button's. */
  [role="button"]:not([data-hover="none"]):hover img, [role="link"]:hover img, [data-hover="lit"] img {
    filter: brightness(0.834);
  }
}`;
