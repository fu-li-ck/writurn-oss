import { inflateRawSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readDelimited } from '../public/import-files.js';
import { check } from './manifest.mjs';
import { catalogUrl, readCatalog } from './catalog-http.mjs';

export const musicId = /^(release|recording):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const movieLensId = /^\d{1,8}$/;
const searchText = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export async function musicRecords(query, mode, read = readCatalog, creator = '') {
  const target = mode === 'recording' ? 'recording' : 'release';
  const literal = query.replace(/["\\]/g, ' ').trim();
  const artist = creator.replace(/["\\]/g, ' ').trim();
  const address = catalogUrl(`https://musicbrainz.org/ws/2/${target}`, { query: `${target}:"${literal}"${artist ? ` AND artist:"${artist}"` : ''}`, fmt: 'json', limit: 20 });
  const response = await read(address, { interval: 1100 });
  const rows = response?.[`${target}s`];
  check(Array.isArray(rows), '无法识别 MusicBrainz 的搜索结果', 502);
  const exact = searchText(query);
  const matches = rows.flatMap(row => {
    const id = `${target}:${row?.id}`;
    if (!musicId.test(id) || typeof row.title !== 'string') return [];
    const creator = (Array.isArray(row['artist-credit']) ? row['artist-credit'] : []).map(credit => `${credit.name || credit.artist?.name || ''}${credit.joinphrase || ''}`).join('');
    const date = target === 'release' ? row.date : row['first-release-date'];
    const year = /^\d{4}(?:-|$)/.test(date || '') ? Number(String(date).slice(0, 4)) : undefined;
    const labels = (Array.isArray(row['label-info']) ? row['label-info'] : []).slice(0, 2)
      .map(label => [label.label?.name, label['catalog-number']].filter(Boolean).join(' '));
    const formats = (Array.isArray(row.media) ? row.media : []).map(media => media.format).filter(Boolean);
    const edition = target === 'release'
      ? [...new Set([date, row.country, row.disambiguation, ...formats, ...labels, row.barcode && `条码 ${row.barcode}`].filter(Boolean))].join(' · ')
      : [row.disambiguation, date && `最早发行 ${date}`].filter(Boolean).join(' · ');
    return [{ id, title: row.title, subtitle: [creator, edition, target === 'recording' ? '单曲录音' : '发行版'].filter(Boolean).join(' · '),
      facts: { creator, edition, year }, exact: searchText(row.title) === exact }];
  });
  return matches.sort((a, b) => Number(b.exact) - Number(a.exact)).map(({ exact, ...row }) => row);
}

function unpackMovies(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  check(end >= 0 && end + 22 <= zip.length, '无法读取 MovieLens 目录', 502);
  const entries = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  check(entries <= 30, '无法读取 MovieLens 目录', 502);
  for (let index = 0; index < entries; index++) {
    check(offset + 46 <= end && zip.readUInt32LE(offset) === 0x02014b50, '无法读取 MovieLens 目录', 502);
    const nameLength = zip.readUInt16LE(offset + 28);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (name === 'ml-latest-small/movies.csv') {
      const count = zip.readUInt32LE(offset + 20);
      const local = zip.readUInt32LE(offset + 42);
      const method = zip.readUInt16LE(offset + 10);
      check(local + 30 < offset && zip.readUInt32LE(local) === 0x04034b50, '无法读取 MovieLens 目录', 502);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      check(count <= 1_500_000 && start + count <= offset && (method === 0 || method === 8), '无法读取 MovieLens 目录', 502);
      try {
        const data = zip.subarray(start, start + count);
        return (method === 8 ? inflateRawSync(data, { maxOutputLength: 2_000_000 }) : data).toString('utf8');
      } catch { check(false, '无法解压 MovieLens 目录', 502); }
    }
    offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  check(false, 'MovieLens 目录缺少影片记录', 502);
}

let movieIndex;
const movieCache = new URL('../data/catalog-movielens-small.csv', import.meta.url);
const movieArchive = 'https://files.grouplens.org/datasets/movielens/ml-latest-small.zip';
async function loadMovies() {
  let csv;
  try {
    const saved = await readFile(movieCache, 'utf8');
    if (saved.length <= 2_000_000 && /^movieId,title,genres\r?\n/.test(saved)) csv = saved;
  } catch { /* A missing or damaged cache can be downloaded again. */ }
  if (!csv) {
    const data = await readCatalog(movieArchive, { encoding: 'bytes', limit: 1_500_000, timeout: 30_000 });
    check(Buffer.isBuffer(data), 'MovieLens 目录暂不可用', 502);
    csv = unpackMovies(data);
    try {
      await mkdir(new URL('.', movieCache), { recursive: true });
      await writeFile(movieCache, csv);
    } catch { /* Read-only installations can use the in-memory index. */ }
  }
  return readDelimited(csv).flatMap(row => {
    if (!movieLensId.test(row.movieId) || !row.title) return [];
    const display = row.title.replace(/\s+\(\d{4}\)$/, '').replace(/^(.*), (The|An|A)$/i, (_, title, article) => `${article} ${title}`) || row.title;
    const year = Number(/\((\d{4})\)$/.exec(row.title)?.[1]) || undefined;
    return [{ id: row.movieId, title: display, subtitle: [year, row.genres?.replaceAll('|', ' · ')].filter(Boolean).join(' · '),
      facts: { year }, normalized: searchText(`${display} ${year || ''}`), exact: searchText(display) }];
  });
}

export async function movieLensTitles(query) {
  const words = searchText(query);
  if (!words) return [];
  movieIndex ??= loadMovies().catch(error => { movieIndex = undefined; throw error; });
  const rows = await movieIndex;
  return rows.filter(row => words.split(' ').every(word => row.normalized.includes(word)))
    .sort((a, b) => Number(b.exact === words) - Number(a.exact === words) || Number(b.normalized.startsWith(words)) - Number(a.normalized.startsWith(words)) || a.title.length - b.title.length)
    .slice(0, 14).map(({ normalized, exact, ...entry }) => entry);
}
