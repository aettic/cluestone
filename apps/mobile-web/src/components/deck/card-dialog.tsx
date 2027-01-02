import type { EntryEdit } from '@cluestone/db';
import { type Finish, type PrintedCard, canBeCommander, formatPrice, gameChangerStatus, priceOf } from '@cluestone/domain';
import { Image } from 'expo-image';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  FolderInput,
  Images,
  type LucideIcon,
  Minus,
  Plus,
  SlidersHorizontal,
  Trash,
  X,
  Zap,
} from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import type { SFSymbol } from 'sf-symbols-typescript';
import { ActivityIndicator, Animated, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';

import { useAppSettings } from '@/components/app-settings';
import { ArtistCredit, CardRules } from '@/components/card-text';
import { Dialog, DialogActions, DialogButton, DialogText, keyboardScroll } from '@/components/dialog';
import { NativeIconButton } from '@/components/native-pill-button';
import { BottomInset, PageSafeArea } from '@/components/page-safe-area';
import { useToolbarActions, useToolbarBack } from '@/components/toolbar-actions';
import { useToolbarInset } from '@/components/toolbar-inset';
import { isNativeChrome, pageEdges } from '@/components/use-small-screen';
import { hoveredRect, useCardPreview } from '@/components/deck/card-preview';
import { FlipButton, useCardFlip } from '@/components/deck/card-flip';
import { OtherDecks } from '@/components/deck/other-decks';
import { FoilShine } from '@/components/deck/foil-shine';
import type { ListEntry } from '@/data/deck-list';
import { UniversesBeyondMark, UniversesBeyondToggle, useHideUniversesBeyond } from '@/components/universes-beyond';
import { scryfall } from '@/data/scryfall';
import { radius, spacing, withAlpha } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { describeError } from '@/components/error-details';

const finishLabels: Record<Finish, string> = {
  nonfoil: 'Nonfoil',
  foil: 'Foil',
  etched: 'Etched',
};

/**
 * One card of a deck: its image on the left (on top on narrow screens) and on
 * the right its name, actions, copies and finish, statuses, Oracle text with
 * the artist, and roles.
 */
export function CardDialog({
  entry,
  warning,
  labels,
  onEdit,
  onChooseCategory,
  primary,
  onClose,
  onStep,
  readOnly,
  badge,
  deckId,
}: {
  entry: ListEntry;
  /** The deck this card is in; with it the dialog lists your other decks that have the card. */
  deckId?: string;
  warning?: string;
  /** For one of a deck's two commanders: whether it's the primary one, shown in front. */
  primary?: PrimaryCommander;
  /** The card's status switches or its roles, as the dialog asks for them. */
  labels?: (show: 'statuses' | 'roles' | 'note') => ReactNode;
  /** Applies edits to the deck; a new printing comes with the card to cache. */
  onEdit: (edits: EntryEdit[], printing?: PrintedCard) => Promise<void>;
  /** For a maybeboard card: offers its categories to move it to. */
  onChooseCategory?: () => void;
  onClose: () => void;
  /** Steps to the previous or next card in the deck's list (round the ends, with the commander between). */
  onStep?: (delta: 1 | -1) => void;
  /** A past revision's card: nothing here changes the list, so Edit, Move and Remove are left out. */
  readOnly?: boolean;
  /** A tag under the name, such as Added or Removed when the card is opened from a revision comparison. */
  badge?: { label: string; color: string };
}) {
  const colors = usePalette();
  const { width } = useWindowDimensions();
  const [editingCard, setEditingCard] = useState(false);
  const [choosingPrinting, setChoosingPrinting] = useState(false);
  const [hint, setHint] = useState<string>();
  const card = entry.card;
  const edit = (changes: Extract<EntryEdit, { kind: 'update' }>['changes']) => onEdit([{ kind: 'update', entryId: entry.id, changes }]);
  const name = card?.name ?? 'Card';
  const { currency } = useAppSettings();
  const price = priceOf(card, entry.finish, currency);

  const faces = card?.images ?? [];
  const { face, flip, style: turning } = useCardFlip(faces.length);
  const [cardWidth, setCardWidth] = useState(0);

  const actions: {
    label: string;
    Icon: LucideIcon;
    sfSymbol: SFSymbol;
    onPress: () => void;
    danger?: boolean;
  }[] = readOnly
    ? []
    : [
    ...(card ? [{ label: 'Edit card', Icon: SlidersHorizontal, sfSymbol: 'slider.horizontal.3' as const, onPress: () => setEditingCard(true) }] : []),
    entry.section === 'main'
      ? {
          label: 'Move to maybeboard',
          Icon: ArrowRightLeft,
          sfSymbol: 'arrow.left.arrow.right' as const,
          onPress: () => void edit({ section: 'maybeboard', commander: false }).then(onClose),
        }
      : {
          label: 'Move to deck',
          Icon: ArrowRightLeft,
          sfSymbol: 'arrow.left.arrow.right' as const,
          onPress: () => void edit({ section: 'main' }).then(onClose),
        },
    ...(entry.section === 'maybeboard' && onChooseCategory
      ? [{ label: 'Move to category', Icon: FolderInput, sfSymbol: 'folder' as const, onPress: onChooseCategory }]
      : []),
    {
      label: 'Remove',
      Icon: Trash,
      sfSymbol: 'trash' as const,
      danger: true,
      onPress: () => void onEdit([{ kind: 'remove', entryId: entry.id }]).then(onClose),
    },
  ];

  // On iPhone Duo the card view fills the page (a dialog would cover the side bar), and its buttons
  // are in the bar: Close first, then Edit, Move and Remove.
  useToolbarBack(isNativeChrome ? { label: 'Close', sfSymbol: 'xmark', onPress: onClose } : undefined);
  useToolbarActions(
    isNativeChrome
      ? actions.map((action) => ({
          key: action.label,
          label: action.label,
          Icon: action.Icon,
          sfSymbol: action.sfSymbol,
          destructive: action.danger,
          onPress: action.onPress,
        }))
      : [],
    `${entry.id} ${entry.section} ${!!card} ${!!onChooseCategory}`,
  );

  // If the picture won't load (Scryfall's image server can be down), show the card's name in its place
  // and ask again after a pause, rather than leaving a blank card.
  const sources = [faces[face]?.normal, faces[face]?.small].filter((url): url is string => !!url);
  // Failures are counted per picture, so turning to the other face or stepping to another card starts fresh.
  const imageKey = sources[0] ?? '';
  const [failureCount, setFailureCount] = useState({ key: imageKey, count: 0 });
  const failures = failureCount.key === imageKey ? failureCount.count : 0;
  const setFailures = (update: (count: number) => number) =>
    setFailureCount((current) => ({ key: imageKey, count: update(current.key === imageKey ? current.count : 0) }));
  const [attempt, setAttempt] = useState(0);
  const failed = sources.length > 0 && failures >= sources.length;
  useEffect(() => {
    if (!failed || attempt >= 3) return;
    const timer = setTimeout(() => {
      setAttempt((count) => count + 1);
      setFailures(() => 0);
    }, 8000 * (attempt + 1));
    return () => clearTimeout(timer);
  }, [failed, attempt]);
  const image = failures < sources.length ? sources[failures] : undefined;

  if (editingCard && card) {
    return <EditCard entry={entry} card={card} primary={primary} onEdit={onEdit} onClose={() => setEditingCard(false)} />;
  }

  if (choosingPrinting && card) {
    return (
      <PrintingPicker
        card={card}
        onClose={() => setChoosingPrinting(false)}
        onChoose={async (chosen) => {
          setChoosingPrinting(false);
          if (chosen.id === card.id) return;
          await onEdit(
            [
              {
                kind: 'update',
                entryId: entry.id,
                changes: {
                  printing_id: chosen.id,
                  ...(chosen.finishes.includes(entry.finish) ? {} : { finish: chosen.finishes[0] ?? 'nonfoil' }),
                },
              },
            ],
            chosen,
          );
        }}
      />
    );
  }

  const wide = width >= 760;
  const content = (
    <>
    {/* Rebuilt when the layout switches (turning the phone), so no width measured for the other layout lingers. */}
    <View key={wide ? 'wide' : 'narrow'} style={[styles.layout, wide && styles.layoutWide]}>
      <View style={[styles.imageColumn, wide && styles.imageColumnWide]}>
        {image ? (
          <View style={styles.cardFrame} onLayout={(event) => setCardWidth(event.nativeEvent.layout.width)}>
            <Animated.View style={[styles.card, turning]}>
              <Image
                key={`${image}-${attempt}`}
                source={{ uri: image }}
                onError={() => setFailures((count) => count + 1)}
                style={[StyleSheet.absoluteFill, styles.noSelect]}
                contentFit="contain"
                cachePolicy="memory-disk"
                accessibilityLabel={`${name} card image${faces.length > 1 ? (face === 0 ? ', front face' : ', back face') : ''}`}
              />
              <FoilShine finish={entry.finish} radius={22} tilt />
            </Animated.View>
            {faces.length > 1 && <FlipButton cardWidth={cardWidth} onFlip={flip} />}
          </View>
        ) : (
          <View style={[styles.card, styles.imageFallback, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
            {failed && (
              <Text accessibilityLabel={`${name}, card image unavailable`} style={[styles.fallbackName, { color: colors.text }]}>
                {name}
              </Text>
            )}
          </View>
        )}
        {(onStep || (card && !readOnly)) && (
          <View style={styles.stepRow}>
            {onStep && (Platform.OS === 'ios' ? <NativeIconButton label="Previous card" systemImage="arrow.left" onPress={() => onStep(-1)} /> : <RoundButton label="Previous card" Icon={ArrowLeft} onPress={() => onStep(-1)} />)}
            {card && !readOnly && (Platform.OS === 'ios' ? <NativeIconButton label="Choose a printing" systemImage="photo.on.rectangle.angled" onPress={() => setChoosingPrinting(true)} /> : <RoundButton label="Choose a printing" Icon={Images} onPress={() => setChoosingPrinting(true)} />)}
            {onStep && (Platform.OS === 'ios' ? <NativeIconButton label="Next card" systemImage="arrow.right" onPress={() => onStep(1)} /> : <RoundButton label="Next card" Icon={ArrowRight} onPress={() => onStep(1)} />)}
          </View>
        )}
      </View>

      <View style={styles.details}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>
            {name}
          </Text>
          {!isNativeChrome && <RoundButton label="Close" Icon={X} onPress={onClose} />}
        </View>
        {badge && (
          <View style={[styles.badge, { borderColor: badge.color }]}>
            <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
          </View>
        )}
        {card && (
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            {entry.quantity}x · {card.setName} ({card.set.toUpperCase()}) #{card.collectorNumber} · {finishLabels[entry.finish]}
            {price !== undefined && ` · ≈ ${formatPrice(price, currency)}`}
          </Text>
        )}
        {card?.gameChanger && (
          <View
            accessible
            accessibilityLabel="Game Changer, from Scryfall"
            style={[styles.gameChanger, { backgroundColor: withAlpha(gameChangerStatus.color, 0.25) }]}>
            <View style={[styles.gameChangerIcon, { backgroundColor: gameChangerStatus.color }]}>
              <Zap size={14} color="#281f08" strokeWidth={2.4} />
            </View>
            <Text style={[styles.gameChangerText, { color: colors.text }]}>Game Changer</Text>
          </View>
        )}

        {!isNativeChrome && (
        <View style={styles.actionRow}>
          {actions.map((action) => (
            <RoundButton key={action.label} {...action} onHover={setHint} />
          ))}
          {hint && <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text>}
        </View>
        )}

        {warning && <DialogText>⚠️ {warning}</DialogText>}

        {labels && <Section title="Card status">{labels('statuses')}</Section>}

        {labels && <Section title="Notes">{labels('note')}</Section>}

        {!!card?.oracleText && (
          <Section title="Card text">
            <CardRules name={card.name} oracleText={card.oracleText} />
            <ArtistCredit artist={card.artist} align="right" />
          </Section>
        )}

        {labels && <Section title="Card roles">{labels('roles')}</Section>}

        {deckId && card && !readOnly && (
          <OtherDecks deckId={deckId} oracleId={card.oracleId} onLeave={onClose} section={(list) => <Section title="In your other decks">{list}</Section>} />
        )}
      </View>
    </View>
    </>
  );
  if (isNativeChrome) return <DuoCardPage>{content}</DuoCardPage>;
  return (
    <Dialog title={name} onClose={onClose} maxWidth={wide ? 1040 : 480} showTitle={false}>
      {content}
    </Dialog>
  );
}

/**
 * Edit card: which printing, how many copies, which finish and whether it's a
 * commander. Nothing changes until Save changes.
 */
export interface PrimaryCommander {
  value: boolean;
  onChange: (primary: boolean) => Promise<void>;
}

function EditCard({
  entry,
  card,
  primary,
  onEdit,
  onClose,
}: {
  entry: ListEntry;
  card: PrintedCard;
  primary?: PrimaryCommander;
  onEdit: (edits: EntryEdit[], printing?: PrintedCard) => Promise<void>;
  onClose: () => void;
}) {
  const colors = usePalette();
  const { width } = useWindowDimensions();
  const [printing, setPrinting] = useState(card);
  const [quantity, setQuantity] = useState(entry.quantity);
  const [finish, setFinish] = useState<Finish>(entry.finish);
  const [commander, setCommander] = useState(entry.commander === 1);
  const [isPrimary, setIsPrimary] = useState(primary?.value ?? false);
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const canCommand = entry.section === 'main' && (entry.commander === 1 || canBeCommander(card));

  if (choosing) {
    return (
      <PrintingPicker
        card={printing}
        onClose={() => setChoosing(false)}
        onChoose={async (chosen) => {
          setPrinting(chosen);
          if (!chosen.finishes.includes(finish)) setFinish(chosen.finishes[0] ?? 'nonfoil');
          setChoosing(false);
        }}
      />
    );
  }

  const save = async () => {
    setSaving(true);
    const changed = printing.id !== card.id;
    await onEdit(
      [
        {
          kind: 'update',
          entryId: entry.id,
          changes: {
            ...(changed ? { printing_id: printing.id } : {}),
            quantity,
            finish,
            ...(canCommand ? { commander } : {}),
          },
        },
      ],
      changed ? printing : undefined,
    );
    if (primary && commander && isPrimary !== primary.value) await primary.onChange(isPrimary);
    onClose();
  };

  const wide = width >= 760;
  const image = printing.images[0]?.normal;
  return (
    <Dialog title="Edit card" onClose={onClose} maxWidth={wide ? 900 : 480}>
      {/* Rebuilt when the layout switches (turning the phone), so no width measured for the other layout lingers. */}
      <View key={wide ? 'wide' : 'narrow'} style={[styles.layout, wide && styles.layoutWide]}>
        <View style={[styles.imageColumn, wide && styles.editImage]}>
          {image ? (
            <Image source={{ uri: image }} style={[styles.card, styles.noSelect]} contentFit="contain" cachePolicy="memory-disk" />
          ) : (
            <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]} />
          )}
        </View>
        <View style={styles.details}>
          <Text style={[styles.editName, { color: colors.text }]}>{printing.name}</Text>
          <Text style={[styles.editSet, { color: colors.text }]}>
            {printing.setName} ({printing.set.toUpperCase()}) #{printing.collectorNumber}
          </Text>
          <Field label="Browse printings">
            <Pressable
              accessibilityRole="button"
              onPress={() => setChoosing(true)}
              style={({ pressed }) => [styles.pill, { backgroundColor: colors.surfaceRaised }, pressed && { opacity: 0.7 }]}>
              <Images size={20} color={colors.text} />
              <Text style={[styles.pillText, { color: colors.text }]}>Choose a printing</Text>
            </Pressable>
          </Field>
          <Field label="Quantity">
            <View style={styles.stepper}>
              <RoundButton label="One fewer" Icon={Minus} disabled={quantity <= 1} onPress={() => setQuantity(quantity - 1)} />
              <Text style={[styles.quantity, { color: colors.text }]} accessibilityLabel={`${quantity} copies`}>
                {quantity}
              </Text>
              <RoundButton label="One more" Icon={Plus} onPress={() => setQuantity(quantity + 1)} />
            </View>
          </Field>
          <Field label="Finish">
            <View style={styles.finishes}>
              {printing.finishes.map((option) => (
                <DialogButton key={option} label={finishLabels[option]} selected={finish === option} onPress={() => setFinish(option)} />
              ))}
            </View>
          </Field>
          {canCommand && (
            <Field label="Commander">
              <Switch accessibilityLabel="Commander" value={commander} onValueChange={setCommander} />
            </Field>
          )}
          {/* Only with two commanders: which one shows in front on the deck page. */}
          {primary && commander && (
            <Field label="Primary commander">
              <Switch accessibilityLabel="Primary commander" value={isPrimary} onValueChange={setIsPrimary} />
            </Field>
          )}
          {/* On iOS and iPadOS these are the X and the checkmark in the top bar (the Duo's side strip). */}
          <DialogActions>
            <DialogButton label="Cancel" onPress={onClose} />
            <DialogButton label={saving ? 'Saving…' : 'Save changes'} save kind="primary" disabled={saving} onPress={() => void save()} />
          </DialogActions>
        </View>
      </View>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const colors = usePalette();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.fieldValue}>{children}</View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const colors = usePalette();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** A round icon button. On the web, hovering it names it beside the action row. */
function RoundButton({
  label,
  Icon,
  disabled,
  selected,
  danger,
  onPress,
  onHover,
}: {
  label: string;
  Icon: LucideIcon;
  disabled?: boolean;
  selected?: boolean;
  danger?: boolean;
  onPress: () => void;
  onHover?: (label: string | undefined) => void;
}) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => onHover?.(label)}
      onHoverOut={() => onHover?.(undefined)}
      style={({ pressed }) => [
        styles.round,
        {
          backgroundColor: selected ? colors.tint : colors.surfaceRaised,
          borderColor: colors.border,
        },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.7 },
      ]}>
      <Icon size={22} color={danger ? '#e5534b' : selected ? '#fff' : colors.text} />
    </Pressable>
  );
}

