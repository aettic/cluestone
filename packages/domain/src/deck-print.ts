/**
 * Printing a deck as a PDF of proxy sheets: the cards at their real size (63 x 88 mm) in a grid
 * that fills left to right, then top to bottom, on landscape pages. A black rectangle sits behind
 * each card so the rounded corners cut out dark, not white. Many card images have white corners of
 * their own, so the black is laid over the card, outside its rounded outline.
 */

export const printPaperSizes = [
  { key: 'letter', label: 'US Letter', width: 792, height: 612 },
  { key: 'a4', label: 'A4', width: 841.89, height: 595.28 },
] as const;
export type PrintPaperSize = (typeof printPaperSizes)[number]['key'];

/** Card size in points (72 per inch): 63 x 88 mm, a real Magic card (slightly smaller than 2.5 x 3.5 in). */
export const printCardWidth = 178.58;
export const printCardHeight = 249.45;
/** The card's corner radius in points (about 3.5 mm). */
export const printCornerRadius = 9;
export const printColumns = 4;
export const printRows = 2;
export const printCardsPerPage = printColumns * printRows;

export interface PrintCardRef {
  name: string;
  typeLine?: string;
  quantity: number;
  /** Addresses of the card's face images, front first. A double-faced card has one per face. */
  images?: readonly string[];
}

export function isBasicLand(card: { name: string; typeLine?: string }): boolean {
  if (/\bBasic\b.*\bLand\b/.test(card.typeLine ?? '')) return true;
  return /^(?:snow-covered )?(?:plains|island|swamp|mountain|forest)$|^wastes$/i.test(card.name);
}

/** The images to print, one per copy: a card with quantity 3 prints three times. Each copy's back face follows its front. */
export function printImages(cards: readonly PrintCardRef[], options: { excludeBasicLands: boolean }): string[] {
  const images: string[] = [];
  for (const card of cards) {
    if (!card.images?.length || (options.excludeBasicLands && isBasicLand(card))) continue;
    for (let copy = 0; copy < card.quantity; copy++) images.push(...card.images);
  }
  return images;
}

/** Where each card on a page goes, in points from the page's bottom left (PDF's origin). */
export function printSlots(paper: PrintPaperSize): { x: number; y: number }[] {
  const size = printPaperSizes.find((option) => option.key === paper) ?? printPaperSizes[0];
  const left = (size.width - printColumns * printCardWidth) / 2;
  const top = (size.height - printRows * printCardHeight) / 2;
  const slots: { x: number; y: number }[] = [];
  for (let index = 0; index < printCardsPerPage; index++) {
    const row = Math.floor(index / printColumns);
    const column = index % printColumns;
    slots.push({ x: left + column * printCardWidth, y: size.height - top - (row + 1) * printCardHeight });
  }
  return slots;
}

/** Width and height of a baseline or progressive JPEG and its color components, read from its header. */
export function jpegInfo(bytes: Uint8Array): { width: number; height: number; components: number } {
  const at = (index: number) => bytes[index] ?? 0;
  if (at(0) !== 0xff || at(1) !== 0xd8) throw new Error('Not a JPEG image.');
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (at(offset) !== 0xff) {
      offset++;
      continue;
    }
    const marker = at(offset + 1);
    if (marker === 0xff) {
      offset++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = (at(offset + 2) << 8) | at(offset + 3);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (at(offset + 5) << 8) | at(offset + 6), width: (at(offset + 7) << 8) | at(offset + 8), components: at(offset + 9) };
    }
    offset += 2 + length;
  }
  throw new Error('Could not read the JPEG size.');
}

