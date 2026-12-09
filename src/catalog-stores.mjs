import { CATALOG_REGIONS } from '../public/catalog-contract.js';
import { catalogUrl, readCatalog } from './catalog-http.mjs';
import { check } from './manifest.mjs';

const appleRoot = 'https://itunes.apple.com';
const tmdbRoot = 'https://api.themoviedb.org/3';
export const tmdbToken = process.env.LIUCANG_TMDB_READ_TOKEN?.trim() || '';
export const tmdbId = /^\d{1,10}$/;
export const appleBookId = /^(US|CN|HK|JP|GB):\d{1,14}$/;
export const appleMusicId = /^(US|CN|HK|JP|GB):\d{1,14}(?::\d{1,14})?$/;
const numericId = value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : '';
const yearOf = value => typeof value === 'string' && /^\d{4}-/.test(value) ? Number(value.slice(0, 4)) : undefined;
const join = (...parts) => parts.filter(Boolean).join(' · ');

export function appleLink(id, kind, reported) {
  const [region, collection, track] = id.split(':');
  const country = region.toLowerCase();
  if (typeof reported === 'string' && reported.length <= 2048) {
    try {
      const url = new URL(reported);
      const target = kind === 'book' ? 'book' : 'album';
      const host = kind === 'book' ? 'books.apple.com' : 'music.apple.com';
      const path = new RegExp(`^/${country}/${target}/(?:[^/]+/)?${kind === 'book' ? 'id' : ''}${collection}/?$`);
      if (url.origin === `https://${host}` && !url.username && !url.password && path.test(url.pathname)) {
        return `${url.origin}${url.pathname}${track ? `?i=${track}` : ''}`;
      }
    } catch { /* Use the stable ID link when the storefront URL is absent. */ }
  }
  if (kind === 'book') return `https://books.apple.com/${country}/book/id${collection}`;
  return `https://music.apple.com/${country}/album/${collection}${track ? `?i=${track}` : ''}`;
}

function appleMusicRecord(row, mode, region) {
  const track = mode === 'recording';
  const collection = numericId(row.collectionId);
  const trackId = track && numericId(row.trackId);
  const title = track ? row.trackName : row.collectionName;
  const accepted = track ? row.kind === 'song' && trackId : row.wrapperType === 'collection';
  if (!collection || !accepted || typeof title !== 'string') return [];
  const date = typeof row.releaseDate === 'string' ? row.releaseDate.slice(0, 10) : '';
  const edition = join(track ? row.collectionName : '', date, CATALOG_REGIONS[region], '数字发行');
  return [{ id: `${region}:${collection}${track ? `:${trackId}` : ''}`, title, url: track ? row.trackViewUrl : row.collectionViewUrl, coverUrl: row.artworkUrl100, subtitle: join(row.artistName, edition),
    facts: { creator: row.artistName, edition, year: yearOf(date) } }];
}

export async function appleMusicRecords(query, { region = 'US', creator = '', mode = 'release' } = {}, read = readCatalog) {
  const address = catalogUrl(`${appleRoot}/search`, { term: [query, creator].filter(Boolean).join(' '), country: region, limit: 20,
    media: 'music', entity: mode === 'recording' ? 'song' : 'album' });
  const data = await read(address, { interval: 3100 });
  check(Array.isArray(data?.results), 'Apple 目录返回了无法识别的结果', 502);
  return data.results.flatMap(row => appleMusicRecord(row, mode, region));
}

function movieRecord(row, detail = false) {
  const id = numericId(row?.id);
  if (!id || typeof row.title !== 'string') return null;
  const directors = detail && Array.isArray(row.credits?.crew) ? [...new Set(row.credits.crew.filter(member => member.job === 'Director').map(member => member.name))].join('、') : '';
  const year = yearOf(row.release_date);
  const original = row.original_title && row.original_title !== row.title ? row.original_title : '';
  return { id, title: row.title, subtitle: join(original, year, directors), facts: { creator: directors, year }, ...(detail ? {} : { detail: true }) };
}

export async function tmdbMovies(query, read = readCatalog, token = tmdbToken) {
  check(token, '此实例还未配置 TMDB', 503);
  const data = await read(catalogUrl(`${tmdbRoot}/search/movie`, { query, language: 'zh-CN', page: 1 }), { authorization: `Bearer ${token}` });
  check(Array.isArray(data?.results), 'TMDB 返回了无法识别的影片', 502);
  return data.results.slice(0, 18).map(row => movieRecord(row)).filter(Boolean);
}

export async function tmdbDetails(id, read = readCatalog, token = tmdbToken) {
  check(token && tmdbId.test(id), '请选择有效的 TMDB 影片');
  const data = await read(catalogUrl(`${tmdbRoot}/movie/${id}`, { language: 'zh-CN', append_to_response: 'credits' }), { authorization: `Bearer ${token}` });
  return movieRecord(data, true);
}
