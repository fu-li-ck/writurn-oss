import { documentDestination, documentLinks, escapeHtml as esc, MARKDOWN, renderDocument } from './document-format.js';
import { IMPORT_TARGETS } from './import-files.js';
import { catalogForType, conciseBookTitle } from './catalog-contract.js';
import { COLLECTION_TYPE, groupByField } from './plugin-platform.js';
import { ALL_SHELF, itemShelf } from './preferences.js';
import { EXPORT_ART } from './export-entry.js';

export { EXPORT_PATH, LEGACY_EXPORT_PATH, EXPORT_PLUGIN, EXPORT_ART } from './export-entry.js';
export const RANKING_PHONE_WIDTH = 390;
export const RANKING_PHONE_HEIGHT = 520;
export const POSTER_SIZES = {
  portrait: { label: '3∶4 竖版', width: RANKING_PHONE_WIDTH * 3, height: RANKING_PHONE_HEIGHT * 3 },
  square: { label: '1∶1 方形', width: 1440, height: 1440 },
  landscape: { label: '16∶9 横版', width: 1920, height: 1080 },
  story: { label: '9∶16 竖版', width: 1080, height: 1920 },
};
export const POSTER_PARTS = { heading: '标题区', board: '榜单区', footer: '页脚' };
export function posterGeometry(poster = POSTER_SIZES.portrait) {
  const { width, height } = poster;
  const scale = Math.min(width, height) / RANKING_PHONE_WIDTH;
  return { width, height, scale, cssWidth: width / scale, cssHeight: height / scale };
}
function posterPart(draft, part, style = '') {
  if (!draft.image) return '';
  const box = draft.poster?.boxes?.[part];
  const placement = box ? `--poster-x:${box.x}%;--poster-y:${box.y}%;--poster-w:${box.width}%;--poster-h:${box.height}%;` : '';
  return ` data-poster-part="${part}"${placement || style ? ` style="${placement}${style}"` : ''}`;
}
export const BOOK_TYPE = IMPORT_TARGETS.book.type;
export const BOOK_SCOPE = `type:${BOOK_TYPE}`;
const FILM_SCOPE = `type:${IMPORT_TARGETS.film.type}`;
export const TIERS = [['s', '夯'], ['a', '顶级'], ['b', '人上人'], ['c', 'NPC'], ['d', '拉'], ['', '未评级']];
export const RANK_POSITIONS = TIERS.flatMap(([id, name], index) => {
  const next = TIERS[index + 1];
  const band = { id, name, index };
  if (!id || !next?.[0]) return [band];
  const [lower, lowerName] = next;
  return [band, { id: `${id}-${lower}`, name: `${name} / ${lowerName}`, between: [id, lower] }];
});
export const EXPORT_TEMPLATES = { annual: '年度阅读报告', ranking: '从夯到拉' };
export const EXPORT_PALETTES = { ink: '松墨', plum: '胭脂', dusk: '暮蓝' };

const reading = { title: '年度阅读报告', masthead: '留藏阅读年鉴', english: 'READING ALMANAC', date: '读完日期', month: '读完的月份', index: '阅读书目', unit: '本', art: EXPORT_ART };
const viewing = { title: '年度观影报告', masthead: '留藏观影年鉴', english: 'FILM ALMANAC', date: '观影日期', month: '观影月份', index: '观影片目', unit: '部', art: '/assets/editorial.webp' };
const collections = { title: '年度收藏报告', masthead: '留藏收藏年鉴', english: 'COLLECTION ALMANAC', date: '记录日期', month: '收藏记录月份', index: '入选收藏', unit: '条', art: '/assets/editorial.webp' };
export function exportProfile(scope) {
  if (scope === BOOK_SCOPE || scope === 'category:书籍') return reading;
  if (scope === FILM_SCOPE || scope === 'category:电影') return viewing;
  return collections;
}

