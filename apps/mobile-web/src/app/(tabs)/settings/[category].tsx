import { Redirect, useLocalSearchParams } from 'expo-router';

import { isSettingsCategory } from '@/components/settings/categories';
import { SettingsScreen } from '@/components/settings/settings-screen';

/** One page of Settings, such as /settings/account. */
export default function SettingsCategoryPage() {
  const { category } = useLocalSearchParams<{ category: string }>();
  if (!isSettingsCategory(category)) return <Redirect href="/settings" />;
  return <SettingsScreen category={category} />;
}