/** The PDF's own text is Latin-1, so one byte per character. */
function latin1(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index) & 0xff;
  return bytes;
}
/** Fills the card's rectangle except its rounded outline (even-odd), leaving black only in the four corners. */
function cornerMask(x: number, y: number): string {
  const r = printCornerRadius;
  const k = r * 0.5523;
  const [w, h] = [printCardWidth, printCardHeight];
  const n = number;
  return (
    `${n(x)} ${n(y)} ${w} ${h} re\n` +
    `${n(x + r)} ${n(y)} m ${n(x + w - r)} ${n(y)} l ${n(x + w - r + k)} ${n(y)} ${n(x + w)} ${n(y + r - k)} ${n(x + w)} ${n(y + r)} c\n` +
    `${n(x + w)} ${n(y + h - r)} l ${n(x + w)} ${n(y + h - r + k)} ${n(x + w - r + k)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)} c\n` +
    `${n(x + r)} ${n(y + h)} l ${n(x + r - k)} ${n(y + h)} ${n(x)} ${n(y + h - r + k)} ${n(x)} ${n(y + h - r)} c\n` +
    `${n(x)} ${n(y + r)} l ${n(x)} ${n(y + r - k)} ${n(x + r - k)} ${n(y)} ${n(x + r)} ${n(y)} c h f*\n`
  );
}
const number = (value: number) => (Math.round(value * 100) / 100).toString();

/**
 * Builds the PDF. `images` has one JPEG per card to print, in order; the same bytes may appear
 * more than once (copies) and are stored once. Pages are landscape, 4 x 2 cards.
 */
export function buildPrintPdf(images: readonly Uint8Array[], paper: PrintPaperSize, options: { blackCorners?: boolean } = {}): Uint8Array {
  const blackCorners = options.blackCorners ?? true;
  const size = printPaperSizes.find((option) => option.key === paper) ?? printPaperSizes[0];
  const slots = printSlots(paper);
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const write = (data: Uint8Array | string) => {
    const bytes = typeof data === 'string' ? latin1(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const startObject = (id: number) => {
    offsets[id] = length;
    write(`${id} 0 obj\n`);
  };

  // Unique images, by object identity first so copies share one stream.
  const unique: Uint8Array[] = [];
  const indexOf = new Map<Uint8Array, number>();
  for (const image of images) {
    if (!indexOf.has(image)) {
      indexOf.set(image, unique.length);
      unique.push(image);
    }
  }
  const pageCount = Math.max(1, Math.ceil(images.length / printCardsPerPage));
  // Object ids: 1 catalog, 2 pages, 3.. pages and contents, then images.
  const pageId = (page: number) => 3 + page * 2;
  const contentId = (page: number) => 4 + page * 2;
  const imageId = (index: number) => 3 + pageCount * 2 + index;
  const lastId = 2 + pageCount * 2 + unique.length;

  write('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  startObject(1);
  write('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  startObject(2);
  write(`<< /Type /Pages /Count ${pageCount} /Kids [${Array.from({ length: pageCount }, (_, page) => `${pageId(page)} 0 R`).join(' ')}] >>\nendobj\n`);

  for (let page = 0; page < pageCount; page++) {
    const pageImages = images.slice(page * printCardsPerPage, (page + 1) * printCardsPerPage);
    const used = [...new Set(pageImages.map((image) => indexOf.get(image) as number))];
    let content = '';
    pageImages.forEach((image, index) => {
      const slot = slots[index] ?? { x: 0, y: 0 };
      content += `q ${printCardWidth} 0 0 ${printCardHeight} ${number(slot.x)} ${number(slot.y)} cm /Im${indexOf.get(image)} Do Q\n`;
    });
    if (blackCorners) {
      content += '0 0 0 rg\n';
      pageImages.forEach((_, index) => {
        const slot = slots[index] ?? { x: 0, y: 0 };
        content += cornerMask(slot.x, slot.y);
      });
    }
    startObject(pageId(page));
    write(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(size.width)} ${number(size.height)}] /Contents ${contentId(page)} 0 R /Resources << /XObject << ${used.map((index) => `/Im${index} ${imageId(index)} 0 R`).join(' ')} >> >> >>\nendobj\n`,
    );
    startObject(contentId(page));
    write(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);
  }

  unique.forEach((image, index) => {
    const info = jpegInfo(image);
    const space = info.components === 1 ? '/DeviceGray' : info.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    startObject(imageId(index));
    write(`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${space} /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`);
    write(image);
    write('\nendstream\nendobj\n');
  });

  const xref = length;
  write(`xref\n0 ${lastId + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= lastId; id++) write(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  write(`trailer\n<< /Size ${lastId + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let position = 0;
  for (const chunk of chunks) {
    out.set(chunk, position);
    position += chunk.length;
  }
  return out;
}
