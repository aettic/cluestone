import type { LucideIcon } from 'lucide-react-native';
import * as lucide from 'lucide-react-native/icons';

/**
 * Every Lucide icon by its kebab-case name (`shield-x`), for icons the player
 * picks, such as a custom card status's. Old aliases of the same icon are left out.
 */
export const lucideIcons: Readonly<Record<string, LucideIcon>> = {};
const seen = new Set<LucideIcon>();
for (const [pascal, icon] of Object.entries(lucide as Record<string, LucideIcon>)) {
  if (seen.has(icon)) continue;
  seen.add(icon);
  (lucideIcons as Record<string, LucideIcon>)[toKebab(pascal)] = icon;
}

/** All icon names, alphabetically. */
export const lucideIconNames: readonly string[] = Object.keys(lucideIcons).sort();

function toKebab(pascal: string): string {
  return pascal.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}
