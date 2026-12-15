import { describe, expect, it } from 'vitest';

import { findCardMentions } from '../src/card-mentions';

const cards = [
  { key: 'sol', name: 'Sol Ring' },
  { key: 'ring', name: 'Ring' },
  { key: 'journal', name: "Tarrian's Journal // The Tomb of Aclazotz" },
  { key: 'seer', name: 'Viscera Seer' },
  { key: 'ox', name: 'Ox' },
];

describe('findCardMentions', () => {
  it('links names in any case, as whole words', () => {
    expect(findCardMentions('Cut viscera seer for Sol Ring.', cards)).toEqual([
      { text: 'Cut ' },
      { text: 'viscera seer', key: 'seer' },
      { text: ' for ' },
      { text: 'Sol Ring', key: 'sol' },
      { text: '.' },
    ]);
  });

  it('prefers the longest name and skips names inside words', () => {
    expect(findCardMentions('Sol Rings and Ringleader', cards)).toEqual([{ text: 'Sol Rings and Ringleader' }]);
    expect(findCardMentions("Sol Ring's ramp", cards)).toEqual([{ text: 'Sol Ring', key: 'sol' }, { text: "'s ramp" }]);
  });

  it('links either face of a double-faced card', () => {
    expect(findCardMentions("Flip Tarrian's Journal early", cards).filter((part) => part.key)).toEqual([
      { text: "Tarrian's Journal", key: 'journal' },
    ]);
    expect(findCardMentions('the tomb of aclazotz', cards)).toEqual([{ text: 'the tomb of aclazotz', key: 'journal' }]);
  });

  it('ignores very short names and empty notes', () => {
    expect(findCardMentions('an ox', cards)).toEqual([{ text: 'an ox' }]);
    expect(findCardMentions('', cards)).toEqual([]);
  });
});