/**
 * A printing's set code and collector number as printed on the card, like
 * CMM-004: Scryfall leaves out the leading zeros, so the number is padded to three digits.
 */
export function printingCode(printing: Pick<PrintedCard, 'set' | 'collectorNumber'>): string {
  const number = printing.collectorNumber.replace(/^\d+/, (digits) => digits.padStart(3, '0'));
  return `${printing.set.toUpperCase()}-${number}`;
}

/** Every paper printing of a card, as images to pick from. */
function PrintingPicker({
  card,
  onChoose,
  onClose,
}: {
  card: PrintedCard;
  onChoose: (printing: PrintedCard) => Promise<void>;
  onClose: () => void;
}) {
  const colors = usePalette();
  const [printings, setPrintings] = useState<PrintedCard[]>();
  /** Ids of the Universes Beyond printings, marked in the list. */
  const [universesBeyond, setUniversesBeyond] = useState<Set<string>>(new Set());
  const [hideUniversesBeyond, setHideUniversesBeyond] = useHideUniversesBeyond();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Scryfall's card data doesn't say which printings are Universes Beyond, so a second search finds them.
        // Without it the list still shows, just unmarked.
        const ubIds = scryfall.universesBeyondPrintingIds(card.oracleId).catch(() => new Set<string>());
        let page = await scryfall.printings(card.oracleId);
        const all = [...page.cards];
        // A few cards have hundreds of printings; four pages is plenty to choose from.
        for (let pages = 1; page.next && pages < 4; pages++) {
          page = await page.next();
          all.push(...page.cards);
        }
        const ids = await ubIds;
        if (!cancelled) {
          setUniversesBeyond(ids);
          setPrintings(all);
        }
      } catch (reason) {
        if (!cancelled) setError(describeError(reason));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [card.oracleId]);

  const { setHovered, preview } = useCardPreview();
  // The printing in use stays in the list, even when it is Universes Beyond.
  const shown = hideUniversesBeyond
    ? printings?.filter((printing) => printing.id === card.id || !universesBeyond.has(printing.id))
    : printings;

  return (
    <Dialog title={`Printings of ${card.name}`} onClose={onClose} maxWidth={760}>
      {error && <DialogText muted>{error}</DialogText>}
      {!printings && !error && <ActivityIndicator />}
      <UniversesBeyondToggle value={hideUniversesBeyond} onChange={setHideUniversesBeyond} />
      {printings && shown?.length === 0 && <DialogText muted>Every printing of this card is Universes Beyond.</DialogText>}
      <View style={styles.grid}>
        {shown?.map((printing) => {
          const selected = printing.id === card.id;
          const ub = universesBeyond.has(printing.id);
          return (
            <Pressable
              key={printing.id}
              accessibilityRole="button"
              accessibilityLabel={`${printing.setName} ${printing.collectorNumber}${ub ? ', Universes Beyond' : ''}`}
              accessibilityState={{ selected }}
              onPress={() => onChoose(printing)}
              // Hold Option or Alt over a printing to see it larger (web).
              onHoverIn={(event) => {
                const rect = hoveredRect(event);
                if (rect) setHovered({ image: printing.images[0]?.normal, rect, kind: 'image' });
              }}
              onHoverOut={() => setHovered(undefined)}
              style={[styles.printing, { borderColor: selected ? colors.tint : 'transparent' }]}>
              {printing.images[0]?.normal ? (
                <Image source={{ uri: printing.images[0].normal }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <View style={[styles.thumb, { backgroundColor: colors.surfaceRaised }]} />
              )}
              {ub && (
                <View style={styles.ubMark}>
                  <UniversesBeyondMark size={16} />
                </View>
              )}
              <Text numberOfLines={1} style={[styles.printingLabel, { color: colors.text }]}>
                {printingCode(printing)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <DialogActions>
        <DialogButton label="Back" onPress={onClose} />
      </DialogActions>
      {preview}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  layout: { gap: spacing.lg },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  // Close under the card, so the name and printing line below still fit on an iPhone Duo.
  imageColumn: { gap: spacing.sm, alignItems: 'center' },
  stepRow: { flexDirection: 'row', gap: spacing.md, justifyContent: 'center' },
  // On the web the card stays in view while the details scroll past it.
  imageColumnWide: { width: '40%', ...(Platform.OS === 'web' ? { position: 'sticky' as 'relative', top: 0 } : {}) },
  // Rounded to the card's own corners, so the white corners of the photo are clipped.
  cardFrame: { width: '100%' },
  card: { width: '100%', aspectRatio: 488 / 680, borderRadius: 22, overflow: 'hidden' },
  imageFallback: { alignItems: 'center', justifyContent: 'center', padding: 16, borderWidth: StyleSheet.hairlineWidth },
  fallbackName: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  noSelect: { userSelect: 'none', pointerEvents: 'none' },
  details: { flex: 1, gap: spacing.md, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  name: { flex: 1, fontSize: 26, fontWeight: '700' },
  badge: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 999, paddingVertical: 2, paddingHorizontal: 10 },
  badgeText: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 16, marginTop: -8 },
  gameChanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    padding: 4,
    paddingRight: 12,
    borderRadius: radius.sm,
  },
  gameChangerIcon: {
    width: 24,
    height: 24,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gameChangerText: { fontSize: 15, fontWeight: '600' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hint: { fontSize: 15, marginLeft: 4 },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  quantity: {
    fontSize: 26,
    fontWeight: '700',
    minWidth: 40,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  finishes: { flexDirection: 'row', gap: spacing.sm, flexGrow: 1 },
  section: { gap: spacing.sm, marginTop: spacing.sm },
  editImage: { width: '42%' },
  editName: { fontSize: 26, fontWeight: '700' },
  editSet: { fontSize: 18, marginTop: -8 },
  field: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  fieldLabel: { width: 160, fontSize: 18 },
  fieldValue: { flexGrow: 1, flexShrink: 1, flexDirection: 'row' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999 },
  pillText: { fontSize: 17 },
  sectionTitle: { fontSize: 22, fontWeight: '700' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'center',
  },
  printing: {
    // Big enough to judge the art, two across on a phone.
    width: 144,
    padding: 3,
    borderWidth: 2,
    borderRadius: radius.sm,
    gap: 2,
  },
  thumb: { width: '100%', aspectRatio: 488 / 680, borderRadius: 8, overflow: 'hidden' },
  printingLabel: { fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 2 },
  // Over the card's bottom corner, where it hides only the collector line.
  ubMark: { position: 'absolute', right: 8, bottom: 28 },
});

/**
 * iPhone Duo: the card fills the page, inside the safe area, instead of floating in a dialog, so the
 * side bar's buttons (Close, Edit, Move, Remove) stay reachable.
 */
function DuoCardPage({ children }: { children: ReactNode }) {
  const colors = usePalette();
  const inset = useToolbarInset();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      {/* Keeps the content clear of the side bar, as the other pages do. */}
      <PageSafeArea edges={pageEdges()} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: spacing.md, paddingTop: inset + spacing.md }} {...keyboardScroll}>
          {children}
          <BottomInset />
        </ScrollView>
      </PageSafeArea>
    </View>
  );
}
