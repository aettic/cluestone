import { Redirect, useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Body, Card, Screen } from '@/components/screen';
import { type SettingsCategory, firstSettingsCategory, settingsCategories } from '@/components/settings/categories';
import { SettingsCards } from '@/components/settings/pages';
import { maxContentWidth, radius, spacing } from '@/theme/colors';
import { signInLeftovers } from '@/sync/social-sign-in';
import { usePalette } from '@/theme/use-palette';

/** The category list sits beside the page where the web has room for it. */
const sideBySideWidth = 760;
const listWidth = 240;

/**
 * Settings. Phones and iPads (and a narrow web window) open on the list of categories and push a
 * category's page; a wide web window shows the list at the left with the chosen page (General at
 * first) beside it.
 */
export function SettingsScreen({ category }: { category?: SettingsCategory }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const sideBySide = Platform.OS === 'web' && width >= sideBySideWidth;
  const open = (key: SettingsCategory) => router.navigate({ pathname: '/settings/[category]', params: { category: key } });

  // Apple and Google send the web page back to /settings; the sign-in belongs to Account and data.
  if (!category && signInLeftovers().length > 0) return <Redirect href="/settings/account" />;

  if (sideBySide) {
    const selected = category ?? firstSettingsCategory;
    const current = settingsCategories.find((entry) => entry.key === selected);
    return (
      <Screen title="Settings" maxWidth={maxContentWidth + listWidth + spacing.md}>
        <View style={styles.sideBySide}>
          <View style={styles.list}>
            <CategoryList selected={selected} onOpen={open} />
          </View>
          <View style={styles.page} aria-label={current?.title}>
            <SettingsCards category={selected} />
          </View>
        </View>
      </Screen>
    );
  }

  if (!category) {
    return (
      <Screen title="Settings">
        <CategoryList onOpen={open} />
      </Screen>
    );
  }
  const current = settingsCategories.find((entry) => entry.key === category);
  return (
    <Screen
      title={current?.title ?? 'Settings'}
      back={{ label: 'Settings', onPress: () => (router.canGoBack() ? router.back() : router.replace('/settings')) }}>
      <SettingsCards category={category} />
    </Screen>
  );
}

function CategoryList({ selected, onOpen }: { selected?: SettingsCategory; onOpen: (key: SettingsCategory) => void }) {
  const colors = usePalette();
  return (
    <Card>
      {settingsCategories.map(({ key, title, summary, Icon }) => {
        const isSelected = key === selected;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ selected: isSelected }}
            onPress={() => onOpen(key)}
            style={({ pressed }) => [
              styles.item,
              { backgroundColor: isSelected ? colors.surfaceRaised : 'transparent', opacity: pressed ? 0.7 : 1 },
            ]}>
            <Icon size={22} color={isSelected ? colors.tint : colors.textMuted} />
            <View style={styles.itemText}>
              <Body>{title}</Body>
              {/* Beside the page there isn't room for the summaries, and the page itself says it all. */}
              {!selected && <Body muted>{summary}</Body>}
            </View>
            {!selected && <ChevronRight size={20} color={colors.textMuted} />}
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  sideBySide: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  list: { width: listWidth },
  page: { flex: 1, gap: spacing.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.sm },
  itemText: { flex: 1, gap: 2 },
});
