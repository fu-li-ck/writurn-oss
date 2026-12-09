export const IMPORT_TARGETS = Object.freeze({
  book: { type: 'liucang-books/book', name: '书籍', people: 'author', details: 'edition', douban: 'book.douban.com' },
  film: { type: 'liucang-films/film', name: '电影', people: 'director', details: 'cut', douban: 'movie.douban.com' },
  music: { type: 'liucang-music/music', name: '音乐', people: 'artist', details: 'release', douban: 'music.douban.com' },
});
export const IMPORT_LIMIT = 2000;
export const DOUBAN_STATUS_LABELS = {
  book: { done: '读过', active: '在读', queued: '想读' },
  film: { done: '看过', active: '在看', queued: '想看' },
  music: { done: '听过', active: '在听', queued: '想听' },
};

const keyOf = value => String(value ?? '').trim().toLowerCase().replace(/[\s_/-]/g, '');
const mediaTypes = new Map(Object.entries({ book: 'book', books: 'book', 书籍: 'book', 图书: 'book', movie: 'film', movies: 'film', film: 'film', films: 'film', 电影: 'film', 影视: 'film', music: 'music', albums: 'music', 音乐: 'music', 唱片: 'music' }));
const importStates = new Map(Object.entries({ collect: 'done', done: 'done', read: 'done', watched: 'done', listened: 'done', 读过: 'done', 已读: 'done', 看过: 'done', 已看: 'done', 听过: 'done', 已听: 'done', 已完成: 'done', wish: 'queued', queued: 'queued', watchlist: 'queued', 想读: 'queued', 想看: 'queued', 想听: 'queued', do: 'active', active: 'active', reading: 'active', watching: 'active', 在读: 'active', 在看: 'active', 在听: 'active' }));
const kindOf = value => mediaTypes.get(keyOf(value));
export const stateOf = value => importStates.get(keyOf(value));
const containers = new Set(['items', 'records', 'results', 'entries', 'data', '书影音', '收藏记录']);

export function doubanSubject(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const kind = Object.keys(IMPORT_TARGETS).find(key => IMPORT_TARGETS[key].douban === url.hostname);
    const match = /^\/subject\/(\d+)(?:\/|$)/.exec(url.pathname);
    if (kind && match) return { kind, id: match[1], url: `https://${url.hostname}/subject/${match[1]}/` };
  } catch { /* A row may not contain a subject URL. */ }
  return null;
}

const aliases = {
  title: ['title', 'name', 'chinese title', '标题', '名称', '书名', '片名', '专辑名', '条目名称'],
  link: ['url', 'uri', 'douban url', 'subject url', 'link', 'source', '链接', '豆瓣链接', '条目链接'],
  id: ['externalId', 'subjectId', 'doubanId', 'id', '豆瓣ID'],
  kind: ['type', 'kind', 'media type', '类别', '类型', '条目类型'],
  status: ['status', 'mark type', '状态', '收藏状态', '标记状态'],
  date: ['date', 'date marked', 'mark date', 'marked at', 'watched date', 'collect date', '标记日期', '收藏日期', '日期', '标记时间'],
  note: ['comment', 'short comment', 'review', 'note', '短评', '评论', '我的短评'],
  creator: ['creator', 'author', 'director', 'artist', '作者', '导演', '音乐人', '表演者'],
  information: ['edition', 'publisher', 'publication info', 'subtitle', 'info', 'intro', 'details', '详情', '出版信息', '出版社', '条目信息', '出版/发行信息'],
  year: ['year', 'release year', '上映年份', '发行年份', '年份'],
  isbn: ['isbn', 'isbn13', 'ISBN号'],
  rating: ['my rating', 'rating value', '个人评分', '我的评分', 'rating', '评分', '星级'],
  tags: ['tags', '标签', '我的标签'],
  cover: ['cover', 'coverUrl', '封面'],
};

