import { Button, Host, Menu } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, disabled, labelStyle, tint } from '@expo/ui/swift-ui/modifiers';

import { usePalette } from '@/theme/use-palette';

/** The system look every control in a list's control row shares: a glass button, filled with the tint when it is on. */
export function nativePillModifiers(selected: boolean, color: string) {
  return selected ? [buttonStyle('glassProminent'), tint(color)] : [buttonStyle('glass')];
}

/** A system button for the control row above a card list (Filter, Select). */
export function NativePillButton({ label, systemImage, selected, onPress }: { label: string; systemImage: string; selected: boolean; onPress?: () => void }) {
  const colors = usePalette();
  return (
    <Host matchContents>
      <Button label={label} systemImage={systemImage as never} onPress={onPress} modifiers={nativePillModifiers(selected, colors.tint)} />
    </Host>
  );
}

const viewSymbols: Record<string, string> = { grid: 'square.grid.2x2', list: 'list.bullet' };
const viewNames: Record<string, string> = { grid: 'Grid', list: 'List' };

/**
 * The card view (grid or list) as a system menu button, the same kind of control as Filter, Sort and Select, so
 * the whole row behaves alike. (A segmented picker in its place didn't hold with the others while scrolling.)
 */
export function NativeViewSwitch({ options, value, onChange }: { options: readonly { key: string; label: string }[]; value: string; onChange: (key: string) => void }) {
  const colors = usePalette();
  return (
    <Host matchContents>
      <Menu label={viewNames[value] ?? 'View'} systemImage={viewSymbols[value] ?? 'square'} modifiers={nativePillModifiers(false, colors.tint)}>
        {options.map((option) => (
          <Button
            key={option.key}
            // Every item keeps its own icon, so the current one is marked with a check after its name.
            label={`${viewNames[option.key] ?? option.label}${value === option.key ? ' ✓' : ''}`}
            systemImage={(viewSymbols[option.key] ?? 'square') as never}
            onPress={() => onChange(option.key)}
          />
        ))}
      </Menu>
    </Host>
  );
}

/** A round, icon-only system button (the label is only for VoiceOver). */
export function NativeIconButton({ label, systemImage, disabled: off, onPress }: { label: string; systemImage: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Host matchContents>
      <Button label={label} systemImage={systemImage as never} onPress={onPress} modifiers={[buttonStyle('glass'), buttonBorderShape('circle'), labelStyle('iconOnly'), disabled(!!off)]} />
    </Host>
  );
}
