// Writes apps/mobile-web/public/otags.json: Scryfall's oracle tags (id, slug, label, description, card count),
// from their Oracle Tags bulk file, so the app can offer them as card roles. Best effort: when Scryfall can't be
// reached, an existing file is kept and the build goes on (the app then just can't list tags).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../apps/mobile-web/public/otags.json');
const minimumCards = 10;
const headers = { 'User-Agent': 'Cluestone-build/1.0', Accept: 'application/json;q=0.9,*/*;q=0.8' };

try {
  const list = await (await fetch('https://api.scryfall.com/bulk-data', { headers })).json();
  const entry = list.data?.find((item) => item.type === 'oracle_tags');
  if (!entry) throw new Error('Scryfall lists no oracle_tags file.');
  const response = await fetch(entry.jsonl_download_uri, { headers });
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);
  const text = gunzipSync(Buffer.from(await response.arrayBuffer())).toString('utf8');
  const tags = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const tag = JSON.parse(line);
    const count = Array.isArray(tag.taggings) ? tag.taggings.length : 0;
    if (tag.type !== 'oracle' || count < minimumCards) continue;
    tags.push({ id: tag.id, slug: tag.slug, label: tag.label, description: tag.description ?? null, count });
  }
  if (tags.length === 0) throw new Error('No oracle tags found.');
  tags.sort((a, b) => b.count - a.count);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(tags));
  console.log(`Wrote ${tags.length} oracle tags.`);
} catch (reason) {
  const kept = await readFile(out).then(() => true, () => false);
  console.warn(`Could not update the oracle tag list (${reason instanceof Error ? reason.message : reason}); ${kept ? 'keeping the old one' : 'the app will offer typing a tag name instead'}.`);
}