function normalizeDouban(row, kind, fallback) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const data = new Map(Object.entries(row).map(([key, value]) => [keyOf(key), value]));
  const value = key => aliases[key].map(alias => data.get(keyOf(alias))).find(entry => entry !== undefined && entry !== null && entry !== '');
  const subject = doubanSubject(value('link'));
  const rowKind = kindOf(value('kind'));
  if ((subject && subject.kind !== kind) || (rowKind && rowKind !== kind)) return null;
  const title = value('title');
  if (typeof title !== 'string' || !title.trim()) return null;
  return { title, externalId: subject?.id ?? value('id'), source: subject?.url, status: stateOf(value('status')) || fallback,
    date: value('date'), note: value('note'), creator: Array.isArray(value('creator')) ? value('creator').join('、') : value('creator'),
    details: value('information'), year: value('year'), isbn: value('isbn'), rating: value('rating'), tags: value('tags'), coverUrl: value('cover') };
}

export function doubanBookPublication(value) {
  const parts = (value || '').split(/\s+\/\s+/).map(part => part.trim());
  if (parts.length < 2) return { details: value };
  const creator = parts.shift();
  if (/(?:元|[Uu][Ss][Dd]|[Cc][Nn][Yy]|^\d+(?:\.\d+)?$)/.test(parts.at(-1))) parts.pop();
  return { creator, details: parts.join(' · ') };
}

