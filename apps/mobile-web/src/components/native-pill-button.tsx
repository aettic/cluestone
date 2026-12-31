/** The system's buttons for the list controls are iPhone and iPad only (native-pill-button.ios.tsx). */
export function nativePillModifiers(_selected: boolean, _color: string) {
  return [];
}

export function NativePillButton(_props: { label: string; systemImage: string; selected: boolean; onPress?: () => void }) {
  return null;
}

export function NativeViewSwitch(_props: { options: readonly { key: string; label: string }[]; value: string; onChange: (key: string) => void }) {
  return null;
}

export function NativeIconButton(_props: { label: string; systemImage: string; disabled?: boolean; onPress: () => void }) {
  return null;
}
