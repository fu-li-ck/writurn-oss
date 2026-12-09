import { IMPORT_LIMIT, IMPORT_PROVIDERS, IMPORT_TARGETS, READING_WRITING_LABELS, doubanSubject, neteaseAlbum } from '../public/import-files.js';
import { check, date } from './manifest.mjs';
import { digest } from './store.mjs';
import { normalizeIsbn, conciseBookTitle } from '../public/catalog-contract.js';
import { MAX_BODY_LENGTH } from '../public/document-format.js';

const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const scalar = value => typeof value === 'number' || typeof value === 'string' ? String(value) : '';
const importStates = ['none', 'queued', 'active', 'done'];


export function importCoverUrl(value) {
  try {
    const url = new URL(value);
    const allowed = /^(?:cdn\.weread\.qq\.com|wfqqreader-1252317822\.image\.myqcloud\.com|img\d+\.doubanio\.com|is\d+-ssl\.mzstatic\.com|p\d+\.music\.(?:126\.net|163\.com))$/;
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port && allowed.test(url.hostname)
      ? `https://${url.hostname}${url.pathname}${url.search}`.slice(0, 2048) : '';
  } catch { return ''; }
}

export function readingStates(value, defaults = ['done', 'active']) {
  if (value === undefined) return defaults;
  check(Array.isArray(value) && value.length > 0 && value.length <= 3 && value.every(status => ['done', 'active', 'queued'].includes(status)), '请选择要导入的阅读状态');
  return [...new Set(value)];
}
const beijingDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' });

function normalizedDate(value) {
  const parts = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?!\d)/.exec(clean(value, 55));
  if (!parts) return '';
  const result = `${parts[1]}-${parts[2].padStart(2, '0')}-${parts[3].padStart(2, '0')}`;
  return date(result) ? result : '';
}

function wereadUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      (url.hostname === 'weread.qq.com' || url.hostname.endsWith('.weread.qq.com')) ? url.href : '';
  } catch { return ''; }
}

export function normalizeImport(provider, kind, raw) {
  check(typeof provider === 'string' && typeof kind === 'string' && Object.hasOwn(IMPORT_PROVIDERS, provider) && Object.hasOwn(IMPORT_TARGETS, kind) &&
    (provider === 'douban' || kind === (provider === 'weread' ? 'book' : 'music')), '此收藏类型不支持该导入来源');
  check(Array.isArray(raw) && raw.length <= IMPORT_LIMIT, `每批最多预览 ${IMPORT_LIMIT} 条记录`);
  const records = [];
  let ignored = 0;
  for (const row of raw) {
    const trimmed = provider === 'weread' ? conciseBookTitle(row?.title) : null;
    const title = clean(trimmed?.title ?? row?.title, 150);
    const subject = provider === 'douban' ? doubanSubject(row?.source) : null;
    if (!title || (subject && subject.kind !== kind)) { ignored++; continue; }
    const creator = clean(row.creator, 2000);
    const details = clean([row.details, ...(trimmed?.notes || [])].filter(Boolean).join(' · '), 2000);
    const isbn = clean(typeof row.isbn === 'number' ? String(row.isbn) : row.isbn, 64);
    const day = normalizedDate(row.date);
    const yearText = scalar(row.year).trim();
    const year = /^\d{4}$/.test(yearText) ? Number(yearText) : null;
    const ref = provider === 'netease' ? neteaseAlbum(row.source) || scalar(row.externalId) : scalar(row.externalId);
    const inferrableId = provider === 'weread' ? /^(book|audio):[a-zA-Z0-9_-]{1,100}$/.test(ref) : /^\d{1,18}$/.test(ref);
    const identityTitle = provider === 'weread' ? clean(row?.title, 150) : title;
    const identityDetails = provider === 'weread' ? clean(row.details, 2000) : details;
    const externalId = subject?.id || (inferrableId ? ref : `local-${digest(JSON.stringify([identityTitle, creator, identityDetails, isbn, year, day]))}`);
    const numericRating = Number(scalar(row.rating));
    const rawTags = Array.isArray(row.tags) ? row.tags : clean(row.tags, 400).split(/[,，;；、\s]+/);
    const coverUrl = importCoverUrl(row.coverUrl);
    const source = provider === 'douban' ? (subject?.url || (inferrableId ? `https://${IMPORT_TARGETS[kind].douban}/subject/${ref}/` : ''))
      : provider === 'netease' ? (inferrableId ? `https://music.163.com/album?id=${ref}` : '') : wereadUrl(row.source);
    records.push({ title, externalId, creator, details, isbn, year, ...(coverUrl ? { coverUrl } : {}),
      source,
      status: importStates.includes(row.status) ? row.status : 'none', date: day,
      note: typeof row.note === 'string' ? row.note.slice(0, 40_000) : '',
      rating: numericRating >= 1 && numericRating <= 5 ? numericRating : null,
      tags: [...new Set(rawTags.map(tag => clean(tag, 24)).filter(Boolean))].slice(0, 12),
    });
  }
  return { records, ignored };
}