const essayType = 'liucang-essays/essay';
const isBook = item => item?.type === BOOK_TYPE || (item?.type === '' && item.category === '书籍');
export function exportDate(item, scope, year = '') {
  const profile = exportProfile(scope);
  const dates = profile === viewing ? item.exportViewingDates ?? [item.fields.watched] :
    [profile === reading ? item.fields.finished : item.recorded];
  return dates.find(date => /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date) && (!year || date.slice(0, 4) === year)) || '';
}
export const exportYear = (item, scope) => exportDate(item, scope).slice(0, 4);
export const exportYears = (item, scope) => (exportProfile(scope) === viewing && item.exportViewingDates?.length
  ? [...new Set(item.exportViewingDates.map(date => date.slice(0, 4)))] : [exportYear(item, scope)]).filter(Boolean);
export function itemsForExport(library, scope) {
  return library.items.filter(item => scope === ALL_SHELF || itemShelf(item) === scope || (scope === BOOK_SCOPE && isBook(item)))
    .sort((a, b) => exportDate(b, scope).localeCompare(exportDate(a, scope)) || a.title.localeCompare(b.title, 'zh-CN') || a.id.localeCompare(b.id));
}
export const reportTitle = draft => draft.title.trim() || (draft.annualView === 'issue' ? '专题选刊' : draft.template === 'annual' ? exportProfile(draft.scope).title : EXPORT_TEMPLATES.ranking);
export const itemUrl = (origin, id) => `${origin}/items/${id}`;
function localCitation(href, origin) {
  const absolute = new URL(href, origin);
  return absolute.origin === origin ? documentDestination(absolute.pathname)?.id : undefined;
}

export function readingLibrary({ items, bookGroups, editionGroups }, { links, origins, catalogRefs, readingWritings, readingLinks, filmViewings = [] }, registry) {
  const byId = new Map(items.filter(item => !item.demo).map(item => [item.id, item]));
  const readings = new Map(readingWritings.map(item => [item.id, item]));
  const groups = bookGroups.flatMap(group => byId.has(group.id) ? [{ ...group, item: byId.get(group.id), key: `saved:${group.id}`, kind: 'saved', title: byId.get(group.id).title }] : []);
  const groupIds = new Set(groups.map(group => group.id));
  const viewingsByFilm = Map.groupBy(filmViewings, entry => entry.item);
  const entries = [...byId.values()].filter(item => !groupIds.has(item.id)).map(item => {
    const type = registry?.get(COLLECTION_TYPE, item.type, true);
    const creator = catalogForType(type)?.fields.creator ?? Object.values(IMPORT_TARGETS).find(target => target.type === item.type)?.people;
    const field = type?.fields.find(field => field.kind === 'select' && field.role === 'ranking');
    const rank = item.fields[field?.id ?? 'rating'];
    const tier = TIERS.some(([id]) => id === rank) ? rank :
      TIERS.find(([id, label]) => id && field?.options.find(option => option.id === rank)?.name === label)?.[0] ?? '';
    const viewingDates = item.type === IMPORT_TARGETS.film.type
      ? [...new Set([item.fields.watched, ...(viewingsByFilm.get(item.id) ?? []).map(entry => entry.date)].filter(Boolean))].sort().reverse()
      : [];
    return { ...item, ...(item.type === BOOK_TYPE ? { title: conciseBookTitle(item.title).title } : {}), exportCreator: item.fields[creator] ?? '', exportTier: tier, ...(viewingDates.length ? { exportViewingDates: viewingDates } : {}) };
  });
  const readingsByBook = Map.groupBy(readingLinks, link => link.book);
  const readingKinds = new Map(origins.filter(origin => origin.kind === 'book-writing')
    .map(origin => [origin.item, origin.readingContext?.kind || 'imported']));
  const linkedEssays = new Map();
  for (const { source, target } of links) {
    if (byId.has(source) && byId.get(source).type !== essayType && byId.get(target)?.type === essayType) {
      if (!linkedEssays.has(source)) linkedEssays.set(source, new Set());
      linkedEssays.get(source).add(target);
    }
    if (byId.has(target) && byId.get(target).type !== essayType && byId.get(source)?.type === essayType) {
      if (!linkedEssays.has(target)) linkedEssays.set(target, new Set());
      linkedEssays.get(target).add(source);
    }
  }
  for (const [id, writing] of readings) byId.set(id, writing);
  const writings = new Map(entries.map(item => {
    const related = new Map([...(linkedEssays.get(item.id) ?? [])].map(id => [id, { id, kind: 'linked' }]));
    for (const { writing } of readingsByBook.get(item.id) ?? []) {
      if (readings.has(writing)) related.set(writing, { id: writing, kind: readingKinds.get(writing) });
    }
    return [item.id, [...related.values()].sort((a, b) => byId.get(b.id).recorded.localeCompare(byId.get(a.id).recorded))];
  }));
  return { byId, items: entries, groups, editionGroups, links, origins, catalogRefs, writings, filmViewings };
}