export function doubanListMetadata(kind, details) {
  if (kind === 'book') return doubanBookPublication(details);
  const parts = details.split(/\s+\/\s+/);
  const date = parts[kind === 'film' ? 0 : 1];
  const year = /^\d{4}(?:$|[-(（])/.test(date || '') ? Number(date.slice(0, 4)) : undefined;
  return { details, year, creator: kind === 'music' && year ? parts[0] : undefined };
}

export function doubanRecords(data, kind, fallback) {
  const records = [];
  let ignored = 0;
  function visit(value, status, depth) {
    if (!value || typeof value !== 'object' || depth > 7) return;
    if (Array.isArray(value)) {
      for (const row of value) visit(row, status, depth + 1);
      return;
    }
    const nested = Object.entries(value).filter(([key, entry]) => entry && typeof entry === 'object' && (containers.has(key) || kindOf(key) || stateOf(key)));
    if (nested.length) {
      for (const [key, entry] of nested) if (!kindOf(key) || kindOf(key) === kind) visit(entry, stateOf(key) || status, depth + 1);
      return;
    }
    const record = normalizeDouban(value, kind, status);
    if (record) records.push(record);
    else ignored++;
  }
  visit(data, fallback, 0);
  return { records, ignored };
}

export function doubanListAddress(value, kind, base, allowMine = false) {
  const host = Object.hasOwn(IMPORT_TARGETS, kind) ? IMPORT_TARGETS[kind].douban : '';
  if (typeof value !== 'string' || !value || value.length > 2048 || !host) return null;
  try {
    const url = new URL(value, base ?? `https://${host}/`);
    const path = /^\/people\/([\w-]{1,64})\/(collect|do|wish)\/?$/.exec(url.pathname);
    const mine = allowMine && ['book', 'film'].includes(kind) && /^\/mine\/?$/.test(url.pathname) &&
      /^(collect|do|wish)$/.test(url.searchParams.get('status') || '');
    if ((!path && !mine) || url.hostname !== host || url.port || url.username || url.password ||
      !['https:', 'http:'].includes(url.protocol)) return null;
    const start = url.searchParams.get('start') ?? '0';
    if (!/^\d{1,7}$/.test(start) || Number(start) > 1_000_000) return null;
    const params = new URLSearchParams();
    if (mine) params.set('status', url.searchParams.get('status'));
    for (const key of ['sort', 'rating', 'mode', 'filter', 'tags_sort']) {
      const value = url.searchParams.get(key);
      if (/^[\w-]{1,24}$/.test(value || '')) params.set(key, value);
    }
    const tag = url.searchParams.get('tag');
    if (tag && tag.length <= 120 && !/[\u0000-\u001f\u007f]/.test(tag)) params.set('tag', tag);
    if (url.searchParams.has('start')) params.set('start', String(Number(start)));
    url.protocol = 'https:';
    url.pathname = url.pathname.replace(/\/$/, '');
    url.search = params.toString();
    url.hash = '';
    return { url, status: stateOf(path?.[2] || params.get('status')), offset: Number(start) };
  } catch { return null; }
}

const listHeading = /(读过|在读|想读|看过|在看|想看|听过|在听|想听)[^()（）]*[（(]\s*([\d,]+)\s*[）)]/;
export const htmlField = (node, selector) => node.querySelector(selector)?.textContent.trim() || '';
export const savedPageAddress = text => /<!--\s*saved from url=\(\d+\)([^\r\n]+?)\s*-->/i.exec(text)?.[1] ||
  /<!--\s*Page saved with SingleFile[\s\S]*?\burl:\s*(https?:\/\/\S+)/i.exec(text)?.[1];

export function doubanHtmlRecords(text, kind, fallback, sourceUrl) {
  const template = document.createElement('template');
  template.innerHTML = text;
  const page = template.content;
  const official = `https://${IMPORT_TARGETS[kind].douban}/`;
  const original = [
    sourceUrl,
    savedPageAddress(text),
    page.querySelector('link[rel~="canonical"]')?.getAttribute('href'),
    page.querySelector('meta[property="og:url"]')?.getAttribute('content'),
    page.querySelector('base[href]')?.getAttribute('href'),
  ].map(value => doubanListAddress(value, kind, undefined, true)).find(Boolean);
  const heading = [htmlField(page, 'h1'), htmlField(page, 'title')].map(title => listHeading.exec(title)).find(Boolean);
  const headingStatus = stateOf(heading?.[1]);
  const headingKind = heading && Object.keys(DOUBAN_STATUS_LABELS).find(key => Object.values(DOUBAN_STATUS_LABELS[key]).includes(heading[1]));
  const group = page.querySelector('.grid-view, .list-view, .interest-list, .subject-list');
  const pagination = [...page.querySelectorAll('.paginator a[href], .paginator link[rel~="next"], link[rel~="next"]')].flatMap(link => {
    const address = doubanListAddress(link.getAttribute('href'), kind, original?.url ?? official, original?.url.pathname === '/mine');
    if (!address || ((original?.status || headingStatus) && address.status !== (original?.status || headingStatus))) return [];
    if (original && original.url.pathname !== '/mine' && address.url.pathname !== original.url.pathname) return [];
    for (const [name, value] of original?.url.searchParams || []) {
      if (name !== 'start' && name !== 'status' && !address.url.searchParams.has(name)) address.url.searchParams.set(name, value);
    }
    return [{ ...address, number: /^\d+$/.test(link.textContent.trim()) ? Number(link.textContent.trim()) : null,
      next: link.relList?.contains('next') || Boolean(link.closest('.next')) }];
  });
  const address = original?.url.pathname === '/mine' ? pagination[0] ?? original : original ?? pagination[0];
  const status = address?.status || headingStatus || fallback;
  const profileLinks = [...page.querySelectorAll('#db-usr-profile a[href], #book a[href], #movie a[href], #music a[href], h2 a[href]')]
    .map(link => doubanListAddress(link.getAttribute('href'), kind)).filter(Boolean);
  const lists = [...new Map(profileLinks.map(entry => [entry.status, { status: entry.status, url: entry.url.href }])).values()];
  if ((headingKind && headingKind !== kind) || (!group && !address && !headingStatus)) {
    return { records: [], ignored: 0, page: { issue: lists.length ? 'profile' : 'unknown', lists } };
  }
  const subjectOf = link => {
    const href = link.getAttribute('href');
    if (!href) return null;
    try {
      const url = new URL(href, official);
      return /^\/subject\/\d+\/?$/.test(url.pathname) ? doubanSubject(url.href) : null;
    } catch { return null; }
  };
  const root = page.querySelector('#content > .grid-16-8 .article, #content .article') ?? page;
  const scope = '.grid-view, .list-view, .interest-list, .subject-list';
  const cards = [...(group ? page.querySelectorAll(`:is(${scope}) :is(.item, .subject-item)`) : root.querySelectorAll('.item, .subject-item'))];
  let ignored = 0;
  const rows = cards.flatMap(entry => {
    const links = [...entry.querySelectorAll('a[href]')].flatMap(link => {
      if (link.closest('.item, .subject-item') !== entry) return [];
      const subject = subjectOf(link);
      if (subject?.kind !== kind) return [];
      const title = [htmlField(link, 'em'), link.getAttribute('title'), link.textContent.trim(), link.querySelector('img')?.getAttribute('alt')]
        .find(value => value?.trim());
      return [{ link, subject, title }];
    });
    const chosen = links.find(item => item.title && item.link.closest('h2, h3, .title')) || links.find(item => item.title);
    if (!chosen) { if (links.length || !entry.querySelector('.item, .subject-item')) ignored++; return []; }
    const stars = [...entry.querySelectorAll('[class]')].map(element => /(?:^|\s)rating([1-5])-t(?:\s|$)/.exec(element.getAttribute('class'))?.[1]).find(Boolean);
    const info = htmlField(entry, '.pub') || htmlField(entry, '.intro');
    const publishing = doubanListMetadata(kind, info);
    const img = links.find(item => item.subject.id === chosen.subject.id && item.link.querySelector('img'))?.link.querySelector('img');
    const cover = ['data-original', 'data-src', 'src'].map(name => img?.getAttribute(name)).find(value => /^(?:https?:)?\/\//i.test(value || ''));
    const shortNote = entry.querySelector('.short-note');
    const comment = htmlField(entry, '.comment') || htmlField(entry, '.short-note .comment-item') ||
      (shortNote && !shortNote.querySelector('.date, .tags') ? shortNote.textContent.trim() : '');
    return [{ title: chosen.title.replace(/\s+/g, ' ').trim(), url: chosen.subject.url, publisher: publishing.details, author: publishing.creator,
      year: publishing.year, date: htmlField(entry, '.date') || htmlField(entry, '.grid-date'), cover: cover?.startsWith('//') ? `https:${cover}` : cover,
      comment, tags: htmlField(entry, '.tags').replace(/^标签[:：]\s*/, ''), rating: stars }];
  });
  const records = doubanRecords(rows, kind, status);
  const total = heading ? Number(heading[2].replaceAll(',', '')) : null;
  const number = Number(htmlField(page, '.paginator .thispage')) || (original && !Number(original.url.searchParams.get('start')) ? 1 : null);
  const params = address?.url.searchParams;
  const tag = params?.get('tag') || '';
  const rating = params?.get('rating') || 'all';
  const filter = params?.get('filter') || 'all';
  const key = address ? JSON.stringify([address.url.origin, address.url.pathname, tag, rating, filter]) : '';
  return { records: records.records, ignored: ignored + records.ignored, page: {
    issue: cards.length || total === 0 ? '' : 'unknown', status, total, number, key,
    mode: params?.get('mode') || pagination[0]?.url.searchParams.get('mode') || (group?.classList.contains('list-view') ? 'list' : 'grid'),
    sort: params?.get('sort') || 'time', filtered: Boolean(tag || rating !== 'all' || filter !== 'all'),
    nextUrl: (pagination.find(entry => entry.next) || (number && pagination.find(entry => entry.number === number + 1)))?.url.href || '',
    firstUrl: number > 1 ? pagination.find(entry => entry.number === 1)?.url.href || '' : '',
  } };
}

