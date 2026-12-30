import { Button, Host, Image, Picker } from '@expo/ui/swift-ui';
import { buttonStyle, pickerStyle, tag, tint } from '@expo/ui/swift-ui/modifiers';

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

/** The card view switch (grid or list) as a system segmented control. */
export function NativeViewSwitch({ options, value, onChange }: { options: readonly { key: string; label: string }[]; value: string; onChange: (key: string) => void }) {
  return (
    <Host matchContents>
      <Picker selection={value} onSelectionChange={(key: string) => onChange(key)} modifiers={[pickerStyle('segmented')]}>
        {options.map((option) => (
          <Image key={option.key} systemName={(viewSymbols[option.key] ?? 'square') as never} modifiers={[tag(option.key)]} />
        ))}
      </Picker>
    </Host>
  );
}
