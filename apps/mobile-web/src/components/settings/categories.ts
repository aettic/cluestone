import { CirclePlay, Info, Layers, SlidersHorizontal, UserRound } from 'lucide-react-native';

/** Settings is split into these pages. General is the one that opens first (on the web, beside the list). */
export const settingsCategories = [
  { key: 'general', title: 'General', summary: 'Appearance, card prices, tips', Icon: SlidersHorizontal },
  { key: 'play', title: 'Play', summary: 'Life and commander damage in the tracker', Icon: CirclePlay },
  { key: 'decks', title: 'Decks and cards', summary: 'Archived decks, printings, card statuses and roles', Icon: Layers },
  { key: 'account', title: 'Account and data', summary: 'Your profile, sync, Obsidian import', Icon: UserRound },
  { key: 'about', title: 'About', summary: 'Version, privacy, legal notices', Icon: Info },
] as const;

export type SettingsCategory = (typeof settingsCategories)[number]['key'];

export const firstSettingsCategory: SettingsCategory = 'general';

export function isSettingsCategory(value: unknown): value is SettingsCategory {
  return settingsCategories.some((category) => category.key === value);
}