export function exportGroups(library, items, view, statusLabels) {
  const tags = new Map();
  for (const item of items) {
    for (const tag of new Set(item.tags)) {
      if (!tags.has(tag)) tags.set(tag, []);
      tags.get(tag).push(item.id);
    }
  }
  let viewGroups = [];
  if (view?.field) viewGroups = groupByField(items.filter(item => !view.type || item.type === view.type), view.field);
  if (view?.key === 'status') viewGroups = [...Map.groupBy(items, item => item.status)].map(([id, items]) => ({ id, name: statusLabels[id] ?? id, items }));
  if (view?.key === 'category') viewGroups = [...Map.groupBy(items, itemShelf)].map(([id, items]) => ({ id, name: items[0].category, items }));
  return [
    ...library.groups,
    ...[...tags].sort(([a], [b]) => a.localeCompare(b, 'zh-CN')).map(([title, members]) => ({ key: `tag:${title}`, kind: 'tag', title, members })),
    ...viewGroups.map((group, index) => ({ key: `view:${view.key}:${group.id ?? index}`, kind: 'view', title: group.name, members: group.items.map(item => item.id) })),
  ];
}

export function readingChapters(library, books, draft) {
  const mode = draft.grouping;
  if (mode === 'shelf' || mode === 'imported') {
    const selected = new Map(books.map(book => [book.id, book]));
    const assigned = new Set();
    const sources = mode === 'imported' ? [...draft.imported.values()] : library.groups;
    const groups = sources.map(group => {
      const members = group.members.map(id => selected.get(id)).filter(Boolean);
      members.forEach(book => assigned.add(book.id));
      return { title: group.title, id: group.id, books: members };
    }).filter(group => group.books.length);
    const loose = books.filter(book => !assigned.has(book.id));
    if (loose.length) groups.push({ title: '未分组', books: loose });
    return groups;
  }
  const labels = book => mode === 'tag' ? (book.tags.length ? book.tags : ['未标记']) :
    [exportDate(book, draft.scope, draft.year).slice(0, 7)];
  const buckets = new Map();
  for (const book of books) {
    for (const label of new Set(labels(book))) {
      if (!buckets.has(label)) buckets.set(label, []);
      buckets.get(label).push(book);
    }
  }
  return [...buckets].map(([label, members]) => ({
    title: mode === 'month' ? (label ? `${label.slice(0, 4)} 年 ${Number(label.slice(5))} 月` : `未记录${exportProfile(draft.scope).date}`) : label,
    books: members,
  }));
}

export function rankOf(book, draft) {
  const rank = draft.ranks.get(book.id) ?? book.exportTier ?? book.fields.rating;
  return RANK_POSITIONS.some(position => position.id === rank) ? rank : '';
}

