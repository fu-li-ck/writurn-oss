import { makeDocumentLink } from './document-format.js';
import { IMPORT_TARGETS, doubanHtmlRecords, doubanRecords, doubanSubject, htmlField, savedPageAddress, stateOf } from '../extensions/douban-export/douban-lists.js';
export { DOUBAN_STATUS_LABELS, IMPORT_LIMIT, IMPORT_TARGETS, doubanBookPublication, doubanHtmlRecords, doubanListAddress, doubanListMetadata, doubanRecords, doubanSubject } from '../extensions/douban-export/douban-lists.js';

export const IMPORT_WRITING_BATCH = 4;
export const IMPORT_METADATA_BATCH = 8;
export const IMPORT_PROVIDERS = Object.freeze({ douban: '豆瓣', weread: '微信读书', netease: '网易云音乐' });
export const READING_WRITING_LABELS = Object.freeze({ underline: '划线', thought: '想法', annotation: '读书笔记', review: '书评' });
export function neteaseAlbum(value) {
  try {
    const url = new URL(value, 'https://music.163.com');
    const album = url.hash.startsWith('#/album?') ? new URL(url.hash.slice(1), url.origin) : url;
    const id = album.searchParams.get('id');
    if (['https:', 'http:'].includes(url.protocol) && !url.port && !url.username && !url.password &&
      ['music.163.com', 'y.music.163.com'].includes(url.hostname) && /^\/(?:m\/)?album\/?$/.test(album.pathname) && /^\d{1,18}$/.test(id || '')) return id;
  } catch { /* Album links may be absent. */ }
  return '';
}

export function neteaseAlbumLinks(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const ids = new Set([...template.content.querySelectorAll('a[href]')].map(anchor => neteaseAlbum(anchor.getAttribute('href'))).filter(Boolean));
  return [...ids].map(id => `https://music.163.com/album?id=${id}`);
}

export function readDelimited(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"' && (quoted || !field)) {
      if (quoted && text[index + 1] === '"') { field += '"'; index++; }
      else quoted = !quoted;
    } else if (!quoted && (char === delimiter || char === '\n' || char === '\r')) {
      row.push(field); field = '';
      if (char !== delimiter) {
        if (char === '\r' && text[index + 1] === '\n') index++;
        if (row.some(cell => cell.trim())) rows.push(row);
        row = [];
      }
    } else field += char;
  }
  if (quoted) throw new Error('CSV 有未闭合的引号');
  if (row.some(Boolean) || field) rows.push([...row, field]);
  const [header = [], ...values] = rows;
  return values.map(row => Object.fromEntries(header.map((title, index) => [title, row[index] ?? ''])));
}

export function doubanFileSummary(batches) {
  const groups = new Map();
  for (const batch of batches) {
    if (!batch.page?.key || batch.page.issue) continue;
    const group = groups.get(batch.page.key) ?? { ids: new Set(), pages: [] };
    for (const record of batch.records) group.ids.add(record.externalId);
    group.pages.push(batch.page);
    groups.set(batch.page.key, group);
  }
  const continuations = [...groups.values()].map(({ ids, pages }) => {
    const total = pages.find(page => page.total !== null)?.total ?? null;
    const present = (page, number) => pages.some(other => other.number === number && other.mode === page.mode && other.sort === page.sort);
    const next = pages.find(page => page.nextUrl && (page.number === null || !present(page, page.number + 1)));
    const first = pages.find(page => page.firstUrl && !present(page, 1));
    return { status: pages[0].status, count: ids.size, total, filtered: pages[0].filtered, moreUrl: (first ? first.firstUrl : next?.nextUrl) || '',
      morePage: first ? 1 : next?.number ? next.number + 1 : null };
  }).filter(group => !group.filtered && group.total !== null ? group.count < group.total : group.moreUrl);
  return { files: batches.map(({ name, records, ignored, page }) => ({ name, count: records.length, ignored, page })), continuations };
}

async function importFileText(file) {
  const buffer = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { return new TextDecoder('gb18030').decode(buffer); }
}

