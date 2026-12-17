import { ClipboardPen, Trash2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useRef } from 'react';

import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const editColor = '#e08a1e';
const deleteColor = '#d9453e';
const buttonWidth = 84;

/** Whether rows swipe: iPhone and iPad, where people expect it. Web and Android keep plain rows. */
export const canSwipeRows = Platform.OS === 'ios';

/**
 * A list row that swipes left to show Change result and Delete, in the style of iOS's own
 * swipe actions: two square-edged buttons beside the row, the destructive one last in red.
 * Elsewhere the row is shown as it is.
 */
export function SwipeRow({ children, onEdit, onDelete }: { children: ReactNode; onEdit?: () => void; onDelete: () => void }) {
  const ref = useRef<SwipeableMethods>(null);
  const colors = usePalette();
  if (!canSwipeRows) return <>{children}</>;
  const act = (action: () => void) => () => {
    ref.current?.close();
    action();
  };
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={2}
      rightThreshold={40}
      overshootRight={false}
      containerStyle={styles.container}
      // The buttons sit behind the row. The row dims while pressed, and without a solid backing
      // of the page's color they would show through it.
      childrenContainerStyle={{ backgroundColor: colors.background, borderRadius: radius.md }}
      renderRightActions={() => (
        <View style={styles.actions}>
          {onEdit && <SwipeButton label="Change result" Icon={ClipboardPen} color={editColor} onPress={act(onEdit)} />}
          <SwipeButton label="Delete" Icon={Trash2} color={deleteColor} onPress={act(onDelete)} />
        </View>
      )}>
      {children}
    </ReanimatedSwipeable>
  );
}

function SwipeButton({ label, Icon, color, onPress }: { label: string; Icon: typeof Trash2; color: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: color }, pressed && styles.pressed]}>
      <Icon size={22} color="#fff" />
      <Text numberOfLines={2} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: radius.md },
  actions: { flexDirection: 'row', marginLeft: spacing.sm, borderRadius: radius.md, overflow: 'hidden' },
  button: { width: buttonWidth, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6 },
  pressed: { opacity: 0.8 },
  label: { color: '#fff', fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
