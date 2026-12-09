import { parse } from 'parse5';
import { DOUBAN_STATUS_LABELS, IMPORT_LIMIT, IMPORT_TARGETS, doubanListAddress, doubanListMetadata, doubanSubject, neteaseAlbum } from '../public/import-files.js';
import { normalizeIsbn, isbn13 } from '../public/catalog-contract.js';
import { makeDocumentLink } from '../public/document-format.js';
import { catalogReference } from './catalog.mjs';
import { catalogUrl, readCatalog } from './catalog-http.mjs';
import { importCoverUrl, normalizeWriting, queryWereadBook, wereadBookMetadata } from './imports.mjs';
import { check } from './manifest.mjs';

const attr = (node, name) => node?.attrs?.find(item => item.name === name)?.value || '';
const hasClass = (node, name) => attr(node, 'class').split(/\s+/).includes(name);
const text = node => node?.nodeName === '#text' ? node.value : (node?.childNodes || []).map(text).join('');
const children = node => (node?.childNodes || []).flatMap(child => [child, ...children(child)]);
const tidy = (value, max = 150) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
const synopsis = value => {
  const excerpt = tidy(value, 161);
  return excerpt.length > 160 ? `${excerpt.slice(0, 159)}…` : excerpt;
};
const targetUrl = (href, base) => { try { return new URL(href, base); } catch { return null; } };
const paths = { done: 'collect', active: 'do', queued: 'wish' };
const origin = kind => `https://${IMPORT_TARGETS[kind].douban}`;
const webOptions = { encoding: 'html', timeout: 7000, limit: 1_500_000, interval: 500 };

export function doubanProfile(value) {
  if (typeof value !== 'string' || value.length > 250) return '';
  const clean = value.trim();
  const valid = /^[A-Za-z0-9_-]{1,64}$/;
  if (valid.test(clean)) return clean;
  try {
    const url = new URL(clean);
    const [, account] = /^\/people\/([A-Za-z0-9_-]{1,64})(?:\/(?:collect|do|wish|reviews|annotation))?\/?$/.exec(url.pathname) || [];
    return ['https:', 'http:'].includes(url.protocol) && !url.port && !url.username && !url.password &&
      ['www.douban.com', 'book.douban.com', 'movie.douban.com', 'music.douban.com'].includes(url.hostname) ? account || '' : '';
  } catch { return ''; }
}

export function doubanListPage(html, url, kind, status) {
  const nodes = children(parse(html));
  const records = nodes.filter(node => hasClass(node, 'item') || hasClass(node, 'subject-item')).flatMap(row => {
    const inside = children(row);
    const findClass = (...names) => inside.find(node => names.some(name => hasClass(node, name)));
    const candidates = inside.flatMap(node => {
      const href = attr(node, 'href');
      const target = href && targetUrl(href, url);
      const subject = target && /^\/subject\/\d+\/?$/.test(target.pathname) && doubanSubject(target.href);
      const title = tidy(text(node)) || tidy(attr(node, 'title')) || tidy(attr(inside.find(image => image.parentNode === node && image.tagName === 'img'), 'alt'));
      return subject?.kind === kind && title ? [{ title, subject, node }] : [];
    });
    const found = candidates.find(entry => entry.node.parentNode?.tagName === 'h2' || hasClass(entry.node.parentNode, 'title')) || candidates[0];
    if (!found) return [];
    const title = found.node.childNodes?.find(node => node.tagName === 'em');
    const stars = inside.map(node => /(?:^|\s)rating([1-5])-t(?:\s|$)/.exec(attr(node, 'class'))?.[1]).find(Boolean);
    const pub = tidy(text(findClass('pub', 'intro')), 600);
    const metadata = doubanListMetadata(kind, pub);
    const image = inside.find(node => {
      if (node.tagName !== 'img') return false;
      let parent = node.parentNode;
      while (parent && parent !== row && parent.tagName !== 'a') parent = parent.parentNode;
      const subject = doubanSubject(targetUrl(attr(parent, 'href'), url)?.href);
      return subject?.kind === kind && subject.id === found.subject.id;
    });
    const cover = ['data-original', 'data-src', 'src'].map(name => attr(image, name)).map(url => importCoverUrl(url.startsWith('//') ? `https:${url}` : url)).find(Boolean);
    const shortNote = findClass('short-note');
    const comment = findClass('comment', 'comment-item') || (shortNote && !children(shortNote).some(node => hasClass(node, 'date') || hasClass(node, 'tags')) ? shortNote : null);
    return [{ title: tidy(text(title)) || found.title, source: found.subject.url, externalId: found.subject.id, status, ...metadata,
      date: tidy(text(findClass('date') ?? findClass('grid-date'))), note: text(comment).trim(), rating: stars,
      tags: tidy(text(findClass('tags'))).replace(/^标签[:：]\s*/, ''), coverUrl: cover }];
  });
  const paginator = nodes.find(node => hasClass(node, 'paginator'));
  const pages = children(paginator);
  const currentPage = Number(text(pages.find(node => hasClass(node, 'thispage'))));
  const next = pages.find(node => hasClass(node, 'next'));
  const href = attr(nodes.find(node => node.tagName === 'link' && attr(node, 'rel') === 'next'), 'href') ||
    attr(children(next).find(node => node.tagName === 'a'), 'href') ||
    attr(currentPage ? pages.find(node => node.tagName === 'a' && text(node).trim() === String(currentPage + 1)) : null, 'href');
  const address = doubanListAddress(url, kind);
  let nextUrl = '';
  if (href && address) {
    const target = doubanListAddress(href, kind, address.url);
    if (target?.url.pathname === address.url.pathname && target.offset > address.offset) {
      // Preserve the uploaded list's view, order and filters when a link only specifies an offset.
      address.url.searchParams.set('start', String(target.offset));
      nextUrl = address.url.href;
    }
  }
  const label = DOUBAN_STATUS_LABELS[kind][status];
  const counter = new RegExp(`${label}[^()（）]*[（(]\\s*([\\d,]+)\\s*[）)]`);
  const count = nodes.filter(node => node.tagName === 'title' || node.tagName === 'h1')
    .map(node => counter.exec(tidy(text(node)))?.[1]).find(Boolean);
  const total = count ? Number(count.replaceAll(',', '')) : null;
  const valid = records.length > 0 || total === 0;
  return { records, nextUrl, total, valid, blockedNext: Boolean(href && !nextUrl) };
}