export async function parseDoubanFile(file, kind, fallback) {
  const text = await importFileText(file);
  const extension = file.name.split('.').at(-1).toLowerCase();
  const status = stateOf(/(?:^|[-_.])(collect|wish|do)(?:[-_.]|$)/i.exec(file.name)?.[1]) ||
    stateOf(/(读过|在读|想读|看过|在看|想看|听过|在听|想听)的/.exec(file.name)?.[1]) || fallback;
  if (['html', 'htm'].includes(extension)) return doubanHtmlRecords(text, kind, status);
  if (extension === 'json') {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`${file.name} 的 JSON 格式不正确`); }
    return doubanRecords(data, kind, status);
  }
  if (['csv', 'tsv'].includes(extension)) return doubanRecords(readDelimited(text, extension === 'tsv' ? '\t' : ','), kind, status);
  throw new Error(`无法读取 ${file.name}，请选择 CSV、TSV、JSON 或保存的网页`);
}

export async function parseDoubanWritingFile(file, media = 'book') {
  if (!['book', 'film'].includes(media)) return null;
  if (!/\.html?$/i.test(file.name)) return null;
  const html = await importFileText(file);
  const template = document.createElement('template');
  template.innerHTML = html;
  const page = template.content;
  const thumbnail = page.querySelector('.review-content');
  const saved = [savedPageAddress(html), page.querySelector('link[rel~="canonical"]')?.getAttribute('href'),
    page.querySelector('meta[property="og:url"]')?.getAttribute('content'), thumbnail?.getAttribute('data-url')];
  const target = saved.flatMap(value => {
    try {
      const url = new URL(value);
      const match = /^\/(review|annotation)\/(\d{1,18})\/?$/.exec(url.pathname);
      return url.origin === `https://${IMPORT_TARGETS[media].douban}` && !url.username && !url.password && match &&
        (media === 'book' || match[1] === 'review') ? [{ url, kind: match[1], id: match[2] }] : [];
    } catch { return []; }
  })[0];
  if (!target) return null;
  const review = target.kind === 'review';
  const main = review ? page.querySelector('.main[id="' + target.id + '"]') : page;
  const meta = main?.querySelector(review ? '.main-hd' : '.mod.profile');
  const text = main?.querySelector(review ? '.review-content' : '.rnote #link-report');
  if (!meta || !text) return null;
  const links = [...meta.querySelectorAll('a[href]'), ...(media === 'film' ? page.querySelectorAll('#content .subject-title a[href], #content .subject a[href]') : [])];
  const work = links.map(link => {
    try { return { ref: doubanSubject(new URL(link.getAttribute('href'), target.url).href), text: link.textContent.trim() }; }
    catch { return null; }
  }).find(entry => entry?.ref?.kind === media);
  if (!work) return null;
  function render(node) {
    if (node.nodeType === 3) return node.textContent.replace(/[\t\r\n ]+/g, ' ');
    if (node.matches?.('script, style, figure, .image-container, img')) return '';
    if (node.nodeName === 'BR') return '\n';
    const body = [...node.childNodes].map(render).join('');
    if (node.matches?.('a[href]')) {
      try { return makeDocumentLink(body, new URL(node.getAttribute('href'), target.url).href) || body; } catch { return body; }
    }
    return node.matches?.('p, div, section, blockquote, li, h2, h3, h4') ? `\n\n${body.trim()}\n\n` : body;
  }
  const body = render(text).replace(/[^\S\n]*\n[^\S\n]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!body) return null;
  if (media === 'film') return { filmId: work.ref.id, filmTitle: work.text, title: (htmlField(page, 'h1') || '豆瓣影评').slice(0, 150),
    source: `https://movie.douban.com/review/${target.id}/`, body };
  const record = { provider: 'douban', bookId: work.ref.id, bookTitle: work.text, body,
    title: (htmlField(page, '[property="v:summary"]') || htmlField(page, 'h1') || (review ? '豆瓣书评' : '豆瓣读书笔记')).slice(0, 150),
    externalId: review ? target.id : `annotation-${target.id}` };
  record.date = review ? (meta.querySelector('.main-meta [content], .main-meta[content]')?.getAttribute('content') || '') : htmlField(page, '.pubtime');
  return record;
}
