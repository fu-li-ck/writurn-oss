export const CATALOG_FACTS = Object.freeze({ creator: 'text', edition: 'text', isbn: 'text', year: 'number' });
export const CATALOG_KINDS = ['book', 'film', 'music'];
export const CATALOG_SOURCES = Object.freeze({
  book: [['douban', '豆瓣读书']],
  film: [['douban', '豆瓣电影']],
  music: [['musicbrainz', 'MusicBrainz'], ['applemusic', 'Apple 音乐目录'], ['congress', '美国国会图书馆']],
});
export const CATALOG_REGIONS = Object.freeze({ US: '美国', CN: '中国大陆', HK: '中国香港', JP: '日本', GB: '英国' });

const officialMappings = new Map([
  ['liucang-books/book', { kind: 'book', fields: { creator: 'author', edition: 'edition', isbn: 'isbn' } }],
  ['liucang-films/film', { kind: 'film', fields: { creator: 'director', year: 'release-year', edition: 'cut' } }],
  ['liucang-music/music', { kind: 'music', fields: { creator: 'artist', edition: 'release', year: 'release-year' } }],
]);

export function catalogForType(type) {
  if (!type) return null;
  if (type.catalog) return type.catalog;
  const mapping = officialMappings.get(type.key);
  if (!mapping) return null;
  const fields = Object.fromEntries(Object.entries(mapping.fields).filter(([fact, id]) =>
    type.fields.some(field => field.id === id && field.kind === CATALOG_FACTS[fact])));
  return { kind: mapping.kind, fields };
}

export function normalizeIsbn(query) {
  const input = query.trim();
  const prefixed = /^isbn(?:[-\s](?:10|13)(?=\s|[:：]|$))?\s*[:：]?\s*/i.exec(input);
  const groups = (prefixed ? input.slice(prefixed[0].length) : input).replace(/[\s\-‐‑–]/g, '').toUpperCase();
  if (!prefixed && !/^[\dX]{10,13}$/.test(groups)) return null;
  const ten = /^\d{9}[\dX]$/.test(groups) && Array.from(groups).reduce((sum, digit, index) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - index), 0) % 11 === 0;
  const thirteen = /^97[89]\d{10}$/.test(groups) && Array.from(groups).reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10 === 0;
  return ten || thirteen ? groups : '';
}

export function isbn13(isbn) {
  if (isbn.length !== 10) return isbn;
  const prefix = `978${isbn.slice(0, 9)}`;
  const sum = [...prefix].reduce((value, digit, index) => value + Number(digit) * (index % 2 ? 3 : 1), 0);
  return `${prefix}${(10 - sum % 10) % 10}`;
}

const identityText = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '');

export function bookWorkKey({ title, creator }) {
  const work = identityText(title);
  const authors = identityText(String(creator ?? '').replace(/(?:\[.{1,6}?\]|【.{1,6}?】|\(.{1,6}?\)|（.{1,6}?）)/g, ''));
  return work && authors ? `${work}:${authors}` : '';
}

export function bookEditionDifference(left, right) {
  const a = isbn13(normalizeIsbn(String(left.isbn || '')) || '');
  const b = isbn13(normalizeIsbn(String(right.isbn || '')) || '');
  if (a && b) return a === b ? 'ISBN 相同' : 'ISBN 不同';
  const edition = identityText(left.edition);
  const compare = identityText(right.edition);
  return edition && compare && edition !== compare ? '出版资料不同' : '版本信息待核对';
}

export function catalogFill(type, entry, read) {
  const binding = catalogForType(type);
  if (!binding || binding.kind !== entry.kind) return [];
  const suggestions = [
    { name: 'title', label: '标题', value: entry.title },
    { name: 'source', label: '来源链接', value: entry.url },
    ...Object.entries(binding.fields).map(([fact, id]) => ({ name: `ext-${id}`, label: type.fields.find(field => field.id === id)?.name, value: entry.facts[fact] })),
  ];
  return suggestions.filter(field => field.label && (typeof field.value === 'number' || typeof field.value === 'string' && field.value.trim()))
    .map(field => ({ ...field, keep: String(read(field.name) ?? '').trim() !== '' }));
}

export function conciseBookTitle(value) {
  let title = typeof value === 'string' ? value.trim() : '';
  const notes = [];
  while (/[）)]$/.test(title)) {
    let depth = 0;
    let start = title.length - 1;
    for (; start >= 0; start--) {
      if (/[）)]/.test(title[start])) depth++;
      if (/[（(]/.test(title[start]) && --depth === 0) break;
    }
    if (start <= 0) break;
    const note = title.slice(start + 1, -1).trim();
    if (!note || /^(?:[上中下全]|[一二三四五六七八九十百\d]+)(?:册|卷|部|篇)?$/.test(note) ||
      /^(?:第[一二三四五六七八九十百\d]+[册卷部篇]|卷[一二三四五六七八九十百\d]+)$/.test(note)) break;
    notes.unshift(note);
    title = title.slice(0, start).trimEnd();
  }
  return { title: title, notes };
}