const doubanPageIssue = error => error.status === 403 ? 'access' : error.status === 429 ? 'rate' : 'network';

export async function followDoubanImportPages(urls, records, { kind = 'book', read = readCatalog, signal, deadline = Date.now() + 100_000 } = {}) {
  check(['book', 'film'].includes(kind) && Array.isArray(urls) && urls.length > 0 && urls.length <= 6 && urls.every(value => typeof value === 'string' &&
    /^https?:\/\//i.test(value) && doubanListAddress(value, kind)), '只能续读对应类型的豆瓣公开收藏列表');
  check(Array.isArray(records) && records.length <= IMPORT_LIMIT, `每批最多预览 ${IMPORT_LIMIT} 条记录`);
  const merged = [...records];
  const seen = new Set(records.map(record => {
    const subject = doubanSubject(record?.source);
    return subject?.kind === kind ? subject.id : String(record?.externalId ?? '');
  }));
  const online = [];
  for (const seed of urls) {
    const { url, status } = doubanListAddress(seed, kind);
    let resumeUrl = url.href;
    let issue = '';
    let pages = 0;
    let added = 0;
    let total = null;
    const seenPages = new Set();
    while (resumeUrl && Date.now() < deadline && !signal?.aborted) {
      if (merged.length >= IMPORT_LIMIT || pages >= 160) { issue = 'limit'; break; }
      try {
        const html = await read(resumeUrl, { ...webOptions, timeout: Math.max(1, Math.min(webOptions.timeout, deadline - Date.now())) });
        const page = html && doubanListPage(html, resumeUrl, kind, status);
        if (!page?.valid) { issue = html ? 'format' : 'missing'; break; }
        total ??= page.total;
        const fingerprint = [...new Set(page.records.map(record => record.externalId))].sort().join(',');
        if (seenPages.has(fingerprint)) { issue = 'repeated'; break; }
        seenPages.add(fingerprint);
        for (const record of page.records) {
          if (seen.has(record.externalId)) continue;
          if (merged.length >= IMPORT_LIMIT) { issue = 'limit'; break; }
          seen.add(record.externalId);
          merged.push(record);
          added++;
        }
        if (issue) break;
        pages++;
        resumeUrl = page.nextUrl;
        if (page.blockedNext) issue = 'format';
      } catch (error) {
        issue = doubanPageIssue(error);
        break;
      }
    }
    if (resumeUrl && !issue) issue = 'time';
    online.push({ status, pages, added, total, issue, resumeUrl });
  }
  return { records: merged, online };
}

async function doubanBookCounts(profile, read) {
  const url = `https://www.douban.com/people/${profile}/`;
  const html = await read(url, webOptions);
  const section = children(parse(html || '')).find(node => attr(node, 'id') === 'book');
  const heading = children(section).find(node => node.tagName === 'h2');
  const links = children(heading).filter(node => node.tagName === 'a');
  return Object.fromEntries(Object.entries(DOUBAN_STATUS_LABELS.book).flatMap(([status, label]) => {
    const info = links.find(link => {
      const target = targetUrl(attr(link, 'href'), url);
      return target?.origin === origin('book') && target.pathname.endsWith(`/${paths[status]}`);
    });
    const count = new RegExp(`^([\\d,]+)\\s*本\\s*${label}$`).exec(tidy(text(info)))?.[1];
    return count ? [[status, Number(count.replaceAll(',', ''))]] : [];
  }));
}

export async function queryDoubanList(value, kind, states, read = readCatalog) {
  const profile = doubanProfile(value);
  check(profile, '请输入豆瓣用户名或公开的个人主页地址');
  const deadline = Date.now() + 35_000;
  const results = await Promise.all(states.map(async status => {
    const records = new Map();
    let total = null;
    let issue = '';
    const url = `${origin(kind)}/people/${profile}/${paths[status]}`;
    let endpoint = kind === 'book' && status === 'done' ? `${url}?mode=list` : url;
    for (let page = 0; endpoint && page < 55 && Date.now() < deadline; page++) {
      try {
        const html = await read(endpoint, { ...webOptions, sameHostRedirect: true });
        const next = html && doubanListPage(html, endpoint, kind, status);
        total ??= next?.total ?? null;
        if (!next?.valid) { issue = html ? 'format' : 'missing'; break; }
        if (next.records.length && next.records.every(record => records.has(record.externalId))) { issue = 'repeated'; break; }
        for (const record of next.records) if (!records.has(record.externalId)) records.set(record.externalId, record);
        endpoint = next.nextUrl;
      } catch (error) {
        issue = doubanPageIssue(error);
        break;
      }
    }
    if (!issue && endpoint) issue = 'pages';
    if (!issue && total !== null && records.size < total) issue = 'partial';
    return { records: [...records.values()], status, issue, count: records.size, total, url };
  }));
  if (kind === 'book' && results.some(result => result.issue && result.total === null)) {
    const counts = await doubanBookCounts(profile, read).catch(() => ({}));
    for (const result of results) result.total ??= counts[result.status] ?? null;
  }
  const records = results.flatMap(result => result.records);
  const sections = results.map(({ records, ...section }) => section);
  const warnings = [];
  if (records.length > IMPORT_LIMIT) warnings.push(`本批只预览前 ${IMPORT_LIMIT} 条。`);
  return { records: records.slice(0, IMPORT_LIMIT), warnings, sections };
}

const doubanBookSite = 'https://book.douban.com';

function doubanReviewId(href, base) {
  const target = targetUrl(href, base);
  return target?.origin === doubanBookSite && !target.username && !target.password
    ? /^\/review\/(\d{1,18})\/?$/.exec(target.pathname)?.[1] : '';
}

function doubanReadingAccount(nodes, address) {
  const nav = children(nodes.find(node => attr(node, 'id') === 'db-usr-profile'));
  const account = nav.filter(node => node.tagName === 'a').map(node => targetUrl(attr(node, 'href'), address))
    .find(url => /^\/people\/[\w-]+\/?$/.test(url?.pathname) && doubanProfile(url.href));
  return { nav, author: doubanProfile(account?.href) };
}

function doubanWritingNext(nodes, address, paths) {
  const next = children(nodes.find(node => hasClass(node, 'paginator'))).find(node => hasClass(node, 'next'));
  const link = children(next).find(node => (node.tagName === 'a' || node.tagName === 'link') && attr(node, 'href'));
  const target = targetUrl(attr(link, 'href'), address);
  const offset = Number(target?.searchParams.get('start'));
  if (target?.origin !== doubanBookSite || target.username || target.password ||
    !paths.includes(target.pathname.replace(/\/$/, '')) || !Number.isSafeInteger(offset) || offset <= Number(new URL(address).searchParams.get('start'))) return '';
  const nextPage = new URL(target.pathname, doubanBookSite);
  nextPage.searchParams.set('start', String(offset));
  return nextPage.href;
}

function doubanReviewsPage(html, address, profile) {
  const nodes = children(parse(html || ''));
  const { nav, author } = doubanReadingAccount(nodes, address);
  if (!author) return null;
  const count = /书评\s*[（(]([\d,]+)[）)]/.exec(tidy(text(nav.find(node => node.tagName === 'h1'))))?.[1];
  const list = nodes.find(node => hasClass(node, 'review-list'));
  if (!list && count !== '0') return null;
  const ids = children(list).filter(node => hasClass(node, 'review-item')).flatMap(node => {
    const heading = children(node).find(el => el.tagName === 'h2');
    return children(heading).map(el => doubanReviewId(attr(el, 'href'), address)).filter(Boolean);
  });
  const nextUrl = doubanWritingNext(nodes, address, [`/people/${profile}/reviews`, `/people/${author}/reviews`]);
  return { ids, author, total: count ? Number(count.replaceAll(',', '')) : null, nextUrl };
}

function plainReview(node, address) {
  if (node.nodeName === '#text') return node.value.replace(/[\t\r\n ]+/g, ' ');
  if (['script', 'style', 'figure'].includes(node.tagName) || hasClass(node, 'image-container')) return '';
  if (node.tagName === 'br') return '\n';
  const content = (node.childNodes || []).map(child => plainReview(child, address)).join('');
  const href = node.tagName === 'a' && attr(node, 'href');
  if (href && !href.startsWith('#')) return makeDocumentLink(content, targetUrl(href, address)?.href) || content;
  return /^(p|div|section|h[1-6]|li|blockquote|pre)$/.test(node.tagName) ? `\n\n${content.trim()}\n\n` : content;
}

const writingText = (node, address) => plainReview(node, address).replace(/[^\S\n]*\n[^\S\n]*/g, '\n').replace(/\n{3,}/g, '\n\n');

function doubanReview(html, id, authors) {
  const address = `${doubanBookSite}/review/${id}/`;
  const nodes = children(parse(html || ''));
  const root = nodes.find(node => attr(node, 'id') === id && hasClass(node, 'main'));
  const content = children(root);
  const header = children(content.find(node => hasClass(node, 'main-hd')));
  const author = header.filter(node => node.tagName === 'a')
    .map(node => doubanProfile(targetUrl(attr(node, 'href'), address)?.href)).find(Boolean);
  if (!authors.has(author)) return null;
  const original = header.find(node => doubanSubject(targetUrl(attr(node, 'href'), address)?.href)?.kind === 'book');
  const subject = doubanSubject(targetUrl(attr(original, 'href'), address)?.href);
  const body = content.find(node => hasClass(node, 'review-content'));
  if (!subject || !body || (attr(body, 'data-url') && doubanReviewId(attr(body, 'data-url'), address) !== id)) return null;
  return normalizeWriting('douban', { externalId: id, bookId: subject.id, bookTitle: tidy(text(original)),
    date: header.map(node => attr(node, 'content')).find(value => /^\d{4}-\d{2}-\d{2}/.test(value)),
    title: tidy(text(nodes.find(node => attr(node, 'property') === 'v:summary') || nodes.find(node => node.tagName === 'h1'))),
    body: writingText(body, address),
  });
}

export async function queryDoubanWritings(value, read = readCatalog) {
  const profile = doubanProfile(value);
  check(profile, '请输入豆瓣用户名或个人主页地址');
  const first = `${doubanBookSite}/people/${profile}/reviews`;
  const deadline = Date.now() + 65_000;
  const options = { ...webOptions, sameHostRedirect: true };
  const ids = new Set();
  const records = [];
  const authors = new Set([profile]);
  let omitted = 0;
  let total = null;
  let endpoint = first;
  while (endpoint && Date.now() < deadline && ids.size < IMPORT_LIMIT) {
    let page;
    try { page = doubanReviewsPage(await read(endpoint, options), endpoint, profile); }
    catch (error) { if (endpoint === first) throw error; }
    if (!page) {
      check(endpoint !== first, '豆瓣书评列表暂不可读取，请确认该账号的书评列表可以公开访问', 502);
      break;
    }
    if (endpoint === first) authors.add(page.author);
    if (!authors.has(page.author)) break;
    total ??= page.total;
    for (const id of page.ids) ids.add(id);
    endpoint = page.nextUrl;
    if (!page.ids.length) break;
  }
  const collected = [...ids].slice(0, IMPORT_LIMIT);
  for (let index = 0; index < collected.length; index += 3) {
    if (Date.now() >= deadline) { omitted += collected.length - index; break; }
    const batch = await Promise.all(collected.slice(index, index + 3).map(async id => {
      try { return doubanReview(await read(`${doubanBookSite}/review/${id}/`, options), id, authors); }
      catch { return null; }
    }));
    for (const record of batch) if (record) records.push(record); else omitted++;
  }
  const warnings = [];
  if (endpoint || (total !== null && ids.size < total)) warnings.push('豆瓣公开书评列表仅读取到一部分。');
  if (omitted) warnings.push(`豆瓣有 ${omitted} 篇书评正文不可用、来源无法确认或超出上限。`);
  return { records, warnings, url: first };
}

function doubanAnnotationIds(nodes, address) {
  return nodes.filter(node => node.tagName === 'h5').flatMap(node => children(node).flatMap(link => {
    const url = targetUrl(attr(link, 'href'), address);
    const id = url?.origin === doubanBookSite && /^\/annotation\/(\d{1,18})\/?$/.exec(url.pathname)?.[1];
    return id ? [id] : [];
  }));
}

function doubanAnnotation(html, id, bookId, authors) {
  const address = `${doubanBookSite}/annotation/${id}/`;
  const nodes = children(parse(html || ''));
  const profile = children(nodes.find(node => hasClass(node, 'profile') && hasClass(node, 'mod')));
  const author = profile.filter(node => node.tagName === 'a')
    .map(node => doubanProfile(targetUrl(attr(node, 'href'), address)?.href)).find(Boolean);
  const book = profile.find(node => doubanSubject(targetUrl(attr(node, 'href'), address)?.href)?.id === bookId);
  const body = nodes.find(node => attr(node, 'id') === 'link-report');
  if (!authors.has(author) || !book || !body) return null;
  return normalizeWriting('douban', {
    externalId: `annotation-${id}`, bookId, bookTitle: tidy(text(book)),
    title: tidy(text(nodes.find(node => node.tagName === 'h1'))) || '读书笔记',
    body: writingText(body, address), date: tidy(text(nodes.find(node => hasClass(node, 'pubtime')))),
  });
}

export async function queryDoubanAnnotations(value, read = readCatalog) {
  const profile = doubanProfile(value);
  check(profile, '请输入豆瓣用户名或个人主页地址');
  const first = `${doubanBookSite}/people/${profile}/annotation/`;
  const deadline = Date.now() + 65_000;
  const options = { ...webOptions, sameHostRedirect: true };
  const authors = new Set([profile]);
  const books = new Map();
  let endpoint = first;
  let partial = false;
  do {
    let nodes;
    try { nodes = children(parse(await read(endpoint, options) || '')); }
    catch (error) { if (endpoint === first) throw error; partial = true; break; }
    const { nav, author } = doubanReadingAccount(nodes, endpoint);
    check(endpoint !== first || author, '豆瓣读书笔记列表暂不可读取', 502);
    if (endpoint === first) authors.add(author);
    if (!authors.has(author)) { partial = true; break; }
    const rows = nodes.filter(node => hasClass(node, 'annotations-item'));
    if (!rows.length && !/笔记\s*[（(]0[）)]/.test(text(nav.find(node => node.tagName === 'h1')))) partial = true;
    for (const row of rows) {
      const inside = children(row);
      const link = children(inside.find(node => node.tagName === 'h3')).find(node => node.tagName === 'a');
      const url = targetUrl(attr(link, 'href'), endpoint);
      const match = url?.origin === doubanBookSite && /^\/people\/([\w-]+)\/annotation\/(\d{1,18})\/?$/.exec(url.pathname);
      if (!match || !authors.has(match[1])) { partial = true; continue; }
      const ids = doubanAnnotationIds(inside, endpoint);
      const count = /[（(](\d+)[）)]\s*$/.exec(tidy(text(link)))?.[1];
      books.set(match[2], { url: new URL(url.pathname, doubanBookSite).href, ids, count: count ? Number(count) : null });
    }
    endpoint = doubanWritingNext(nodes, endpoint, [...authors].map(author => `/people/${author}/annotation`));
  } while (endpoint && Date.now() < deadline && books.size < IMPORT_LIMIT);
  if (endpoint) partial = true;

  const noteIds = new Map();
  for (const [bookId, book] of books) {
    const ids = new Set(book.ids);
    let url = book.count !== null && ids.size >= book.count ? '' : book.url;
    const pathname = new URL(book.url).pathname.replace(/\/$/, '');
    while (url && Date.now() < deadline && ids.size + noteIds.size < IMPORT_LIMIT) {
      try {
        const nodes = children(parse(await read(url, options) || ''));
        const list = nodes.find(node => hasClass(node, 'mod') && hasClass(node, 'rnotes'));
        const found = doubanAnnotationIds(children(list), url);
        if (!found.length) break;
        for (const id of found) ids.add(id);
        url = doubanWritingNext(nodes, url, [pathname]);
      } catch { break; }
    }
    if (url || (book.count !== null && ids.size < book.count)) partial = true;
    for (const id of ids) noteIds.set(id, bookId);
  }
  const candidates = [...noteIds].slice(0, IMPORT_LIMIT);
  const records = [];
  for (let index = 0; index < candidates.length && Date.now() < deadline; index += 3) {
    const batch = await Promise.all(candidates.slice(index, index + 3).map(async ([id, bookId]) => {
      try { return doubanAnnotation(await read(`${doubanBookSite}/annotation/${id}/`, options), id, bookId, authors); }
      catch { return null; }
    }));
    records.push(...batch.filter(Boolean));
  }
  const warnings = [];
  if (partial || noteIds.size > IMPORT_LIMIT) warnings.push('豆瓣公开读书笔记列表仅读取到一部分。');
  if (records.length < candidates.length) warnings.push(`豆瓣有 ${candidates.length - records.length} 篇笔记正文不可用或来源无法确认。`);
  return { records, warnings };
}

const meta = (nodes, ...names) => attr(nodes.find(node => node.tagName === 'meta' && names.includes(attr(node, 'property') || attr(node, 'name'))), 'content');
const credited = (node, role) => children(node).filter(entry => attr(entry, 'rel') === role).map(entry => tidy(text(entry))).filter(Boolean).join('、');
const annotation = (nodes, label) => {
  const index = nodes.findIndex(node => hasClass(node, 'pl') && tidy(text(node)).replace(/[:：]/g, '').trim() === label);
  if (index < 0) return '';
  const result = [];
  for (const item of nodes.slice(index + 1)) {
    if (item.tagName === 'br' || hasClass(item, 'pl')) break;
    if (item.nodeName === '#text') result.push(item.value);
  }
  return tidy(result.join(''), 260).replace(new RegExp(`^(?:${label})?\\s*[:：]\\s*`), '');
};

export async function doubanDetails(kind, id, read = readCatalog) {
  check(/^\d{1,18}$/.test(id), '豆瓣条目标识不正确');
  const url = `${origin(kind)}/subject/${id}/`;
  const html = await read(url, webOptions);
  if (!html) return null;
  const nodes = children(parse(html));
  const info = nodes.find(node => attr(node, 'id') === 'info');
  const inner = children(info);
  const title = tidy(meta(nodes, 'og:title') || text(nodes.find(node => attr(node, 'property') === 'v:itemreviewed')));
  if (!title || !info) return null;
  const creator = kind === 'film' ? credited(info, 'v:directedBy') : kind === 'music' ? annotation(inner, '表演者') || annotation(inner, '艺术家') : annotation(inner, '作者');
  const date = kind === 'film' ? tidy(text(inner.find(node => attr(node, 'property') === 'v:initialReleaseDate'))) || annotation(inner, '上映日期')
    : kind === 'book' ? annotation(inner, '出版年') || annotation(inner, '出版时间') : annotation(inner, '发行时间');
  const translator = kind === 'book' && annotation(inner, '译者');
  const publisher = kind === 'book' && annotation(inner, '出版社');
  const region = kind === 'film' ? annotation(inner, '制片国家/地区') : '';
  const runtime = kind === 'film' ? tidy(text(inner.find(node => attr(node, 'property') === 'v:runtime'))) || annotation(inner, '片长') : '';
  const genres = kind === 'film' ? inner.filter(node => attr(node, 'property') === 'v:genre').map(node => tidy(text(node))).filter(Boolean).join(' / ') : '';
  const alternate = kind === 'film' ? annotation(inner, '又名') : '';
  const details = (kind === 'book' ? [publisher, date, translator && `${translator} 译`, annotation(inner, '装帧')]
    : kind === 'film' ? [region, date, genres, runtime]
      : [annotation(inner, '出版者'), date, annotation(inner, '介质')]).filter(Boolean).join(' · ');
  const titleYear = kind === 'film' ? text(nodes.find(node => hasClass(node, 'year'))).match(/\b(\d{4})\b/)?.[1] : '';
  return { id, title, creator, details, ...(kind === 'book' ? { publisher, translator, published: date } : {}),
    ...(kind === 'film' ? { region, runtime, genres, alternate } : {}),
    year: titleYear ? Number(titleYear) : /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : undefined,
    isbn: normalizeIsbn(annotation(inner, 'ISBN')) || '', summary: synopsis(text(nodes.find(node => attr(node, 'property') === 'v:summary')) ||
      text(children(nodes.find(node => attr(node, 'id') === 'link-report')).find(node => hasClass(node, 'intro')))),
    coverUrl: importCoverUrl(meta(nodes, 'og:image') || attr(nodes.find(node => node.tagName === 'img' && attr(node, 'rel') === 'v:image'), 'src')) };
}

export function doubanFacts(kind, data) {
  const facts = { creator: data.creator, year: data.year, summary: data.summary };
  return kind === 'film'
    ? { ...facts, region: data.region, genres: data.genres, runtime: data.runtime, alternate: data.alternate, synopsisLine: data.details }
    : { ...facts, edition: data.details, isbn: data.isbn };
}

export async function neteaseDetails(id, read = readCatalog) {
  check(/^\d{1,18}$/.test(id), '网易云专辑标识不正确');
  const source = `https://music.163.com/album?id=${id}`;
  const data = await read(`https://music.163.com/api/v1/album/${id}`, { timeout: 6500, limit: 1_500_000, interval: 450 }).catch(() => null);
  const album = data?.album;
  if (String(album?.id) === id && tidy(album.name)) {
    const artists = Array.isArray(album.artists) ? album.artists : [album.artist];
    const published = Number(album.publishTime);
    const day = Number.isFinite(published) && published > 0 && published < 4e12 ? new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'}).format(new Date(published)) : '';
    return { title: tidy(album.name), creator: tidy(artists.map(artist => artist?.name).filter(Boolean).join('、'), 400),
      details: [tidy(album.company), day, tidy(album.subType)].filter(Boolean).join(' · '), year: day ? Number(day.slice(0, 4)) : undefined,
      externalId: id, source, status: 'none', summary: synopsis(album.description), coverUrl: importCoverUrl(album.picUrl) };
  }
  const html = await read(source, webOptions);
  const nodes = children(parse(html || ''));
  const title = tidy(meta(nodes, 'og:title') || text(nodes.find(node => node.tagName === 'h2' && hasClass(node, 'f-ff2')))).replace(/\s*[-–]\s*网易云音乐$/, '');
  if (!title || title === '网易云音乐') return null;
  const byline = nodes.find(node => node.tagName === 'p' && hasClass(node, 'intr') && /歌手|艺人/.test(text(node)));
  const creator = tidy(children(byline).filter(node => node.tagName === 'a').map(text).join('、') || meta(nodes, 'music:musician', 'og:music:artist'));
  const details = nodes.filter(node => node.tagName === 'p' && hasClass(node, 'intr')).map(node => tidy(text(node))).filter(value => /发行时间|发行公司/.test(value)).join(' · ');
  return { title, creator, details, externalId: id, source, status: 'none', coverUrl: importCoverUrl(meta(nodes, 'og:image')) };
}

export async function neteaseRecords(input, read = neteaseDetails) {
  check(typeof input === 'string' && input.length <= 2_000_000, '请选择收藏专辑网页或粘贴专辑链接');
  let ids = (input.match(/https?:\/\/[^\s"'<>]+/g) || []).map(value => neteaseAlbum(value.replaceAll('&amp;', '&')));
  if (input.includes('<')) ids = [...ids, ...children(parse(input)).map(node => neteaseAlbum(attr(node, 'href')))];
  const unique = [...new Set(ids.filter(Boolean))];
  check(unique.length && unique.length <= 100, '每次请选择 1 到 100 张网易云专辑');
  const records = [];
  const warnings = [];
  const deadline = Date.now() + 35_000;
  let offset = 0;
  for (; offset < unique.length && Date.now() < deadline; offset += 3) {
    const ids = unique.slice(offset, offset + 3);
    const loaded = await Promise.all(ids.map(id => read(id).catch(() => null)));
    for (const [index, result] of loaded.entries()) {
      if (result) records.push(result);
      else warnings.push(ids[index]);
    }
  }
  check(records.length, '网易云暂未返回可读的专辑信息，请检查专辑链接', 502);
  const notices = warnings.length ? [`${warnings.length} 张专辑暂时无法读取。`] : [];
  if (offset < unique.length) notices.push(`另有 ${unique.length - offset} 张专辑尚未读取，请分批粘贴链接。`);
  return { records, warnings: notices };
}

export async function resolveMediaLink(kind, input) {
  const douban = doubanSubject(input);
  if (douban?.kind === kind) {
    const data = await doubanDetails(kind, douban.id);
    check(data, '豆瓣暂未返回条目资料，可以手动保存来源链接', 502);
    return { ...catalogReference('douban', douban.id, data.title, kind), kind,
      facts: doubanFacts(kind, data), coverUrl: data.coverUrl };
  }
  const album = kind === 'music' && neteaseAlbum(input);
  if (album) {
    const data = await neteaseDetails(album);
    check(data, '网易云暂未返回专辑资料，可以手动保存来源链接', 502);
    return { ...catalogReference('netease', album, data.title, kind), kind,
      facts: { creator: data.creator, edition: data.details, year: data.year, summary: data.summary }, coverUrl: data.coverUrl };
  }
  check(false, '请粘贴对应类型的豆瓣详情链接，或网易云音乐专辑链接');
}

async function doubanByIsbn(isbn, send = fetch) {
  const url = `https://book.douban.com/isbn/${isbn}/`;
  const response = await send(url, { redirect: 'manual', signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Liucang/0.2 (book edition lookup)' } });
  await response.body?.cancel();
  const location = response.headers.get('location');
  return [301, 302, 307, 308].includes(response.status) && location ? doubanSubject(new URL(location, url).href) : null;
}

const doubanPageSize = 15;

async function doubanSearchPage(kind, query, page, read) {
  const start = page * doubanPageSize;
  const address = catalogUrl(`${origin(kind)}/subject_search`, { search_text: query, cat: kind === 'book' ? '1001' : '1002', ...(start ? { start } : {}) });
  const html = await read(address, webOptions);
  const script = children(parse(html || '')).find(node => node.tagName === 'script' && /^\s*window\.__DATA__\s*=/.test(text(node)));
  const json = /^\s*window\.__DATA__\s*=\s*(\{[\s\S]*?\})\s*(?:;\s*(?=window\.|$)|$)/.exec(text(script))?.[1];
  let data;
  try { data = json && JSON.parse(json); } catch { /* An upstream script can change independently of the catalog. */ }
  check(Array.isArray(data?.items) && !data.error_info && data.start === start && Number.isSafeInteger(data.total) && data.total >= 0,
    '豆瓣未返回可识别的完整搜索结果', 502);
  const records = data.items.flatMap(entry => {
    const subject = doubanSubject(entry?.url);
    const title = tidy(entry?.title);
    if (subject?.kind !== kind || !title) return [];
    const subtitle = tidy(entry.abstract, 380);
    const year = kind === 'film' && title.match(/[（(](\d{4})[）)]\s*$/)?.[1];
    return [{ id: subject.id, title: year ? title.replace(/\s*[（(]\d{4}[）)]\s*$/, '') : title,
      subtitle: year ? [year, subtitle].filter(Boolean).join(' · ') : subtitle,
      facts: year ? { year: Number(year), synopsisLine: subtitle } : {}, coverUrl: importCoverUrl(entry.cover_url), detail: true }];
  });
  const results = [...new Map(records.map(record => [record.id, record])).values()];
  return { results, more: start + doubanPageSize < data.total };
}

async function doubanSuggestions(kind, query, read) {
  const found = await read(catalogUrl(`${origin(kind)}/j/subject_suggest`, { q: query }), { timeout: 6500 });
  check(Array.isArray(found), '豆瓣暂未返回可识别的搜索结果', 502);
  return found.flatMap(entry => {
    const subject = doubanSubject(entry?.url);
    const title = tidy(entry?.title);
    if (subject?.kind !== kind || !title) return [];
    const creator = tidy(entry.author_name, 500);
    const year = tidy(entry.year);
    return [{ id: subject.id, title, subtitle: [creator || tidy(entry.sub_title), year].filter(Boolean).join(' · '),
      facts: kind === 'film' && /^\d{4}$/.test(year) ? { year: Number(year) } : { creator },
      coverUrl: importCoverUrl(entry.pic || entry.img), detail: true }];
  }).slice(0, 14);
}

const doubanBookPage = (query, page, read) => doubanSearchPage('book', query, page, read);

export async function doubanFilmCandidates(query, page = 0, read = readCatalog) {
  try { return await doubanSearchPage('film', query, page, read); }
  catch (error) {
    if (page || error.status === 429) throw error;
    return { results: await doubanSuggestions('film', query, read), more: false, suggestionsOnly: true };
  }
}

const editionIsbn = value => isbn13(normalizeIsbn(String(value || '')) || '');

async function doubanEditionByIsbn(number, { doubanIsbn = doubanByIsbn, read = readCatalog, douban = (kind, id) => doubanDetails(kind, id, read) } = {}) {
  const subject = await doubanIsbn(number).catch(() => null);
  const checked = subject?.kind === 'book' ? await douban('book', subject.id).catch(() => null) : null;
  if (editionIsbn(checked?.isbn) === number) return checked;
  const page = await doubanBookPage(number, 0, read).catch(() => null);
  if (!page || page.more || page.results.length > 6) return null;
  const candidates = await Promise.all(page.results.filter(entry => entry.id !== subject?.id).map(entry => douban('book', entry.id).catch(() => null)));
  const matches = candidates.filter(entry => editionIsbn(entry?.isbn) === number);
  return matches.length === 1 ? matches[0] : null;
}

export async function doubanBookCandidates(query, isbn, page = 0, services = {}) {
  const { read = readCatalog } = services;
  if (isbn) {
    const book = await doubanEditionByIsbn(isbn13(isbn), services);
    return { results: book ? [{ id: book.id, title: book.title, subtitle: [book.creator, book.details].filter(Boolean).join(' · '),
      facts: { creator: book.creator, edition: book.details, isbn: book.isbn, summary: book.summary }, coverUrl: book.coverUrl, detail: false }] : [], more: false };
  }
  try { return await doubanBookPage(query, page, read); }
  catch (error) {
    if (page) throw error;
    const results = await doubanSuggestions('book', query, read);
    return { results, more: false, suggestionsOnly: true };
  }
}

function doubanBookReference(book, match) {
  return { ref: catalogReference('douban', book.id, book.title, 'book'),
    facts: { creator: book.creator, edition: book.details, isbn: editionIsbn(book.isbn), summary: book.summary, match }, coverUrl: book.coverUrl };
}

const identityText = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const creditedName = value => identityText(String(value || '').normalize('NFKC').replace(/^\s*\[[^\]]+\]\s*/, ''));

function publicationMonth(value) {
  const parts = /^(\d{4})\s*[-/.年]\s*(0?[1-9]|1[0-2])(?:\D|$)/.exec(String(value || '').trim());
  return parts ? `${parts[1]}-${Number(parts[2])}` : '';
}

async function verifiedBookPublication(book, { read = readCatalog, douban = (kind, id) => doubanDetails(kind, id, read) } = {}) {
  const publisher = identityText(book.publisher);
  const month = publicationMonth(book.published);
  const author = creditedName(book.creator);
  if (!book.title || !author || !publisher || !month) return [];
  const page = await doubanBookPage(book.title, 0, read).catch(() => null);
  if (!page || page.more) return [];
  const candidates = page.results.filter(entry => identityText(entry.title) === identityText(book.title));
  if (!candidates.length || candidates.length > 6) return [];
  const editions = await Promise.all(candidates.map(entry => douban('book', entry.id).catch(() => null)));
  if (editions.some(entry => !entry)) return [];
  const translator = creditedName(book.translator);
  const matches = editions.filter(entry => identityText(entry.title) === identityText(book.title) && creditedName(entry.creator) === author &&
    identityText(entry.publisher) === publisher && publicationMonth(entry.published) === month && creditedName(entry.translator) === translator);
  return matches.length === 1 ? [doubanBookReference(matches[0], translator ? '作者、译者及出版信息一致' : '作者及出版信息一致')] : [];
}

function coverMime(bytes) {
  if (!bytes || bytes.length < 32) return '';
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

async function publicWereadBook(record, read) {
  const id = /^book:([a-zA-Z0-9_-]{1,100})$/.exec(record.externalId)?.[1];
  const [, route, slug] = /^https:\/\/weread\.qq\.com\/web\/(reader|bookDetail)\/([a-zA-Z0-9_-]{8,100})(?:[/?#]|$)/.exec(record.source || '') || [];
  if (!id || !slug) return {};
  const source = `https://weread.qq.com/web/bookDetail/${slug}`;
  const html = await read(source, webOptions);
  if (!html) return {};
  const nodes = children(parse(html));
  const initial = nodes.filter(node => node.tagName === 'script').map(text)
    .map(script => /^\s*window\.__INITIAL_STATE__\s*=\s*([\s\S]+?)(?:;\s*\(function\(|;?\s*$)/.exec(script)?.[1]).find(Boolean);
  if (!initial) return {};
  let info;
  try { info = JSON.parse(initial)?.reader?.bookInfo; } catch { return {}; }
  if (String(info?.bookId) !== id || !tidy(info.title)) return {};
  return { ...wereadBookMetadata({ ...info, cover: importCoverUrl(info.cover) || meta(nodes, 'og:image') }), source: `https://weread.qq.com/web/${route}/${slug}` };
}

export async function readImportCover(source, read = readCatalog) {
  const cover = importCoverUrl(source);
  if (!cover) return null;
  const referer = new URL(cover).hostname.endsWith('.doubanio.com') ? 'https://www.douban.com/' : undefined;
  const bytes = await read(cover, { encoding: 'bytes', timeout: 5000, limit: 1_500_000, interval: 100, referer }).catch(() => null);
  const mime = coverMime(bytes);
  return mime ? { mime, bytes } : null;
}

export async function downloadImportCover(source, read = readCatalog) {
  const cover = await readImportCover(source, read);
  return cover ? `data:${cover.mime};base64,${cover.bytes.toString('base64')}` : null;
}

export async function enrichImport(record, kind, provider, { apiKey, lookup = false, download = true, repair = false, sourcePage = false } = {}, services = {}) {
  const { weread = queryWereadBook, douban = doubanDetails, netease = neteaseDetails, read = readCatalog } = services;
  let platform = {};
  if (provider === 'weread' && apiKey) platform = await weread(apiKey, record.externalId).catch(() => ({}));
  if (provider === 'weread' && sourcePage && (!platform.isbn || !(platform.coverUrl || record.coverUrl))) {
    const published = await publicWereadBook(record, read).catch(() => ({}));
    platform = { ...published, ...Object.fromEntries(Object.entries(platform).filter(([, value]) => value)) };
  }
  const externalId = /^\d{1,18}$/.test(record.externalId) ? record.externalId : '';
  if (provider === 'douban' && externalId && lookup) platform = await douban(kind, externalId).catch(() => ({})) || {};
  if (provider === 'netease' && externalId && lookup) platform = await netease(externalId).catch(() => ({})) || {};
  const candidates = { ...record };
  for (const field of ['creator', 'details', 'isbn', 'year', 'coverUrl']) candidates[field] ||= platform[field];
  const code = editionIsbn(candidates.isbn);
  const originCode = editionIsbn(platform.isbn);
  let thirdParty = [];
  if (lookup && kind === 'book' && !record.externalId.startsWith('audio:')) {
    if (code && (!originCode || code === originCode)) {
      const found = await doubanEditionByIsbn(code, services);
      if (found) thirdParty = [doubanBookReference(found, 'ISBN 一致')];
    }
    else if (!code && provider === 'weread' && /^book:\d+$/.test(record.externalId)) thirdParty = await verifiedBookPublication(platform, services);
  }
  for (const { facts, coverUrl } of thirdParty) {
    for (const [key, value] of [['creator', facts.creator], ['details', facts.edition]]) candidates[key] ||= value;
    if (code) candidates.coverUrl ||= coverUrl;
  }
  const initial = repair ? {} : record;
  const platformFacts = doubanFacts(kind, { ...platform, creator: platform.creator || initial.creator, details: platform.details || initial.details,
    isbn: platform.isbn || initial.isbn, year: platform.year || initial.year, summary: synopsis(platform.summary) });
  let source = '';
  if (provider === 'douban' && externalId) source = `${origin(kind)}/subject/${externalId}/`;
  if (provider === 'netease' && externalId) source = `https://music.163.com/album?id=${externalId}`;
  if (provider === 'weread') {
    const original = /^https:\/\/weread\.qq\.com\/web\/(?:reader|bookDetail)\//.test(record.source || '') ? record.source : '';
    source = platform.source || original;
  }
  candidates.source ||= source;
  const refs = source ? [{ provider, id: record.externalId, name: { douban: '豆瓣', weread: '微信读书', netease: '网易云音乐' }[provider],
    title: platform.title || record.title, url: source, facts: platformFacts, refresh: Boolean(platform.title || platform.creator || platform.isbn) }] : [];
  for (const { ref, facts } of thirdParty) if (!refs.some(entry => entry.url === ref.url)) refs.push({ ...ref, facts });
  let image = null;
  if (download) {
    const covers = new Set([candidates.coverUrl, platform.coverUrl, ...(code ? thirdParty.map(entry => entry.coverUrl) : [])].filter(Boolean));
    for (const cover of covers) {
      image = await downloadImportCover(cover, read);
      if (image) break;
    }
  }
  return { record: candidates, refs, image };
}
