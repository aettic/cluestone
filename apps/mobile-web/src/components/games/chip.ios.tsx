import { Button, Host } from '@expo/ui/swift-ui';
import { buttonStyle, tint } from '@expo/ui/swift-ui/modifiers';
import { ArrowLeftRight, ChartLine, Download, type LucideIcon, NotebookPen, Trash2, Undo2 } from 'lucide-react-native';

import { usePalette } from '@/theme/use-palette';

/** The system symbol that goes with each Lucide icon a chip is given. */
const symbols = new Map<LucideIcon, string>([
  [ArrowLeftRight, 'arrow.left.arrow.right'],
  [ChartLine, 'chart.xyaxis.line'],
  [Download, 'square.and.arrow.down'],
  [NotebookPen, 'square.and.pencil'],
  [Trash2, 'trash'],
  [Undo2, 'arrow.uturn.backward'],
]);

/** A chip as a system glass button on iPhone and iPad: filled with the tint when selected. */
export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  icon?: LucideIcon;
  selected?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const colors = usePalette();
  const systemImage = icon ? symbols.get(icon) : undefined;
  return (
    <Host matchContents>
      <Button
        label={label}
        systemImage={systemImage as never}
        onPress={onPress}
        modifiers={selected ? [buttonStyle('glassProminent'), tint(colors.tint)] : [buttonStyle('glass')]}
      />
    </Host>
  );
}