export function importItem(record, kind, fields) {
  const definition = IMPORT_TARGETS[kind];
  const candidates = {
    [definition.people]: record.creator, ...(kind === 'film' ? {} : { [definition.details]: record.details }),
    isbn: record.isbn, 'release-year': record.year,
  };
  const values = Object.fromEntries(fields.flatMap(field => {
    const value = Object.hasOwn(candidates, field.id) ? candidates[field.id] : null;
    if (!value || !['text', 'date', 'number'].includes(field.kind) || (field.kind === 'number') !== (typeof value === 'number')) return [];
    return [[field.id, value]];
  }));
  return { type: definition.type, title: record.title, fields: values, body: kind === 'film' ? '' : record.note, source: record.source,
    status: record.status, recorded: record.date || undefined, tags: record.tags, visibility: 'private' };
}

function activityDate(timestamp) {
  return Number(timestamp) > 0 && Number(timestamp) < 32_503_680_000 ? beijingDate.format(new Date(Number(timestamp) * 1000)) : '';
}

export function shelfRecords(shelf, finishedOnly) {
  check(Array.isArray(shelf?.books) || Array.isArray(shelf?.albums), '微信读书返回了无法识别的书架结构', 502);
  const books = (Array.isArray(shelf.books) ? shelf.books : []).filter(book => book && (!finishedOnly || Number(book.finishReading) === 1)).map(book => ({
    title: book.title, creator: book.author, externalId: `book:${scalar(book.bookId)}`, source: wereadUrl(book.readerLink) || wereadUrl(book.deepLink),
    status: Number(book.finishReading) === 1 ? 'done' : book.readUpdateTime > 0 ? 'active' : 'queued', date: activityDate(book.readUpdateTime),
    coverUrl: importCoverUrl(book.cover), isbn: normalizeIsbn(scalar(book.isbn)) || '', details: [book.publisher, book.publishTime].filter(Boolean).join(' · '),
  }));
  if (finishedOnly) return books;
  const albums = (Array.isArray(shelf.albums) ? shelf.albums : []).flatMap(album => {
    const info = album?.albumInfo;
    if (!info) return [];
    const time = album.albumInfoExtra?.lectureReadUpdateTime;
    return [{ title: info.name, creator: info.authorName, details: '有声书', externalId: `audio:${scalar(info.albumId)}`,
      status: time > 0 ? 'active' : 'queued', date: activityDate(time), coverUrl: importCoverUrl(info.cover) }];
  });
  return [...books, ...albums];
}

export async function wereadRequest(apiKey, api, args, send, timeout) {
  check(typeof apiKey === 'string' && /^wrk-[A-Za-z0-9._~-]{6,500}$/.test(apiKey), '请填写微信读书签发的 wrk- API Key');
  let response;
  try {
    response = await send('https://i.weread.qq.com/api/agent/gateway', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_name: api, skill_version: '1.0.6', ...args }),
    });
  } catch { check(false, '暂时无法连接微信读书，请稍后重试', 502); }
  check(response.status !== 401 && response.status !== 403, '微信读书未接受该 API Key，请检查授权', 400);
  check(response.ok, '微信读书数据暂不可用', 502);
  let data;
  try { data = await response.json(); } catch { check(false, '微信读书返回了无法读取的数据', 502); }
  check(!data?.errcode || Number(data.errcode) === 0, '微信读书未返回数据，请检查 API Key 和账号权限', 400);
  return data?.data ?? data;
}

