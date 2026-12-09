import { check } from './manifest.mjs';
import { catalogUrl, readCatalog } from './catalog-http.mjs';

export const openEditionId = /^OL\d{1,18}M$/;
export const congressId = /^\d{8,10}$/;
const congress = 'https://lx2.loc.gov/sru/lcdb';
const resourceTypes = { film: 'moving image', music: 'sound recording-musical' };

function xmlText(raw = '') {
  return raw.replace(/<[^<>]+>/g, '').replace(/&(amp|lt|gt|quot|apos|#x[a-f\d]+|#\d+);/gi, (full, key) => {
    if (key[0] !== '#') return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[key] ?? full;
    const number = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : full;
  }).trim();
}

const modsElements = (body, name) => [...body.matchAll(new RegExp(`<(?:(?:mods):)?${name}(?=[ >])([^>]*)>([\\s\\S]*?)<\\/(?:(?:mods):)?${name}>`, 'g'))];
const modsText = (body, name) => modsElements(body, name).map(entry => xmlText(entry[2])).filter(Boolean);

export function congressRecords(xml, kind) {
  check(/<(?:(?:zs|srw):)?searchRetrieveResponse\b/.test(xml || ''), '无法识别美国国会图书馆的目录结果', 502);
  check(!/<(?:\w+:)?diagnostic\b/.test(xml), '美国国会图书馆暂时无法处理此检索', 502);
  return modsElements(xml, 'mods').flatMap(record => {
    const row = record[2];
    const identifiers = modsElements(row, 'identifier');
    const id = identifiers.find(entry => /\btype="lccn"/.test(entry[1]))?.[2]?.replace(/\s/g, '') || '';
    if (!congressId.test(id)) return [];
    const genres = modsText(row, 'typeOfResource');
    if (!genres.includes(resourceTypes[kind])) return [];
    const names = modsElements(row, 'name').filter(entry => /\btype="personal"/.test(entry[1]));
    const roles = { film: /^(drt|director|film director)$/i, music: /^(prf|performer|cmp|composer|instrumentalist|singer)$/i };
    const marked = names.filter(entry => modsText(entry[2], 'roleTerm').some(value => roles[kind].test(value)) ||
      (kind !== 'film' && /\busage="primary"/.test(entry[1])));
    const credited = (marked.length || kind === 'film' ? marked : names.slice(0, 1)).map(entry => modsText(entry[2], 'namePart')[0]?.replace(/,+$/, '')).filter(Boolean);
    const creator = (credited.some(name => /\p{Script=Han}/u.test(name)) ? credited.filter(name => /\p{Script=Han}/u.test(name)) : credited).slice(0, 3).join('、');
    const titles = modsElements(row, 'titleInfo').filter(entry => !/\btype="/.test(entry[1]));
    const info = (titles.find(entry => /\p{Script=Han}/u.test(modsText(entry[2], 'title')[0] || '')) || titles[0])?.[2] || '';
    const primary = modsText(info, 'title')[0]?.replace(/\s*[:/]\s*$/, '');
    if (!primary) return [];
    const prefix = modsText(info, 'nonSort')[0];
    const title = prefix ? `${prefix} ${primary}` : primary;
    const secondary = modsText(info, 'subTitle')[0]?.replace(/\s*[/]\s*$/, '');
    const place = modsElements(row, 'originInfo').find(entry => modsText(entry[2], 'publisher').length)?.[2] || row;
    const edition = [...new Set(['publisher', 'edition', 'dateIssued'].map(key => modsText(place, key)[0] || modsText(row, key)[0]).concat(modsText(row, 'form')[0]).filter(Boolean))].join(' · ');
    return [{ id, title: secondary ? `${title}：${secondary}` : title,
      subtitle: [creator, edition].filter(Boolean).join(' · '), facts: { creator, edition } }];
  });
}

export async function congressLookup(query, kind, read = readCatalog) {
  const literal = query.replace(/["\\]/g, ' ').trim();
  const url = catalogUrl(congress, { version: '1.1', operation: 'searchRetrieve', recordSchema: 'mods', maximumRecords: 20,
    query: `dc.title = "${literal}"` });
  const entries = congressRecords(await read(url, { encoding: 'text' }), kind);
  const hanQuery = literal.match(/\p{Script=Han}+/gu) || [];
  // Some SRU indexes ignore non-Latin terms. Avoid presenting those unrelated records as matches.
  return !hanQuery.length ? entries : entries.filter(entry => hanQuery.every(word => entry.title.includes(word)));
}
