import { describe, expect, it } from 'vitest';

import { buildPrintPdf, isBasicLand, jpegInfo, printImages, printSlots } from '../src/deck-print';

// A minimal 1x1 baseline JPEG header: SOI, SOF0 (8-bit, 1x1, 3 components), EOI.
const tinyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 1, 0, 1, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9]);

describe('deck print', () => {
  it('skips basic lands and repeats copies', () => {
    const cards = [
      { name: 'Forest', typeLine: 'Basic Land — Forest', quantity: 10, images: ['f'] },
      { name: 'Sol Ring', typeLine: 'Artifact', quantity: 2, images: ['s', 's-back'] },
    ];
    expect(printImages(cards, { excludeBasicLands: true })).toEqual(['s', 's-back', 's', 's-back']);
    expect(printImages(cards, { excludeBasicLands: false })).toHaveLength(14);
    expect(isBasicLand({ name: 'Snow-Covered Island' })).toBe(true);
  });

  it('fills the grid left to right, then top down', () => {
    const slots = printSlots('letter');
    expect(slots[1]!.x).toBeGreaterThan(slots[0]!.x);
    expect(slots[1]!.y).toBe(slots[0]!.y);
    expect(slots[4]!.x).toBe(slots[0]!.x);
    expect(slots[4]!.y).toBeLessThan(slots[0]!.y);
  });

  it('reads JPEG sizes and writes a PDF with black corner masks over the cards', () => {
    expect(jpegInfo(tinyJpeg)).toEqual({ width: 1, height: 1, components: 3 });
    const pdf = Array.from(buildPrintPdf([tinyJpeg, tinyJpeg, tinyJpeg], 'a4'), (byte) => String.fromCharCode(byte)).join('');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('/Count 1');
    expect(pdf).toContain('0 0 0 rg');
    expect(pdf.match(/ f\*/g)).toHaveLength(3);
    expect(Array.from(buildPrintPdf([tinyJpeg], 'a4', { blackCorners: false }), (byte) => String.fromCharCode(byte)).join('')).not.toContain('f*');
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(1);
  });
});