export async function queryWeread(apiKey, selection, send = fetch) {
  const shelf = await wereadRequest(apiKey, '/shelf/sync', {}, send, 25_000);
  if (typeof selection === 'boolean') return shelfRecords(shelf, selection);
  const states = readingStates(selection);
  return shelfRecords(shelf, false).filter(book => states.includes(book.status));
}

export const WRITING_KIND = 'book-writing';

export function normalizeWriting(provider, row) {
  if (provider !== 'weread' && provider !== 'douban') return null;
  const externalId = scalar(row?.externalId);
  const bookId = scalar(row?.bookId);
  const douban = provider === 'douban';
  const noteId = douban ? /^annotation-(\d{1,18})$/.exec(externalId)?.[1] : '';
  const writingKind = douban ? (noteId ? 'annotation' : 'review') :
    (['underline', 'thought', 'review'].includes(row?.writingKind) ? row.writingKind : 'thought');
  const title = clean(row?.title, 150);
  const body = typeof row?.body === 'string' ? row.body.trim() : '';
  if (!title || !body || body.length > MAX_BODY_LENGTH ||
    (!noteId && !(douban ? /^\d{1,18}$/ : /^[\w-]{1,100}$/).test(externalId)) ||
    !(douban ? /^\d{1,18}$/ : /^book:[\w-]{1,100}$/).test(bookId)) return null;
  return { provider, externalId, bookId, title, body, bookTitle: clean(row.bookTitle, 150), writingKind,
    quote: clean(row.quote, 12000), chapter: clean(row.chapter, 150),
    date: normalizedDate(row.date), source: douban ? `https://book.douban.com/${noteId ? `annotation/${noteId}` : `review/${externalId}`}/` : wereadUrl(row.source) };
}

