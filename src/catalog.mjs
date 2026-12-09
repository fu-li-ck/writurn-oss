import { CATALOG_REGIONS, CATALOG_SOURCES, normalizeIsbn } from '../public/catalog-contract.js';
import { congressId, congressLookup, openEditionId } from './catalog-books.mjs';
import { movieLensId, musicId, musicRecords } from './catalog-media.mjs';
import { check, string } from './manifest.mjs';
import { appleBookId, appleLink, appleMusicId, appleMusicRecords, tmdbId } from './catalog-stores.mjs';

const legacyBookNames = { openlibrary: 'Open Library', applebooks: 'Apple Books', congress: '美国国会图书馆' };
const legacyFilmNames = { tmdb: 'TMDB', movielens: 'MovieLens', congress: '美国国会图书馆' };

const sources = {
  douban: { id: /^\d{1,18}$/,
    detail: async (id, kind) => {
      const { doubanDetails, doubanFacts } = await import('./import-sources.mjs');
      const item = await doubanDetails(kind, id);
      return item && { ...item, subtitle: [item.creator, item.details].filter(Boolean).join(' · '), facts: doubanFacts(kind, item) };
    } },
  congress: { id: congressId, url: id => `https://lccn.loc.gov/${id}`, search: (query, kind) => congressLookup(query, kind) },
  openlibrary: { id: openEditionId, url: id => `https://openlibrary.org/books/${id}` },
  movielens: { id: movieLensId, url: id => `https://movielens.org/movies/${id}` },
  musicbrainz: { id: musicId, url: id => `https://musicbrainz.org/${id.replace(':', '/')}`, search: (query, kind, mode, creator) => musicRecords(query, mode, undefined, creator) },
  applebooks: { id: appleBookId, url: (id, reported) => appleLink(id, 'book', reported) },
  applemusic: { id: appleMusicId, url: (id, reported) => appleLink(id, 'music', reported), search: (query, kind, mode, creator, region) => appleMusicRecords(query, { mode, creator, region }) },
  tmdb: { id: tmdbId, url: id => `https://www.themoviedb.org/movie/${id}` },
};

export const availableCatalogSources = CATALOG_SOURCES;

function sourceName(kind, provider) {
  return CATALOG_SOURCES[kind]?.find(([key]) => key === provider)?.[1];
}

export function catalogReference(provider, id, title, kind, reportedUrl) {
  if (provider === 'douban' || provider === 'netease') {
    const host = { book: 'book.douban.com', film: 'movie.douban.com', music: 'music.douban.com' }[kind];
    check(typeof id === 'string' && /^\d{1,18}$/.test(id) && (provider === 'douban' ? host : kind === 'music'), '请从资料库选择有效的原站条目');
    return { provider, id, title: string(title, 150, '资料库标题', true), name: provider === 'douban' ? sourceName(kind, provider) || '豆瓣' : '网易云音乐',
      url: provider === 'douban' ? `https://${host}/subject/${id}/` : `https://music.163.com/album?id=${id}` };
  }
  check(typeof provider === 'string' && typeof id === 'string' && Object.hasOwn(sources, provider) && sources[provider].id.test(id), '请从资料库选择有效的作品版本');
  const name = kind ? sourceName(kind, provider) || (kind === 'book' ? legacyBookNames[provider] : kind === 'film' ? legacyFilmNames[provider] : '') :
    sourceName('book', provider) || sourceName('film', provider) || sourceName('music', provider) || legacyBookNames[provider] || legacyFilmNames[provider];
  check(name, '此资料库不支持该收藏类型');
  return { provider, id, title: string(title, 150, '资料库标题', true), name, url: sources[provider].url(id, reportedUrl) };
}

function asEntry(record, kind, provider) {
  const title = String(record.title).trim().slice(0, 150);
  const facts = Object.fromEntries(Object.entries(record.facts).flatMap(([key, value]) => {
    if (typeof value === 'number' && Number.isFinite(value)) return [[key, value]];
    if (typeof value === 'string' && value.trim()) return [[key, value.trim().slice(0, 2000)]];
    return [];
  }));
  return { provider, id: record.id, kind, title, stage: 'entry', facts, detail: record.detail === true, subtitle: String(record.subtitle || '').slice(0, 380),
    ...(record.coverUrl ? { coverUrl: record.coverUrl } : {}),
    url: catalogReference(provider, record.id, title, kind, record.url).url };
}

export async function catalogSearch(kind, body) {
  const provider = body.provider;
  const name = typeof provider === 'string' && sourceName(kind, provider);
  check(name && availableCatalogSources[kind].some(([id]) => id === provider), '请选择此收藏类型支持的资料库');
  if (body.detail !== undefined) {
    check(sources[provider].detail && typeof body.detail === 'string' && sources[provider].id.test(body.detail), '请选择可查询详情的作品');
    const result = await sources[provider].detail(body.detail, kind);
    return { provider, name, entries: result ? [asEntry(result, kind, provider)] : [], more: false };
  }
  const query = string(body.query, 130, '检索词', true);
  if (provider === 'douban') {
    const isbn = kind === 'book' ? normalizeIsbn(query) : null;
    check(isbn !== '', 'ISBN 校验失败，请核对 10 或 13 位号码');
    const page = body.page ?? 0;
    check(Number.isInteger(page) && page >= 0 && page <= 15, '无效的豆瓣搜索页码');
    const { doubanBookCandidates, doubanFilmCandidates } = await import('./import-sources.mjs');
    const { results, more, suggestionsOnly } = await (kind === 'book' ? doubanBookCandidates(query, isbn, page) : doubanFilmCandidates(query, page));
    return { provider, name, entries: results.map(row => asEntry(row, kind, provider)), more: more && page < 15, ...(suggestionsOnly ? { suggestionsOnly } : {}) };
  }
  const creator = ['musicbrainz', 'applemusic'].includes(provider) ? string(body.creator, 100, '艺人') : '';
  const region = body.region ?? 'US';
  check(typeof region === 'string' && Object.hasOwn(CATALOG_REGIONS, region), '请选择可用的目录地区');
  const results = await sources[provider].search(query, kind, body.mode === 'recording' ? 'recording' : 'release', creator, region);
  return { provider, name, entries: results.filter(row => String(row.title).trim()).map(row => asEntry(row, kind, provider)), more: false };
}
