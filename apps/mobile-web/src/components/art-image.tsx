import { Image, type ImageProps } from "expo-image";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { usePalette } from "@/theme/use-palette";

const retryDelays = [8000, 16000, 32000];

/**
 * An expo-image that, if the picture won't load (Scryfall's image server can be down), shows a plain
 * colored block of the same size in its place and asks again after a pause, instead of leaving a gap.
 */
export function ArtImage(props: ImageProps) {
  const colors = usePalette();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!failed || attempt >= retryDelays.length) return;
    const timer = setTimeout(() => {
      setAttempt((count) => count + 1);
      setFailed(false);
    }, retryDelays[attempt]);
    return () => clearTimeout(timer);
  }, [failed, attempt]);
  if (failed)
    return (
      <View style={[props.style, { backgroundColor: colors.surfaceRaised }]} />
    );
  return (
    <Image
      key={attempt}
      {...props}
      onError={(event) => {
        props.onError?.(event);
        setFailed(true);
      }}
    />
  );
}