export async function queryWereadWritings(apiKey, send = fetch) {
  const deadline = Date.now() + 70_000;
  const call = (api, args) => wereadRequest(apiKey, api, args, send, Math.max(1, Math.min(7000, deadline - Date.now())));
  const notebooks = new Map();
  const notebookCursors = new Set();
  const warnings = [];
  let lastSort;
  while (Date.now() < deadline) {
    let page;
    try {
      page = await call('/user/notebooks', { count: 20, ...(lastSort === undefined ? {} : { lastSort }) });
      check(Array.isArray(page?.books), '微信读书返回了无法识别的笔记本', 502);
    } catch (error) {
      if (lastSort === undefined) throw error;
      warnings.push('微信读书的笔记本仅读取到一部分。');
      break;
    }
    for (const notebook of page.books) {
      const id = scalar(notebook?.bookId ?? notebook?.book?.bookId);
      if (/^[\w-]{1,100}$/.test(id) && (Number(notebook.reviewCount) !== 0 || Number(notebook.noteCount) > 0)) notebooks.set(id, notebook);
    }
    if (!Number(page.hasMore)) break;
    lastSort = Number(page.books.at(-1)?.sort);
    if (!Number.isSafeInteger(lastSort) || notebookCursors.has(lastSort) || notebookCursors.size >= 100 || Date.now() >= deadline) {
      warnings.push('微信读书的笔记本仅读取到一部分。');
      break;
    }
    notebookCursors.add(lastSort);
  }
  const records = [];
  let partial = 0;
  let ignored = 0;
  const books = [...notebooks];
  for (let index = 0; index < books.length; index += 4) {
    if (Date.now() >= deadline || records.length >= IMPORT_LIMIT) { partial += books.length - index; break; }
    await Promise.all(books.slice(index, index + 4).map(async ([bookid, notebook]) => {
      const book = notebook.book || {};
      const source = wereadUrl(book.readerLink) || wereadUrl(book.deepLink);
      function save(value, body, writingKind, chapter, quote = '', externalId = value?.reviewId) {
        const content = typeof body === 'string' ? body.trim() : '';
        const headline = content.split(/\r?\n/, 1)[0].trim();
        const record = (!value?.bookId || scalar(value.bookId) === bookid) && normalizeWriting('weread', {
          externalId, bookId: `book:${bookid}`, bookTitle: book.title, body: content, writingKind, chapter, quote,
          title: headline ? headline.slice(0, 54) + (headline.length > 54 ? '…' : '') : READING_WRITING_LABELS[writingKind],
          date: activityDate(value?.createTime), source,
        });
        if (record && records.length < IMPORT_LIMIT) records.push(record);
        else ignored++;
      }
      if (Number(notebook.noteCount) > 0) {
        try {
          const page = await call('/book/bookmarklist', { bookId: bookid });
          check(Array.isArray(page?.updated), '微信读书返回了无法识别的划线列表', 502);
          const chapters = new Map((Array.isArray(page.chapters) ? page.chapters : []).map(chapter => [scalar(chapter?.chapterUid), chapter?.title]));
          for (const mark of page.updated) {
            if (!mark || (mark.type !== undefined && Number(mark.type) !== 1)) continue;
            const markId = scalar(mark.bookmarkId);
            save(mark, mark.markText, 'underline', chapters.get(scalar(mark.chapterUid)), '', markId ? `underline-${markId}` : '');
          }
        } catch { partial++; }
      }
      if (Number(notebook.reviewCount) === 0) return;
      const cursors = new Set([0]);
      let synckey = 0;
      try {
        while (Date.now() < deadline && records.length < IMPORT_LIMIT) {
          const page = await call('/review/list/mine', { bookid, count: 20, synckey });
          check(Array.isArray(page?.reviews), '微信读书返回了无法识别的想法列表', 502);
          for (const { review } of page.reviews.filter(Boolean)) {
            const wholeBook = review && !review.range && !review.chapterName &&
              ((review.isFinish !== undefined && review.isFinish !== null) || Number(review.star) > 0);
            save(review, review?.content, wholeBook ? 'review' : 'thought', review?.chapterName, review?.abstract);
          }
          if (!Number(page.hasMore)) return;
          synckey = Number(page.synckey);
          if (!Number.isSafeInteger(synckey) || cursors.has(synckey)) break;
          cursors.add(synckey);
        }
      } catch { /* Keep the successfully read books and pages. */ }
      partial++;
    }));
  }
  if (partial) warnings.push(`微信读书的部分划线、想法或书评未能完整读取，可稍后重试。`);
  if (ignored) warnings.push(`微信读书有 ${ignored} 条记录的书籍或正文无法确认，或已超出导入上限。`);
  records.sort((a, b) => b.date.localeCompare(a.date) || a.externalId.localeCompare(b.externalId));
  return { records, warnings };
}

export async function queryWereadBook(apiKey, externalId, send = fetch) {
  const bookId = /^book:([a-zA-Z0-9_-]{1,100})$/.exec(externalId)?.[1];
  if (!bookId) return {};
  const data = await wereadRequest(apiKey, '/book/info', { bookId }, send, 7000);
  const info = data?.bookInfo ?? data?.book ?? data;
  check(info && (!info.bookId || String(info.bookId) === bookId), '微信读书返回了不同书籍的信息', 502);
  return wereadBookMetadata(info);
}

export function wereadBookMetadata(info) {
  const publisher = clean(info.publisher, 250);
  const published = scalar(info.publishTime);
  const translator = clean(info.translator, 250);
  return { title: clean(info.title, 150), creator: clean(info.author, 2000), isbn: normalizeIsbn(scalar(info.isbn)) || '', coverUrl: importCoverUrl(info.cover), summary: clean(info.intro, 161),
    publisher, published, translator,
    source: wereadUrl(info.readerLink) || wereadUrl(info.deepLink),
    details: [publisher, published, translator && `${translator} 译`].filter(Boolean).join(' · ').slice(0, 2000) };
}
