import { type ReactNode } from 'react';
import { Platform, type StyleProp, View, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition, useAnimatedStyle, withTiming } from 'react-native-reanimated';

/**
 * Whether a change of size is animated. In a browser the window is dragged to size, and the page
 * follows it step by step already.
 */
const smooth = Platform.OS !== 'web';

/** About as long as the iPad's sidebar takes to slide in or out. */
const timing = { duration: 350, easing: Easing.out(Easing.cubic) };
const move = LinearTransition.duration(timing.duration).easing(timing.easing);
const appear = FadeIn.duration(250);
const disappear = FadeOut.duration(150);

type Sizes = Partial<Record<'width' | 'height' | 'gap' | 'paddingLeft' | 'paddingRight', number>>;

/** A view whose `sizes` glide to their new values when they change, taking the layout around it along. `instant` skips that. */
export function SmoothSize({ sizes, instant, style, children }: { sizes: Sizes; instant?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const jump = instant || !smooth;
  const animated = useAnimatedStyle(() => {
    const shown: Sizes = {};
    for (const key of Object.keys(sizes) as (keyof Sizes)[]) shown[key] = jump ? sizes[key] : withTiming(sizes[key]!, timing);
    return shown;
  });
  return smooth ? <Animated.View style={[style, animated]}>{children}</Animated.View> : <View style={[style, sizes]}>{children}</View>;
}

/** An item in a list that glides to its new place, and fades in and out as it joins and leaves the list. */
export function SmoothItem({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  if (!smooth) return <View style={style}>{children}</View>;
  return (
    <Animated.View layout={move} entering={appear} exiting={disappear} style={style}>
      {children}
    </Animated.View>
  );
}

/** Holds SmoothItems, so that they don't all fade in when the page first shows. */
export function SmoothItems({ children }: { children: ReactNode }) {
  return smooth ? <LayoutAnimationConfig skipEntering>{children}</LayoutAnimationConfig> : children;
}

/**
 * A square drawing shown at `size`. It is always drawn `drawnSize` wide and scaled, so it can grow
 * and shrink smoothly without being drawn again.
 */
export function SmoothScale({ size, drawnSize, instant, children }: { size: number; drawnSize: number; instant?: boolean; children: ReactNode }) {
  const jump = instant || !smooth;
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: jump ? size / drawnSize : withTiming(size / drawnSize, timing) }] }));
  return (
    <SmoothSize sizes={{ width: size, height: size }} instant={instant}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: drawnSize, height: drawnSize, transformOrigin: 'top left' }, animated]}>{children}</Animated.View>
    </SmoothSize>
  );
}