function rankedTiers(books, draft) {
  const groups = Map.groupBy(books, book => rankOf(book, draft));
  for (const [tier, entries] of groups) {
    const positions = new Map((draft.order?.get(tier) ?? []).map((id, position) => [id, position]));
    if (positions.size) entries.sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity));
  }
  return groups;
}

export function moveRankedItem(books, draft, id, tier, anchor, after = false) {
  const book = books.find(entry => entry.id === id);
  if (!book || anchor === id || !RANK_POSITIONS.some(position => position.id === tier)) return false;
  const previous = rankOf(book, draft);
  const buckets = rankedTiers(books, draft);
  const rows = (buckets.get(tier) ?? []).map(entry => entry.id);
  const next = rows.filter(entry => entry !== id);
  const index = next.indexOf(anchor);
  next.splice(index < 0 ? next.length : index + Number(after), 0, id);
  if (previous === tier && next.every((entry, position) => entry === rows[position])) return false;
  if (previous !== tier) {
    draft.ranks.set(id, tier);
    if (draft.order.has(previous)) draft.order.set(previous, draft.order.get(previous).filter(entry => entry !== id));
  }
  draft.order.set(tier, next);
  return true;
}

export function rankingPosterBooks(books, draft) {
  return [...rankedTiers(books, draft).values()].flat();
}

function shortTitle(title, limit) {
  const chars = [...title];
  return chars.length > limit ? chars.slice(0, limit).join('') + '…' : title;
}

export function bookData(library, books, draft, origin) {
  const bookScope = exportProfile(draft.scope) === reading;
  const selected = new Set(books.map(book => book.id));
  const ranked = draft.template === 'ranking' ? rankedTiers(books, draft) : null;
  const placement = ranked && RANK_POSITIONS.filter(({ between, id }) => between && ranked.has(id));
  const onLine = new Set(placement ? placement.map(({ id }) => id) : []);
  const ids = new Set(selected);
  const bookGroups = library.groups.filter(group => group.members.some(id => selected.has(id)));
  const filmViewings = (library.filmViewings ?? []).filter(entry => selected.has(entry.item));
  const editionGroups = library.editionGroups.filter(group => group.members.some(id => selected.has(id)));
  const writings = books.flatMap(book => (library.writings.get(book.id) ?? []).map(writing => ({ [bookScope ? 'book' : 'collection']: book.id, ...writing })));
  for (const entry of [...bookGroups, ...writings]) ids.add(entry.id);
  const collection = [...ids].map(id => {
    const { demo, ...item } = library.byId.get(id);
    return { ...item, url: itemUrl(origin, id) };
  });
  const related = new Set([...bookGroups, ...editionGroups].flatMap(group => group.members));
  for (const link of documentLinks(draft.summary, MARKDOWN)) {
    const id = localCitation(link.url, origin);
    if (id) related.add(id);
  }
  const links = library.links.filter(link => ids.has(link.source) || ids.has(link.target));
  links.forEach(link => { related.add(link.source); related.add(link.target); });
  const referenceItems = [...related].filter(id => !ids.has(id) && library.byId.has(id)).map(id => {
    const { title, type, visibility } = library.byId.get(id);
    return { id, title, type, visibility, url: itemUrl(origin, id) };
  });
  return {
    format: bookScope ? 'liucang-book-export' : 'liucang-collection-export', version: 1, exportedAt: new Date().toISOString(), origin,
    presentation: {
      template: draft.template, scope: draft.scope, year: draft.year || null, grouping: draft.grouping, palette: draft.palette,
      title: reportTitle(draft), summary: draft.summary, highlight: selected.has(draft.highlight) ? draft.highlight : null,
      collectionLinks: draft.links, tiers: TIERS.map(([id, name]) => ({ id, name })),
      ranks: Object.fromEntries(books.map(book => [book.id, rankOf(book, draft)]).filter(([, rank]) => !onLine.has(rank))),
      ...(ranked ? {
        order: Object.fromEntries([...ranked].filter(([tier]) => !onLine.has(tier)).map(([tier, entries]) => [tier, entries.map(item => item.id)])),
        ...(placement.length ? { boundaries: placement.map(({ id, between: [above, below] }) => ({ above, below, items: ranked.get(id).map(item => item.id) })) } : {}),
        ...(draft.poster ? { poster: { width: draft.poster.width, height: draft.poster.height, coverScale: draft.poster.coverScale, boxes: draft.poster.boxes } } : {}),
      } : {}),
      importedGroups: [...draft.imported.values()].map(({ key, title, kind, members }) => ({ key, title, kind, members: members.filter(id => selected.has(id)) })),
    },
    ...(bookScope ? { books: [...selected] } : { collections: [...selected] }), items: collection, referenceItems, writings,
    bookGroups: bookGroups.map(({ id, members }) => ({ id, members })), editionGroups, links,
    ...(filmViewings.length ? { filmViewings } : {}),
    origins: library.origins.filter(entry => ids.has(entry.item)),
    catalogRefs: library.catalogRefs.filter(entry => ids.has(entry.item)),
  };
}

