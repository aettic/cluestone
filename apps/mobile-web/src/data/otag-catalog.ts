import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** One Scryfall oracle tag (a card's function, such as ramp or sweeper), from Scryfall's Oracle Tags bulk file. */
export interface OracleTag {
  id: string;
  slug: string;
  label: string;
  description: string | null;
  /** How many cards have it. */
  count: number;
}

/**
 * The list is made when the web app is built (scripts/build-otag-catalog.mjs) and served with it, since
 * Scryfall's bulk files can't be read from a browser page. Apps on a phone read the same file from the site.
 */
const url = Platform.OS === 'web' ? '/otags.json' : 'https://cluestoneapp.com/otags.json';

let loaded: Promise<OracleTag[]> | undefined;

export function loadOracleTags(): Promise<OracleTag[]> {
  loaded ??= fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error('No tag list.');
      return response.json() as Promise<unknown>;
    })
    .then((data) => {
      if (!Array.isArray(data) || data.length === 0 || typeof data[0]?.slug !== 'string') throw new Error('No tag list.');
      return data as OracleTag[];
    })
    .catch((reason) => {
      loaded = undefined;
      throw reason;
    });
  return loaded;
}

/** The tag list, `undefined` while loading, `null` when it can't be had. */
export function useOracleTags(): OracleTag[] | null | undefined {
  const [tags, setTags] = useState<OracleTag[] | null>();
  useEffect(() => {
    let active = true;
    loadOracleTags().then(
      (list) => active && setTags(list),
      () => active && setTags(null),
    );
    return () => {
      active = false;
    };
  }, []);
  return tags;
}
