import { type MentionableCard, findCardMentions } from '@cluestone/domain';
import { Pencil } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardPreview, type Hovered, hoveredRect } from '@/components/deck/card-preview';
import { radius, spacing } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** A card a note can link to: its key, its name and (for the hover preview) its image. */
export interface NoteCard extends MentionableCard {
  image?: string;
}

/**
 * A player's own note (on a card, or on a game) that links the cards it names. It reads
 * as text with each card name from the deck tappable: tap one to open it, or hover it
 * (web) to see it. Tap anywhere else, or the pencil, to edit; while editing it's a plain
 * text box, and names link again once you're done. The saved note is the plain text.
 *
 * While editing, the box grows with its text, and on the web its corner can be dragged to
 * make it taller.
 *
 * `saveDelay` saves that long after the last keystroke too; it always saves when the box
 * loses focus and when the note goes away (a dialog closing, say).
 */
export function LinkedNote({
  value,
  onSave,
  cards,
  onOpenCard,
  placeholder,
  label,
  saveDelay,
  autoFocus,
}: {
  /** Starts in the text box, focused: for a note just asked for. */
  autoFocus?: boolean;
  value: string;
  onSave: (text: string) => void;
  cards: readonly NoteCard[];
  onOpenCard?: (key: string) => void;
  placeholder: string;
  /** Names the box for screen readers. */
  label: string;
  saveDelay?: number;
}) {
  const colors = usePalette();
  const [text, setText] = useState(value);
  const [editing, setEditing] = useState(autoFocus ?? false);
  const [hovered, setHovered] = useState<Hovered>();
  // While editing, the box grows to fit what's in it (up to a limit, then it scrolls).
  const [contentHeight, setContentHeight] = useState(0);
  const saved = useRef(value);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef({ text, onSave });
  useEffect(() => {
    latest.current = { text, onSave };
  });
  const save = () => {
    clearTimeout(pending.current);
    const { text: current, onSave: write } = latest.current;
    if (current.trim() === saved.current.trim()) return;
    saved.current = current;
    write(current);
  };
  // Whatever is still unsaved goes when the note goes away.
  useEffect(() => () => save(), []);

  const boxStyle = [styles.box, { color: colors.text, backgroundColor: colors.surfaceRaised, borderColor: colors.border }];
  if (editing || text.trim() === '') {
    return (
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        multiline
        autoFocus={editing}
        value={text}
        onChangeText={(next) => {
          setText(next);
          clearTimeout(pending.current);
          if (saveDelay !== undefined) pending.current = setTimeout(save, saveDelay);
        }}
        onContentSizeChange={(event) => setContentHeight(event.nativeEvent.contentSize.height)}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          save();
          setEditing(false);
        }}
        // The web reports the box's whole scroll height, padding included; iOS reports the text's.
        style={[
          boxStyle,
          styles.input,
          { minHeight: Math.min(maxGrow, Math.max(minHeight, contentHeight + (Platform.OS === 'web' ? 2 : verticalPadding * 2 + 2))) },
        ]}
      />
    );
  }

  const byKey = new Map(cards.map((card) => [card.key, card]));
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${label.toLowerCase()}`} onPress={() => setEditing(true)} style={boxStyle}>
        <Text style={[styles.text, { color: colors.text }]}>
          {findCardMentions(text, cards).map((part, index) =>
            part.key ? (
              <Text
                key={index}
                accessibilityRole="link"
                onPress={onOpenCard ? () => onOpenCard(part.key!) : undefined}
                style={[styles.link, { color: colors.tint, textDecorationColor: colors.tint }]}
                {...(Platform.OS === 'web'
                  ? {
                      onPointerEnter: (event: unknown) => {
                        const rect = hoveredRect(event);
                        if (rect) setHovered({ image: byKey.get(part.key!)?.image, rect, kind: 'row' });
                      },
                      onPointerLeave: () => setHovered(undefined),
                    }
                  : {})}>
                {part.text}
              </Text>
            ) : (
              part.text
            ),
          )}
        </Text>
        <View style={styles.pencil} pointerEvents="none">
          <Pencil size={15} color={colors.textMuted} />
        </View>
      </Pressable>
      {hovered && <CardPreview hovered={hovered} />}
    </View>
  );
}

const minHeight = 88;
/** The tallest the box grows to fit its text before it scrolls instead. */
const maxGrow = 640;
const verticalPadding = 10;

const styles = StyleSheet.create({
  box: {
    minHeight,
    paddingHorizontal: 12,
    paddingVertical: verticalPadding,
    paddingRight: 34,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    fontSize: 15,
    lineHeight: 21,
    textAlignVertical: 'top',
    // On the web the corner can also be dragged to make the box taller.
    ...(Platform.OS === 'web' ? ({ resize: 'vertical' } as object) : {}),
  },
  text: { fontSize: 15, lineHeight: 21 },
  link: { fontWeight: '600', textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  pencil: { position: 'absolute', top: spacing.sm, right: spacing.sm },
});