const serifCover = (book, assets) => {
  const url = assets.get(book.cover);
  const tint = (book.title.codePointAt(0) ?? 0) % 4;
  return `<span class="reading-jacket" data-tint="${tint}"><span class="reading-jacket-title" aria-hidden="true">${esc(book.title)}</span>${url ? `<img src="${esc(url)}" alt=""${url.startsWith('data:') ? '' : ' loading="lazy"'}>` : ''}</span>`;
};

const linked = (label, id, draft, origin) => draft.links ?
  `<a href="${esc(itemUrl(origin, id))}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : esc(label);

function writingLinks(book, library, draft, origin) {
  if (!draft.links) return '';
  const entries = (library.writings.get(book.id) ?? []).filter(entry => ['review', 'linked'].includes(entry.kind));
  const own = book.body.trim() ? `<li>${linked(isBook(book) ? '书内笔记 ↗' : '收藏正文 ↗', book.id, draft, origin)}</li>` : '';
  const reviews = entries.map(({ id }) => `<li>${linked(`${library.byId.get(id).title} ↗`, id, draft, origin)}</li>`).join('');
  return own || reviews ? `<ul class="reading-related" aria-label="相关正文">${own}${reviews}</ul>` : '';
}

function bookCard(book, library, draft, origin, assets, onLine = false) {
  const heading = draft.template === 'annual' ? 'h4' : 'h3';
  const label = draft.image ? shortTitle(book.title, 6) : book.title;
  const jacket = serifCover(book, assets);
  return `<li class="reading-book"${draft.image || onLine ? ` title="${esc(book.title)}"` : ''}${draft.editing ? ` data-rank-card="${esc(book.id)}"` : ''}>
    ${draft.editing ? `<button type="button" class="ranking-grip" aria-label="移动 ${esc(book.title)}" aria-pressed="false">${jacket}</button>` : jacket}
    <div class="reading-book-text"><${heading}>${linked(label, book.id, draft, origin)}</${heading}>
      ${!draft.image && !onLine && book.exportCreator ? `<p>${esc(book.exportCreator)}</p>` : ''}
      ${onLine ? '' : writingLinks(book, library, draft, origin)}
    </div></li>`;
}

function readingSummary(draft, origin, library) {
  const source = draft.summary.trim();
  if (!source) return '';
  const fragment = document.createElement('template');
  fragment.innerHTML = renderDocument(source, MARKDOWN);
  for (const anchor of fragment.content.querySelectorAll('a')) {
    const href = anchor.getAttribute('href');
    const id = localCitation(href, origin);
    if (id && (!draft.links || !library.byId.has(id))) {
      anchor.replaceWith(document.createTextNode(anchor.textContent));
    } else if (id) {
      anchor.href = itemUrl(origin, id);
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.removeAttribute('data-body-item');
    }
  }
  return `<div class="reading-prose">${fragment.innerHTML}</div>`;
}

function annual(library, books, draft, origin, assets) {
  const profile = exportProfile(draft.scope);
  const chapters = readingChapters(library, books, draft);
  const months = Array.from({ length: 12 }, () => 0);
  for (const book of books) {
    const month = Number(exportDate(book, draft.scope, draft.year).slice(5, 7));
    if (month) months[month - 1]++;
  }
  const peak = Math.max(1, ...months);
  const activeMonths = months.filter(Boolean).length;
  const artwork = assets.get(profile.art);
  const summary = readingSummary(draft, origin, library);
  const highlight = books.find(book => book.id === draft.highlight);
  const year = draft.year || '历年';
  return `<header class="reading-cover">
    <div class="reading-cover-type"><div class="reading-masthead"><span>${profile.masthead}</span><span>${profile.english}</span></div>
      <div class="reading-cover-title"><span class="reading-year">${esc(year)}</span><h1>${esc(reportTitle(draft))}</h1></div>
      <div class="reading-cover-foot"><span>${draft.year ? `按${profile.date}收录` : '跨年收藏'}</span><span aria-hidden="true">✳</span></div>
    </div>
    <figure class="reading-cover-art">${artwork ? `<img src="${esc(artwork)}" alt="">` : ''}</figure>
  </header>
  <section class="reading-metrics" aria-label="年鉴概览"><div><strong>${books.length}</strong><span>收藏记录</span></div>
    <div><strong>${draft.year ? activeMonths : months.reduce((total, count) => total + count, 0)}</strong><span>${draft.year ? '有记录的月份' : `有${profile.date}`}</span></div>
    <div><strong>${chapters.length}</strong><span>收藏分组</span></div></section>
  ${summary || highlight ? `<section class="reading-section reading-letter">
    ${summary ? `<div><h2>${profile === reading ? '阅读手记' : '手记'}</h2>${summary}</div>` : ''}
    ${highlight ? `<div class="reading-feature"><h2>重点推荐</h2>${serifCover(highlight, assets)}<h3>${linked(highlight.title, highlight.id, draft, origin)}</h3>
      ${highlight.exportCreator ? `<p>${esc(highlight.exportCreator)}</p>` : ''}</div>` : ''}
  </section>` : ''}
  ${draft.year && activeMonths ? `<section class="reading-section reading-calendar"><h2>${profile.month}</h2>
    <ol>${months.map((count, index) => `<li><span class="reading-bar" style="--height:${count / peak * 100}%"></span><span>${index + 1}月</span><strong>${count}</strong></li>`).join('')}</ol></section>` : ''}
  <section class="reading-section reading-library"><h2>${profile.index}</h2>
    ${chapters.length ? chapters.map((chapter, index) => `<section class="reading-chapter"><header>
      <span class="reading-chapter-no" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
      <h3>${chapter.id ? linked(chapter.title, chapter.id, draft, origin) : esc(chapter.title)}</h3><span>${chapter.books.length} ${profile.unit}</span>
      </header><ul class="reading-book-grid">${chapter.books.map(book => bookCard(book, library, draft, origin, assets)).join('')}</ul></section>`).join('') :
      '<p class="reading-empty">这个范围内还没有选中的收藏。</p>'}
  </section>`;
}

function ranking(library, books, draft, origin, assets) {
  const profile = exportProfile(draft.scope);
  const summary = draft.image ? '' : readingSummary(draft, origin, library);
  const title = reportTitle(draft);
  const byTier = rankedTiers(books, draft);
  const positions = RANK_POSITIONS.filter(({ id, between }) => draft.editing || byTier.has(id) || (id && !between));
  const columnsFor=position=>position.between ? Math.max(1,(byTier.get(position.id) || []).length) : 6;
  const rowsFor=position=>Math.max(1,Math.ceil((byTier.get(position.id) || []).length/columnsFor(position)));
  const tracks = positions.map(position => `minmax(0, ${position.between ? 1.25 : byTier.has(position.id) ? rowsFor(position) : .6}fr)`).join(' ');
  return `<header class="reading-ranking-header"${posterPart(draft, 'heading')}>
    <div class="reading-masthead"><span>留藏收藏榜单</span><span>COLLECTION TIER LIST</span></div>
    <h1>${esc(draft.image ? shortTitle(title, 26) : title)}</h1>
    <p class="reading-ranking-count">${esc(draft.year ? `${draft.year} 年` : '全部年份')} <span>／</span> ${books.length} ${profile.unit}</p>
    ${summary || ''}
  </header><div class="reading-tiers"${posterPart(draft, 'board', `--poster-tracks:${tracks}`)}>${positions.map(position => {
    const { id, name, between, index } = position;
    const entries = byTier.get(id) ?? [];
    const displayed = entries;
    const gridStyle=draft.image ? `--poster-columns:${columnsFor(position)};--poster-rows:${rowsFor(position)};` : '';
    const drop = draft.editing ? ` data-rank-drop="${id}"` : '';
    const cards = displayed.length ? `<ul class="reading-book-grid">${displayed.map(book => bookCard(book, library, draft, origin, assets, Boolean(between))).join('')}
      </ul>` : '';
    if (between) {
      const lineName = `${name.replace(' / ', '与')}的分界线`;
      return `<section class="reading-boundary${cards ? ' reading-boundary--filled' : ''}" data-between="${id}" aria-label="${lineName}"${drop}
        style="${gridStyle}--boundary-top:var(--tier-${between[0]});--boundary-bottom:var(--tier-${between[1]})">
        <span class="reading-boundary-top" aria-hidden="true"></span><span class="reading-boundary-bottom" aria-hidden="true"></span>
        <span class="reading-divider-rule" aria-hidden="true"></span>
        ${draft.editing ? `<button type="button" class="ranking-tier-target ranking-boundary-target" aria-label="放到${lineName}">＋</button>` : ''}${cards}
      </section>`;
    }
    return `<section class="reading-tier" data-tier="${id || 'unranked'}"${drop} style="${gridStyle}"><header>
      <span class="reading-tier-letter" aria-hidden="true">${id ? String(index + 1).padStart(2, '0') : '—'}</span>
      <h2>${draft.editing ? `<button type="button" class="ranking-tier-target" aria-label="放到${name}末尾">${name}</button>` : name}</h2>
      <span>${entries.length} ${profile.unit}</span>
    </header>${cards || `<p class="reading-empty">${draft.editing ? '拖到这里' : '—'}</p>`}</section>`;
  }).join('')}</div>`;
}

export function renderBookExport(library, books, draft, origin, assets) {
  const markup = draft.template === 'ranking' ? ranking : annual;
  const style = draft.image ? ` style="--phone-height:${posterGeometry(draft.poster).cssHeight}px;--poster-cover-scale:${(draft.poster?.coverScale ?? 100) / 100}"` : '';
  const manual = draft.image && draft.poster?.boxes ? ' reading-export--manual' : '';
  return `<article class="reading-export reading-export--${draft.template}${draft.image ? ' reading-export--image' : ''}${manual}${draft.editing ? ' reading-export--edit' : ''}" data-palette="${draft.palette}"${style}>
    ${markup(library, books, draft, origin, assets)}
    <footer class="reading-colophon"${posterPart(draft, 'footer')}><span>留藏</span><span>LIUCANG · ${draft.template === 'ranking' ? 'COLLECTION RANKING' : exportProfile(draft.scope).english}</span></footer>
  </article>`;
}

export function standaloneBookExport(markup, title, stylesheet) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'">
    <title>${esc(title)} · 留藏</title><style>${stylesheet}</style></head>
    <body class="reading-export-file">${markup}</body></html>`;
}
