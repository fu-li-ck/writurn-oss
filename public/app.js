// A missing icon on an older still-running server must not block the app shell.
const [{ brandMark }, writingLayout] = await Promise.all([
  import('./brand.js').catch(() => ({ brandMark: size => icon('book', size) })),
  import('./writing-layout.js').catch(() => ({})),
]);
import { EXPORT_ART, EXPORT_PATH, EXPORT_PLUGIN, LEGACY_EXPORT_PATH, loadWorkspace, workspaceModule, PROJECT as LONGFORM_PROJECT, CHAPTER as LONGFORM_CHAPTER, ARTICLE, ESSAY, DEVELOPER_PATH, DEVELOPER_TITLE } from './export-entry.js';
let disposeAgent;
let disposeHomePresentation, disposeReaderPresentation;
let homePresentationTurn=0, readerPresentationTurn=0;
let filmOverviewTurn=0;
import { DEFAULT_HOME_INSCRIPTION, homeInscription, inscriptionFields, updateInscriptionPreview } from './home-inscription.js';
import { PRESENTATION_EXTENSION } from './plugin-contracts.js';
import { extensionShell, pageTitle } from './presentation-ui.js';
import { FILM_RECORD_FILTERS, filmMatches, filmRecordFilters } from './film-library.js';
import { projectPresentation } from './presentation-scene.js';
let pluginTutorial;
const { mountWritingResume, mountWritingLayout, mountWritingDisplay, mountWritingMaterials, mountWritingToolbar } = writingLayout;
import { documentCodecs, decodeDocumentFile, encodeMarkdownDocument } from './document-codecs.js';
import { ROOM_CONTRACT, ROOM_PLUGIN } from './plugin-contracts.js';
import { shelfDesigner, bindShelfDesigner, designAttributes, readShelfDesign, presentationBatches, readingTab } from './collection-presentation.js';
import { mountWritingDraft } from './writing-drafts.js';
import { REVIEW_KINDS } from './review-links.js';
import { SCRIPT_TOOL, hasCapability, bundledListings } from './capabilities.js';
import { createPluginVariant } from './plugin-variants.js';
import { pluginDiagnostics, versionDetails } from './plugin-inspector.js';
import { BOOK_EXPORT, COLLECTION_EXPORT, COLLECTION_TYPE, PAGE_LAYOUT, SHARE_CARD, THEME, groupByField, pluginRegistry } from './plugin-platform.js';
import { DOCUMENT_FORMATS, MARKDOWN, MAX_BODY_LENGTH, PLAIN_TEXT, documentDestination, documentExcerpt, escapeHtml as escape, makeDocumentLink, makeDocumentImage, imageDestination, parseDocumentImage, keepDocumentLeads, documentColumns, setDocumentColumns, projectFields, redactDocumentLinks, renderDocument, renderWritingDocument } from './document-format.js';
import { SHARE_PARTS, projectShare } from './share-card.js';
import { DOUBAN_STATUS_LABELS, IMPORT_LIMIT, IMPORT_METADATA_BATCH, IMPORT_PROVIDERS, IMPORT_TARGETS, IMPORT_WRITING_BATCH, READING_WRITING_LABELS, doubanFileSummary, doubanListAddress, doubanSubject, neteaseAlbumLinks, parseDoubanFile, parseDoubanWritingFile } from './import-files.js';
import { mountCatalogLookup } from './catalog-ui.js';
import { bookEditionDifference, bookWorkKey, catalogForType, isbn13, normalizeIsbn } from './catalog-contract.js';
import { ALL_SHELF, DEFAULT_READING, DEFAULT_SHELF, PALETTES, READING_OPTIONS, SHELF_LAYOUTS, SHELF_SORTS, itemShelf, shelfControls, shelfSettings, themeColors, themeStyle, THEME_COLORS, THEME_FONTS, DEFAULT_THEME_STYLE } from './preferences.js';
import { layoutDependencies, layoutScope, layoutTargetMatches, renderPageLayout, resolvePageLayout } from './page-layout.js';
import { DOCUMENT_UPLOAD_LIMIT, WRITING_COMMANDS, writingEdit, writingMathEdit, writingHeadings, writingStats, writingInsertHeading, writingBlocks, mergeWritingBlocks, moveWritingSection, writingClickOffset, writingRevisions } from './writing-tools.js';
import { documentMathRanges, openDocumentMathEditor } from './document-math.js';
import { ticketImagePath, ticketMarkup } from './film-ticket.js';
let filmTicketEditor;
let toolJob;

const $ = selector => document.querySelector(selector);
const root = $('#root');
const dialog = $('#dialog');
const narrowWritingSpace = matchMedia('(max-width: 720px)');
const fmt = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const dateText = value => fmt.format(new Date(value));
const localToday = () => new Intl.DateTimeFormat('sv-SE').format(new Date());

const paths = {
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  library: '<rect x="3" y="4" width="4" height="16" rx="1"/><rect x="8.8" y="4" width="4" height="16" rx="1"/><path d="m15 5 3.7-.9 3.6 14.8-3.7.9z"/>',
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3.2a4 4 0 0 1 0 7.6"/><circle cx="9" cy="7" r="4"/>',
  puzzle: '<path d="M19 13h-2a2 2 0 0 1 0-4h2V5h-5V3a2 2 0 0 0-4 0v2H5v5h2a2 2 0 0 1 0 4H5v5h5v-2a2 2 0 0 1 4 0v2h5z"/>',
  code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4 4"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  undo: '<path d="M8 9l-4 4 4 4M4 13h11a4 4 0 0 0 0-8h-2"/>',
  redo: '<path d="m16 9 4 4-4 4m4-4H9a4 4 0 0 1 0-8h2"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external: '<path d="M13 5h6v6m0-6-9 9m7-1v6H5V7h6"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zm9 9-9 5-9-5m18 4-9 5-9-5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  book: '<path d="M5 4h14v16H7a2 2 0 0 1 0-4h12M5 18V6a2 2 0 0 1 2-2m2 4h6"/>',
  music: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M5.5 12A6.5 6.5 0 0 1 12 5.5"/>',
  note: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
  link: '<path d="m10 13 4-4m-5 6-2 2a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2 1 2-2a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0" transform="translate(1 0)"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  edit: '<path d="m13 6 5 5M4 20l1-5L16 4a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L9 19z"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9"/>',
  trash: '<path d="M3 6h18m-15 0 1 15h10l1-15m-9 0V3h6v3m-4 4v7m3-7v7"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8m-3 3 3 3m-5-1 2 2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16"/><path d="M9 3v6m6 0v6m-6 0v6"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
};
const icon = (name, size = 19) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.bookmark}</svg>`;
const categories = { 论文博客: ['note', 'article'], 电影: ['film', 'film'], 书籍: ['book', 'book'], 音乐: ['music', 'music'], 随笔: ['note', 'idea'], 想法: ['note', 'idea'], 文章: ['link', 'article'] };
const statusLabels = { none: '未设置', queued: '想体验', active: '进行中', done: '已完成' };
const mediaStatusLabels = { book: { none: '未设置', queued: '想读', active: '在读', done: '已读' },
  film: { none: '未设置', queued: '想看', active: '在看', done: '已看' }, music: { none: '未设置', queued: '想听', active: '在听', done: '已听' } };
const suggestedTags = {
  book: ['小说', '文学', '历史', '哲学', '社会', '艺术', '科学', '传记'],
  film: ['剧情', '喜剧', '悬疑', '爱情', '科幻', '动作', '纪录片', '动画'],
};
const parseTags = value => [...new Set(String(value || '').split(/[,，]/).map(tag => tag.trim()).filter(Boolean))];
const kindForType = type => Object.keys(IMPORT_TARGETS).find(key => IMPORT_TARGETS[key].type === type);
const itemStatusLabels = item => mediaStatusLabels[kindForType(item.type)] || statusLabels;
const readingKinds = { annotation: '读书笔记', thought: '阅读随记', review: '书评' };
const writingForm = 'form[data-form="item"], form[data-form="reading-writing"], form[data-form="reading-addendum"]';
const friendshipLabels = { friend: '好友', sent: '已发送请求', received: '请求添加你' };
const starterTypes = { 'liucang-books': 'liucang-books/book', 'liucang-films': 'liucang-films/film', 'liucang-music': 'liucang-music/music', 'liucang-essays': 'liucang-essays/essay', 'liucang-articles': ARTICLE };
const shelfOrder = new Map([ALL_SHELF, ...Object.values(starterTypes).map(type => 'type:' + type)].map((scope,index) => [scope,index]));
const layoutSurfaces = { library: '全部收藏', people: '好友分享' };
const visibilityLabels = { private: '仅自己', friends: '好友可见', public: '公开' };
const pages = {
  questions:['问题页','note'], room: ['我的房间', 'home'],
  longform: ['长篇著作','book'], writing: ['随笔与写作', 'edit'], articles: ['论文博客', 'note'],
  home: ['首页', 'home'], library: ['全部收藏', 'library'], people: ['好友分享', 'people'], bookExport: ['收藏导出', 'share'],
  agent: ['Agent 工作台', 'code'], settings: ['外观与阅读', 'settings'], plugins: ['插件中心', 'puzzle'], api: ['数据与 API', 'code'], developer: [DEVELOPER_TITLE, 'book'],
};
const pagePaths = { questions:'/questions', agent: '/agent', room: '/room', developer: DEVELOPER_PATH, bookExport: EXPORT_PATH, writing: '/writing', longform:'/longform', articles: '/articles' };
const workspacePages = ['library', 'people', 'plugins', 'settings', 'api'];
const workspaceHome = document.documentElement.dataset.workspaceHome || '/';
const workspacePath = page => pagePaths[page] || (workspacePages.includes(page) ? `${workspaceHome}?page=${page}` : workspaceHome);
function currentRoute() {
  if (location.pathname === LEGACY_EXPORT_PATH) return 'bookExport';
  if (location.pathname === '/' || location.pathname === workspaceHome || (workspaceHome === '/try/' && ['/try','/try/index.html'].includes(location.pathname))) {
    const page = new URLSearchParams(location.search).get('page');
    return workspacePages.includes(page) ? page : workspaceHome === '/try/' ? 'library' : undefined;
  }
  return Object.keys(pagePaths).find(page => pagePaths[page] === location.pathname);
}
const state = { presentationPreferences: {}, categoryCovers: {}, categoryPicks: {}, user: null, items: [], editionGroups: [], bookGroups: [], plugins: [], catalog: [], officialIds: [], reading: DEFAULT_READING, shelfPreferences: {}, layoutPreferences: {}, layoutSettingsScope: 'library', people: [], inbox: [], tokens: [], page: 'home', scope: ALL_SHELF, query: '', friend: null };
let workspacePosition = history.state?.workspacePosition ?? 0;
const mediaFilters = new Map();
const detailTabs = new Map();

async function request(path, method = 'GET', body, signal) {
  let response;
  try { response = await fetch(path, { method, signal, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }); }
  catch(error) { if(error.name==='AbortError')throw error;throw new Error('暂时无法连接回写，请确认应用服务正在运行后重试。当前输入会保留。',{cause:error}); }
  let result;
  try { result = await response.json(); }
  catch(error) { if(error.name==='AbortError')throw error;throw Object.assign(new Error('服务返回的内容不完整，请稍后重试。若刚提交了保存，请先查看结果，避免重复提交。'),{status:response.status,cause:error}); }
  if (!response.ok) throw Object.assign(new Error(result?.error || result?.diagnostics?.find(issue => issue.severity === 'error')?.message || '操作失败'), { status: response.status });
  return result;
}

async function refresh() {
  const [items, plugins, people, tokens, preferences] = await Promise.all(['/api/items', '/api/plugins', '/api/people', '/api/tokens', '/api/preferences'].map(path => request(path)));
  Object.assign(state, people, tokens, preferences);
  setPlugins(plugins);
  setItems(items);
}

let toastTimer;
function toast(message, error = false) {
  $('#toast').textContent = message;
  $('#toast').className = `shown${error ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').className = '', 3600);
}

let registry = pluginRegistry([]);
// An already running server can still serve the v1 catalog alongside the new frontend.
const legacyArticleRevision = '4e330bf61108af761e5dddf3499cccfd4d760304bb3064017f377308e7982ff6';
const isLegacyArticlePlugin = plugin => plugin.id === 'liucang-articles' && plugin.revision === legacyArticleRevision;
const articlePluginLabel = plugin => isLegacyArticlePlugin(plugin) ? { ...plugin, name: '论文博客' } : plugin;
function displayItemCategory(item) {
  if (item.type === ARTICLE && item.category === '文章资料' && state.plugins.some(isLegacyArticlePlugin))
    return { ...item, category: '论文博客' };
  return item;
}
function setItems(result) {
  Object.assign(state, result);
  if (state.plugins.some(isLegacyArticlePlugin)) state.items = result.items.map(displayItemCategory);
}
function setPlugins({ plugins, catalog, catalogProviders, restorablePlugins, officialIds = catalog.map(plugin => plugin.id) }) {
  const offers = catalog.map(plugin => {
    const fallback = bundledListings.get(plugin.manifestUrl);
    return articlePluginLabel({ ...fallback, ...plugin });
  });
  Object.assign(state, { plugins, catalog: offers, catalogProviders, officialIds,
    versionManagement: Array.isArray(restorablePlugins), restorablePlugins: restorablePlugins || [] });
  registry = pluginRegistry(plugins.map(plugin => isLegacyArticlePlugin(plugin) ? {
    ...plugin, contributes: plugin.contributes.map(entry => entry.contract === COLLECTION_TYPE && entry.id === 'article' ? { ...entry, name: '论文博客' } : entry),
  } : plugin));
  disposeHomePresentation?.();disposeHomePresentation=undefined;homePresentationTurn++;disposeReaderPresentation?.();disposeReaderPresentation=undefined;readerPresentationTurn++;
  const longformNav=document.querySelector('[data-longform-nav]');if(longformNav)longformNav.hidden=!registry.get(COLLECTION_TYPE,LONGFORM_PROJECT);
  for (const roomNav of document.querySelectorAll('[data-room-nav]')) roomNav.hidden = !registry.list(ROOM_CONTRACT).length;
  const questionsNav = document.querySelector('[data-questions-nav]');
  if (questionsNav) questionsNav.hidden = !hasQuestionsWorkspace();
}
const hasQuestionsWorkspace = () => hasCapability(registry,'questions') || state.items.some(item => item.type === 'liucang-questions/question');
const isOfficialPlugin = id => state.officialIds.includes(id);
const pluginTypeLabel = (id, name) => {
  const [pluginId] = id.split('/');
  if (!pluginId || isOfficialPlugin(pluginId)) return name;
  const plugin = state.plugins.find(entry => entry.id === pluginId);
  return `${name} · ${plugin?.derivedFrom ? '变体' : '自定义'}`;
};
const ownItem = id => state.items.find(item => item.id === id);
const ownBookGroup = id => state.bookGroups.find(group => group.id === id);
const booksEnabled = () => Boolean(registry.get(COLLECTION_TYPE, IMPORT_TARGETS.book.type));
const categoryInfo = category => Object.hasOwn(categories, category) ? categories[category] : ['bookmark', 'generic'];
const brand = () => `<div class="brand-mark">${brandMark(32)}</div><div class="brand-text"><strong>回写</strong><span lang="en">Writurn</span></div>`;
const action = (label, glyph, name, style = 'secondary', attrs = '') => `<button class="button ${style}" data-action="${name}" ${attrs}>${glyph ? icon(glyph, 17) : ''}${label}</button>`;
const iconButton = (label, glyph, name, attrs = '') => `<button class="icon-button" aria-label="${label}" title="${label}" data-action="${name}" ${attrs}>${icon(glyph, 18)}</button>`;
const nav = key => {
  const current = state.page === key;
  const section = (key === 'library' && state.page === 'articles') ||
    (key === 'writing' && ['longform','questions'].includes(state.page));
  return `<button class="nav-item${current || section ? ' current' : ''}" data-action="navigate" data-page="${key}" ${current || section ? `aria-current="${current ? 'page' : 'location'}"` : ''}>${icon(pages[key][1])}<span>${pages[key][0]}</span>${current || section ? '<i></i>' : ''}</button>`;
};
const empty = (glyph, label, copy, button = '') => `<div class="empty"><span>${icon(glyph, 24)}</span><h3>${label}</h3><p>${copy}</p>${button}</div>`;

function luminance(color) {
  return [.2126, .7152, .0722].reduce((level, ratio, index) => {
    const channel = Number.parseInt(color.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return level + ratio * (channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
  }, 0);
}

function applyPresentation(element, { colors = PALETTES[''].colors, reading = DEFAULT_READING, style = DEFAULT_THEME_STYLE } = {}) {
  const dark = luminance(colors.background) < .179;
  for (const key of THEME_COLORS) element.style.removeProperty('--' + key);
  const resolved = { ...DEFAULT_THEME_STYLE, ...style };
  element.style.setProperty('--radius', resolved.radius + 'px');
  element.style.setProperty('--control-height', resolved.controlHeight + 'px');
  element.style.setProperty('--ui-font', THEME_FONTS[resolved.font]);
  element.style.setProperty('--heading-font', THEME_FONTS[resolved.heading]);
  element.style.fontFamily = THEME_FONTS[resolved.font];
  for (const [key, value] of Object.entries({ muted: 'color-mix(in srgb, var(--text) 67%, var(--background))', line: 'color-mix(in srgb, var(--text) 15%, var(--surface))', tint: 'color-mix(in srgb, var(--accent) 9%, var(--surface))', sidebar: 'color-mix(in srgb, var(--background) 52%, var(--surface))', mat: 'color-mix(in srgb, var(--text) 5%, var(--background))' })) element.style.setProperty('--' + key, value);
  for (const [key, value] of Object.entries(colors)) element.style.setProperty(`--${key}`, value);
  element.style.setProperty('--on-accent', colors['on-accent'] || (luminance(colors.accent) > .179 ? '#000' : '#fff'));
  element.style.colorScheme = dark ? 'dark' : 'light';
  element.style.setProperty('--danger', colors.danger || (dark ? '#ffaba3' : '#a03937'));
  element.dataset.readingSize = reading.size;
  element.dataset.readingSpacing = reading.spacing;
  element.dataset.readingMeasure = reading.measure;
}

function theme() {
  const colors = themeColors(registry, state.user?.theme ?? '');
  applyPresentation(document.documentElement, { colors, reading: state.reading, style: themeStyle(registry, state.user?.theme ?? '') });
  document.documentElement.style.setProperty('--display-face', registry.get(THEME, state.user?.theme)?.style?.heading ? 'var(--heading-font)' : "'Liucang Folio', var(--serif)");
  document.documentElement.style.setProperty('--writing-surface', state.user?.theme ? colors.surface : '#ffffff');
  $('meta[name="theme-color"]').content = colors.background;
}

function collectionSearch() {
  return `<label class="search">${icon('search', 18)}<input id="search" type="search" placeholder="搜索收藏…" value="${escape(state.query)}" aria-label="搜索收藏"><kbd>/</kbd></label>`;
}

function collectionActions(showAdd) {
  return `<div class="top-actions">${collectionSearch()}${showAdd ? action('添加收藏', 'plus', 'new', 'primary') : ''}</div>`;
}

function shell() {
  disposeAgent?.(); disposeAgent = undefined;
  theme();
  root.innerHTML = `
    <header class="app-masthead">
      <div class="masthead-start">
        <button class="icon-button workspace-back" type="button" data-action="workspace-back" aria-label="返回上一页" title="返回上一页" ${workspacePosition > 0 ? '' : 'disabled'}>${icon('left', 20)}</button>
        <button class="brand" data-action="navigate" data-page="home" aria-label="回写 Writurn 首页">${brand()}</button>
      </div>
      <nav class="masthead-nav" aria-label="空间导航">${nav('library')}${nav('writing')}${state.interview ? `<span data-room-nav ${registry.list(ROOM_CONTRACT).length ? '' : 'hidden'}>${nav('room')}</span>` : ''}${nav('people')}${nav('bookExport')}</nav>
      <div class="masthead-tools">${nav('plugins')}${iconButton('更多导航', 'menu', 'menu', 'aria-expanded="false" aria-controls="sidebar"')}<button class="avatar" data-action="account" aria-label="账户">${escape(Array.from(state.user.name)[0])}</button></div>
    </header>
    <aside class="sidebar" id="sidebar">
      <nav aria-label="更多导航">
        <div class="nav-group"><div class="nav-caption">写作与研究</div>${nav('articles')}<div data-longform-nav ${registry.get(COLLECTION_TYPE,LONGFORM_PROJECT) ? '' : 'hidden'}>${nav('longform')}</div><div data-questions-nav ${hasQuestionsWorkspace() ? '' : 'hidden'}>${nav('questions')}</div>${nav('agent')}</div>
        <div data-room-nav ${registry.list(ROOM_CONTRACT).length ? '' : 'hidden'}><div class="nav-group"><div class="nav-caption">收藏展示</div>${nav('room')}</div></div>
        <div class="nav-group"><div class="nav-caption">应用与设置</div><div class="mobile-plugin-nav">${nav('plugins')}</div>${nav('settings')}${nav('api')}${nav('developer')}</div>
      </nav>
    </aside>
    <div class="workspace">
      <main id="main" class="main"></main>
    </div>`;
  renderPage();
}

function home() {
  const grouped = new Set(state.bookGroups.map(group => group.id));
  const entries = state.items.filter(item => !grouped.has(item.id));
  const counts = new Map();
  for (const item of entries) counts.set(item.category, (counts.get(item.category) || 0) + 1);
  const popular = [...counts].sort((a,b) => b[1] - a[1]).slice(0,3);
  return `<section class="editorial-hero archive-home" aria-labelledby="hero-title">
    <div class="editorial-intro">${state.user.name === '我的空间' ? '' : `<p class="archive-owner">${escape(state.user.name)}的私人收藏</p>`}<h1 id="hero-title">我的收藏室</h1>
      <p class="archive-count">${entries.length.toLocaleString('zh-CN')} 件收藏${popular.length ? ' · ' + popular.map(([name,n]) => escape(name) + ' ' + n).join('／') : ''}</p>
      <div class="hero-actions">${(entries.length ? action('浏览收藏', 'arrow', 'navigate', 'primary', 'data-page="library"') : action('添加第一件收藏', 'plus', 'new', 'primary'))}${action('开始写作', 'edit', 'new-writing', 'quiet')}</div></div>
    ${homeInscription(state.homeQuote)}
    </section>${categoryEntrances(entries)}`;
}


function categoryDefaultCover(scope) {
  const type = scope.startsWith('type:') ? scope.slice(5) : '';
  const kind = kindForType(type) || catalogForType(registry.get(COLLECTION_TYPE, type, true))?.kind;
  const asset = ({book:'books',film:'coast',music:'record'})[kind] || (type === ESSAY || type === ARTICLE ? 'journal' : 'folio');
  return `/assets/${asset}.webp`;
}
function categoryCover(scope) { return state.categoryCovers?.[scope] || categoryDefaultCover(scope); }
function categoryEntrances(entries) {
  const scopes = [...shelfScopes().values()].filter(entry => entry.key !== ALL_SHELF);
  if (!scopes.length) return `<section class="home-categories home-categories-empty" aria-label="收藏分类"><img src="/assets/books.webp" alt=""><div><h2>还没有收藏分类</h2><p>选择书籍、电影、音乐或自己的分类，开始收藏。</p>${action('添加收藏分类', 'plus', 'navigate', 'secondary', 'data-page="plugins"')}</div></section>`;
  return `<section class="home-categories" aria-label="收藏分类"><div class="home-categories-heading"><h2>我的收藏</h2><span>${scopes.length} 个分类</span></div><div class="home-category-grid">${scopes.map(entry => {
    const count = entries.filter(item => itemShelf(item) === entry.key).length;
    return `<article class="home-category"><button type="button" class="home-category-card" data-action="navigate" data-page="library" data-scope="${escape(entry.key)}" aria-label="进入${escape(entry.name)}分类"><span class="home-category-art"><img src="${escape(categoryCover(entry.key))}" alt="" decoding="async"></span><span class="home-category-caption"><strong>${escape(entry.name)}</strong><small>${count} 件收藏</small><span aria-hidden="true">↗</span></span></button>${categoryPicksMarkup(entry)}</article>`;
  }).join('')}</div></section>`;
}


function categoryPicksMarkup(entry) {
  const chosen = (state.categoryPicks?.[entry.key] || []).map(id => state.items.find(item => item.id === id && itemShelf(item) === entry.key)).filter(Boolean);
  return `<details class="home-category-picks" ${state.openCategoryPick === entry.key ? 'open' : ''}><summary><span>我的精选 <small>${chosen.length}</small></span><span class="category-picks-chevron" aria-hidden="true">⌄</span></summary><div class="category-picks-content">${chosen.length ? `<div class="category-picks-grid">${chosen.map(item => `<button type="button" data-action="open-item" data-id="${escape(item.id)}" aria-label="打开${escape(item.title)}"><span class="category-pick-art">${item.cover ? `<img src="${escape(item.cover)}" alt="" loading="lazy">` : `<span>${escape(item.title.slice(0,22))}</span>`}</span><strong>${escape(item.title)}</strong></button>`).join('')}</div>` : '<p class="muted">挑几件喜欢的作品，留在这里。</p>'}<button type="button" class="button quiet home-edit-control" data-action="category-picks" data-scope="${escape(entry.key)}">${chosen.length ? '编辑精选' : '挑选作品'}</button></div></details>`;
}
function editCategoryPicks(scope) {
  const entry = shelfScopes().get(scope);
  if (!entry || scope === ALL_SHELF) return;
  const grouped = new Set(state.bookGroups.map(group => group.id));
  const items = state.items.filter(item => itemShelf(item) === scope && !grouped.has(item.id));
  const selected = (state.categoryPicks?.[scope] || []).filter(id => items.some(item => item.id === id));
  modal(`${escape(entry.name)} · 我的精选`, `<form data-form="category-picks" data-scope="${escape(scope)}"><p class="muted">最多 6 件，按勾选顺序展示。仅改变首页陈列，不修改收藏，也不会公开分享。</p><label>查找作品<input type="search" name="pickQuery" placeholder="搜索标题"></label><div class="category-pick-options">${items.map(item => `<label data-pick-title="${escape(item.title.toLocaleLowerCase())}"><input type="checkbox" name="pick" value="${escape(item.id)}" ${selected.includes(item.id) ? 'checked' : ''}>${item.cover ? `<img src="${escape(item.cover)}" alt="" loading="lazy">` : '<span class="category-picker-placeholder" aria-hidden="true">◇</span>'}<span>${escape(item.title)}</span></label>`).join('')}</div><p class="muted" data-picks-empty ${items.length ? 'hidden' : ''}>${items.length ? '没有匹配的作品。' : '这个分类还没有作品，先在分类页添加收藏。'}</p><div class="category-pick-count"><span data-picks-count>已选 ${selected.length} / 6</span><button type="button" class="button quiet" data-clear-picks>清空精选</button></div>${errorMessage}${footer('保存精选', '<button type="button" class="button quiet" data-action="close">取消</button>')}</form>`);
  const form = dialog.querySelector('form'); form.pickIds = [...selected];
  const count = () => { form.querySelector('[data-picks-count]').textContent = `已选 ${form.pickIds.length} / 6`; };
  form.addEventListener('change', event => {
    if (event.target.name !== 'pick') return;
    const error = form.querySelector('.form-error'); error.hidden = true;
    if (event.target.checked && form.pickIds.length >= 6) { event.target.checked = false; error.textContent = '最多展示 6 件，请先取消一件。'; error.hidden = false; return; }
    form.pickIds = event.target.checked ? [...form.pickIds,event.target.value] : form.pickIds.filter(id => id !== event.target.value); count();
  });
  form.querySelector('[data-clear-picks]').addEventListener('click', () => { form.pickIds = []; form.querySelectorAll('[name="pick"]').forEach(input => input.checked = false); form.querySelector('.form-error').hidden = true; count(); });
  form.elements.pickQuery.addEventListener('input', () => {
    const query = form.elements.pickQuery.value.trim().toLocaleLowerCase();
    const rows = [...form.querySelectorAll('[data-pick-title]')]; rows.forEach(row => row.hidden = !row.dataset.pickTitle.includes(query));
    form.querySelector('[data-picks-empty]').hidden = rows.some(row => !row.hidden);
  });
}

function editCategoryCover() {
  const scope = state.scope;
  const entry = shelfScopes().get(scope);
  if (scope === ALL_SHELF || !entry) return;
  modal('修改分类封面', `<form data-form="category-cover" data-scope="${escape(scope)}"><p class="muted">${escape(entry.name)} · 用于首页分类入口，不会修改作品封面。</p><div class="category-cover-preview"><img src="${escape(categoryCover(scope))}" alt="分类封面预览"></div><label>上传图片<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label><p class="muted">JPG、PNG 或 WebP，最多 2 MB；首页按竖版 3∶4 比例居中裁切展示，原图保留。</p>${state.categoryCovers?.[scope] ? '<label class="checkbox"><input type="checkbox" name="resetCover">恢复默认封面</label>' : ''}${errorMessage}${footer('保存分类封面', '<button type="button" class="button quiet" data-action="close">取消</button>')}</form>`);
  const form = dialog.querySelector('form');
  const save = form.querySelector('[type="submit"]');
  const preview = form.querySelector('.category-cover-preview img');
  let revision = 0;
  save.disabled = true;
  form.addEventListener('change', async event => {
    const turn = ++revision;
    const error = form.querySelector('.form-error');
    error.hidden = true; form.categoryImage = undefined; save.disabled = true;
    if (event.target.name === 'image' && form.elements.resetCover) form.elements.resetCover.checked = false;
    if (form.elements.resetCover?.checked) { form.categoryImage = null; preview.src = categoryDefaultCover(scope); save.disabled = false; return; }
    const file = form.elements.image.files[0];
    if (!file) { preview.src = categoryCover(scope); return; }
    try {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 图片');
      const data = await toDataUrl(file);
      const image = new Image(); image.src = data; await image.decode();
      if (turn !== revision || !form.isConnected) return;
      form.categoryImage = data; preview.src = data; save.disabled = false;
    } catch (issue) {
      if (turn !== revision || !form.isConnected) return;
      error.textContent = issue.message; error.hidden = false;
    }
  });
}

function shelfScopes() {
  const scopes = new Map([[ALL_SHELF, { key: ALL_SHELF, name: '全部', glyph: 'grid' }]]);
  const add = (key, name, origin) => scopes.set(key, {
    key, name: key.startsWith('type:') ? pluginTypeLabel(key.slice(5), name) : name, origin, glyph: categoryInfo(name)[0],
  });
  const groups = new Set(state.bookGroups.map(group => group.id));
  for (const item of state.items) if (!groups.has(item.id)) add(itemShelf(item), item.category, item.type ? item.type.split('/')[0] : '原分类');
  if (groups.size && !scopes.has(`type:${IMPORT_TARGETS.book.type}`)) add(`type:${IMPORT_TARGETS.book.type}`, '书籍', 'liucang-books');
  for (const type of registry.list(COLLECTION_TYPE)) add(`type:${type.key}`, type.name, type.plugin);
  const names = new Map();
  for (const { name } of scopes.values()) names.set(name, (names.get(name) ?? 0) + 1);
  for (const entry of scopes.values()) {
    if (entry.origin && names.get(entry.name) > 1) {
      const plugin = state.plugins.find(plugin => plugin.id === entry.origin);
      const suffix = !plugin ? entry.origin : plugin.name === entry.name ? '插件' : plugin.name;
      entry.name += ` · ${suffix}`;
    }
  }
  const labels = [...scopes.values()].map(entry => entry.name);
  for (const entry of scopes.values()) {
    if (labels.indexOf(entry.name) !== labels.lastIndexOf(entry.name)) entry.name += ` · ${entry.key.slice(5)}`;
  }
  return new Map([...scopes].sort(([keyA,a],[keyB,b]) =>
    (shelfOrder.get(keyA) ?? shelfOrder.size) - (shelfOrder.get(keyB) ?? shelfOrder.size) || a.name.localeCompare(b.name,'zh-CN')));
}

function shelfFilters() {
  const type = state.scope.startsWith('type:') ? state.scope.slice(5) : '';
  const kind = kindForType(type) || catalogForType(registry.get(COLLECTION_TYPE, type, true))?.kind;
  if (state.scope === ALL_SHELF) return '';
  const { status = '', tag = '', year = '', focus = 'all' } = mediaFilters.get(state.scope) ?? {};
  const items = state.items.filter(item => itemShelf(item) === state.scope);
  const tags = [...new Set([...(suggestedTags[kind] || []), ...items.flatMap(item => item.tags), tag])].filter(Boolean);
  const statusLabel = { book: '阅读状态', film: '观影状态', music: '聆听状态' }[kind];
  const officialFilm = type === IMPORT_TARGETS.film.type;
  if (!statusLabel && !tags.length) return '';
  return `<div class="shelf-filters" role="group" aria-label="收藏筛选">
    ${statusLabel ? `<label class="select-wrap"><select id="media-status-filter" aria-label="${statusLabel}筛选">${options({ '': '全部状态', ...mediaStatusLabels[kind] }, status)}</select>${icon('down', 13)}</label>` : ''}
    ${statusLabel || tags.length ? `<label class="select-wrap"><select id="media-tag-filter" aria-label="标签筛选">${options({ '': '全部标签', ...Object.fromEntries(tags.map(label => [label, label])) }, tag)}</select>${icon('down', 13)}</label>` : ''}
    ${officialFilm ? `<label class="select-wrap"><select id="film-year-filter" aria-label="上映年份筛选">${options({'':'全部年份',...Object.fromEntries([...new Set(items.map(item => String(item.fields['release-year'] || '')).filter(Boolean))].sort((a,b) => Number(b) - Number(a)).map(value => [value,value]))},year)}</select>${icon('down',13)}</label>` : ''}
    ${status || tag || year || focus!=='all' ? action('清除筛选', '', 'clear-media-filters', 'quiet') : ''}
  </div>`;
}

function shelfCategoryTools() {
  if (state.scope === `type:${IMPORT_TARGETS.film.type}`) {
    const focus = mediaFilters.get(state.scope)?.focus || 'all';
    return `<div class="shelf-category-tools film-focuses" data-film-overview role="group" aria-label="观影记录筛选">${filmRecordFilters(state.items, state.filmRecords, focus, state.filmRecords ? '' : '…')}</div>`;
  }
  if (state.scope === `type:${IMPORT_TARGETS.book.type}`) {
    const pending = state.unassignedReadingCount ? action(`待关联的阅读记录 · ${state.unassignedReadingCount}`, 'link', 'unassigned-readings', 'secondary') : '';
    const tools = bookGroupShelf() + versionReviewShelf() + pending;
    return tools ? `<div class="shelf-category-tools" role="group" aria-label="书籍整理">${tools}</div>` : '';
  }
  return '';
}

function shelf(recent = false) {
  const scopes = shelfScopes();
  if (!scopes.has(state.scope)) state.scope = ALL_SHELF;
  const settings = shelfSettings(state.shelfPreferences, state.scope);
  const active = resolvePageLayout(registry, state.layoutPreferences, recent ? 'home' : layoutScope(state.scope)).layout;
  const { fields, groups } = shelfControls(registry, state.scope);
  const group = groups.find(entry => entry.key === settings.group);
  const unavailable = (settings.group && !group) || settings.fields.some(key => !fields.some(field => field.key === key));
  const tabs = [...scopes.values()].map(({ key, name, glyph }) =>
    `<button class="tab${state.scope === key ? ' selected' : ''}" data-action="category" data-value="${escape(key)}" aria-pressed="${state.scope === key}">${icon(glyph, 15)}${escape(name)}</button>`);
  if (!recent) {
    for (const offer of state.catalog) {
      const type = starterTypes[offer.id];
      if (!type || type === ESSAY || scopes.has(`type:${type}`)) continue;
      tabs.push(`<button class="tab" data-action="navigate" data-page="plugins" data-plugin-id="${escape(offer.id)}" title="查看并启用${escape(offer.name)}插件">${icon(categoryInfo(offer.name)[0], 15)}${escape(offer.name)}${icon('plus', 12)}</button>`);
    }
  }
  const filters = recent ? '' : shelfFilters();
  const categoryTools = recent ? '' : shelfCategoryTools();
  return `<section class="shelf" aria-label="收藏列表">
    ${recent ? `<div class="section-heading"><h2>最近收藏</h2></div>` : ''}
    <div class="shelf-tools"><div class="tabs" role="group" aria-label="收藏分类">${tabs.join('')}</div><div class="shelf-toolbar-actions">${recent ? '' : collectionSearch()}<details class="action-fold shelf-view-fold" name="shelf-options"><summary>显示方式</summary><div class="fold-content view-tools">
      ${recent ? '' : `<label class="select-wrap"><select id="sort" aria-label="排序">${options(SHELF_SORTS, settings.sort)}</select>${icon('down', 13)}</label>`}
      ${active ? action('页面布局', 'layers', 'layout-settings', 'secondary') : `<div class="segmented" aria-label="列表布局">${Object.entries(SHELF_LAYOUTS).map(([key, label]) => `<button class="${settings.layout === key ? 'selected' : ''}" aria-pressed="${settings.layout === key}" aria-label="${label}" title="${label}" data-action="layout" data-value="${key}">${icon(({ poster: 'film', editorial: 'note' })[key] || key, 17)}${key === 'editorial' ? `<span>${label}</span>` : ''}</button>`).join('')}</div>`}
      ${recent ? '' : action('自定义排版', 'settings', 'shelf-settings')}
    </div></details></div></div>
    ${filters || categoryTools ? `<div class="shelf-controls">${filters}${categoryTools}</div>` : ''}
    ${recent ? '' : `${group?.key ? `<p class="shelf-note muted">分组 · ${escape(group.label)}${group.type && state.scope === ALL_SHELF ? ' · 仅显示适用的收藏类型' : ''}</p>` : ''}${unavailable ? '<p class="shelf-note muted">部分视图设置暂不可用，插件恢复后会重新应用。</p>' : ''}`}
    <div id="cards"></div></section>`;
}

function card(item, fields, type, showCategory) {
  const [glyph, palette] = categoryInfo(item.category);
  const visible = new Set(fields);
  const displayFields = item.displayFields || projectFields(item.fields);
  const metadata = displayFields.filter(field => visible.has(`field:${field.id}`));
  const credit = IMPORT_TARGETS[kindForType(item.type)]?.people ?? catalogForType(registry.get(COLLECTION_TYPE, item.type, true))?.fields.creator;
  const creator = credit && visible.has('creator') && !visible.has(`field:${credit}`) ? displayFields.find(field => field.id === credit)?.text : '';
  const recorded = visible.has('recorded') ? dateText(item.recorded) : '';
  const status = visible.has('status') && item.status !== 'none' ? itemStatusLabels(item)[item.status] || '' : '';
  const excerpt = visible.has('excerpt') && item.body ? documentExcerpt(item.body, item.bodyFormat) : '';
  const showArt = visible.has('cover') && (item.cover || palette !== 'idea');
  const badge = item.editionBadge ? `<span class="edition-badge">${escape(item.editionBadge)}</span>` : '';
  return `<article class="card ${showArt ? 'art-card' : 'text-card'}"><button type="button" class="card-link" data-action="${type === 'mine' ? 'open-item' : 'open-friend-item'}" data-id="${escape(item.id)}">
    ${showArt ? `<span class="card-cover ${palette}">${item.cover ? `<img src="${escape(item.cover)}" alt="" loading="lazy" decoding="async">` : `<span class="card-placeholder">${icon(glyph, 28)}</span>`}${badge}</span>` : ''}
    <span class="card-content">${showCategory ? `<span class="card-kind">${escape(item.category)}</span>` : ''}
      <strong class="card-title">${escape(item.title)}</strong>${!showArt ? badge : ''}
      ${creator ? `<span class="card-byline">${escape(creator)}</span>` : ''}
      ${excerpt && excerpt !== item.title ? `<span class="card-description card-excerpt">${escape(excerpt)}</span>` : ''}
      ${metadata.map(field => `<span class="card-description"><span class="card-field-label">${escape(field.label)}</span> ${escape(field.text)}</span>`).join('')}
      ${visible.has('tags') && item.tags.length ? `<span class="card-description">${item.tags.map(tag => `#${escape(tag)}`).join('　')}</span>` : ''}
      ${recorded || status ? `<span class="card-footer">${status ? `<span class="card-state" data-status="${escape(item.status)}">${escape(status)}</span>` : ''}${recorded ? `<time datetime="${escape(item.recorded)}">${escape(recorded)}</time>` : ''}</span>` : ''}</span>
  </button></article>`;
}
function grid(items, settings = DEFAULT_SHELF, type = 'mine') {
  const { layout, fields, showCategory = true } = settings;
  return `<div class="cards ${layout}" ${designAttributes(settings)}>${items.map(item => card(item, fields, type, showCategory)).join('')}</div>`;
}

function bucketItems(items, keyOf, choices) {
  const groups = new Map(choices.map(([key, name]) => [key, { name, items: [] }]));
  for (const item of items) groups.get(keyOf(item))?.items.push(item);
  return [...groups.values()];
}

function withPageLayout(resolved, sources, fallback) {
  const { layout, unavailable } = resolved;
  const notice = unavailable ? '<p class="muted layout-fallback">首选页面布局暂不可用，已使用备用布局。</p>' : '';
  if (!layout) return notice + fallback();
  try { return notice + renderPageLayout(layout, sources); }
  catch (error) {
    console.error('Page layout could not be rendered', error);
    return '<p class="muted layout-fallback">页面布局加载失败，已恢复内置布局。</p>' + fallback();
  }
}

function itemLayoutValues(item) {
  const fields = (item.displayFields || projectFields(item.fields)).map(field => [`field:${field.id}`, field.text]);
  return { title: item.title, category: item.category, excerpt: documentExcerpt(item.body, item.bodyFormat).slice(0, 300), cover: item.cover,
    recorded: dateText(item.recorded), status: itemStatusLabels(item)[item.status], tags: item.tags.join(' · '), ...Object.fromEntries(fields) };
}

function shelfEditions(items) {
  const all = new Map(state.items.map(item => [item.id, item]));
  const visible = new Map(items.map(item => [item.id, item]));
  const memberships = new Map();
  for (const { primary, members } of state.editionGroups) {
    const matching = members.filter(id => visible.has(id));
    if (!matching.length) continue;
    const representative = visible.get(primary) || visible.get(matching[0]);
    const read = members.filter(id => all.get(id)?.status === 'done').length;
    const card = { ...representative, editionBadge: read > 1 ? `已读 ${read} 版` : `${members.length} 版` };
    for (const id of matching) memberships.set(id, card);
  }
  return [...new Set(items.map(item => memberships.get(item.id) || item))];
}

function renderCards() {
  const container = $('#cards');
  if (!container) return;
  const recent = state.page === 'home';
  const settings = shelfSettings(state.shelfPreferences, state.scope);
  const controls = shelfControls(registry, state.scope);
  const display = { ...settings, showCategory: state.scope === ALL_SHELF, fields: settings.fields.filter(key => controls.fields.some(field => field.key === key)) };
  const text = state.query.trim().toLowerCase();
  const { status, tag } = !recent ? mediaFilters.get(state.scope) ?? {} : {};
  const groups = new Set(state.bookGroups.map(group => group.id));
  let items = state.items.filter(item => !groups.has(item.id) && (state.scope === ALL_SHELF || itemShelf(item) === state.scope) &&
    (!status || item.status === status) && (!tag || item.tags.includes(tag)) && (!text ||
    [item.title, item.category, item.body, item.source, ...item.tags, ...Object.values(item.fields)].some(value => String(value).toLowerCase().includes(text))));
  if(state.scope===`type:${IMPORT_TARGETS.film.type}`&&!recent)items=items.filter(item=>filmMatches(item,mediaFilters.get(state.scope)||{},state.filmRecords||{}));
  items = shelfEditions(items);
  if (!recent && settings.sort === 'old') items.reverse();
  if (!recent && settings.sort === 'title') items.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  const group = !recent && controls.groups.find(entry => entry.key === settings.group);
  if (group?.type) items = items.filter(item => item.type === group.type);
  const count = $('#shelf-count');
  if (count) count.textContent = `${items.length} 件收藏`;
  let batches = items.length ? [{ rows: recent && state.scope === ALL_SHELF && !text ? items.slice(0, 8) : items }] : [];
  if (group?.key) {
    let groups;
    if (group.field) groups = groupByField(items, group.field);
    else if (group.key === 'status') groups = bucketItems(items, item => item.status, Object.entries(itemStatusLabels({ type: state.scope.slice(5) })));
    else groups = bucketItems(items, itemShelf, [...shelfScopes().values()].map(({ key, name }) => [key, name]));
    batches = groups.filter(group => group.items.length).map(({ name, items }) => ({ name, rows: items }));
  }
  const filtered = status || tag;
  const noItems = empty('bookmark', filtered ? '没有符合筛选的收藏' : text ? '没有找到收藏' : '这里还没有收藏',
    filtered ? '可以切换状态或标签。' : text ? '换个关键词试试。' : recent ? '从首页添加第一件收藏。' : '点击上方「添加收藏」开始记录。');
  const fallback = () => display.layout === 'editorial' ? collectionPresentation(items, batches, display, recent, noItems, !!group?.key) : batches.map(({ name, rows }) => name ? `<section class="grouped"><h3>${escape(name)}</h3>${grid(rows, display)}</section>` : grid(rows, display)).join('') || noItems;
  const resolved = resolvePageLayout(registry, state.layoutPreferences, recent ? 'home' : layoutScope(state.scope));
  const sources = { items: { slot: fallback, batches, empty: noItems, values: itemLayoutValues,
    wrap: (item, html) => `<button type="button" class="layout-item" data-action="open-item" data-id="${escape(item.id)}" aria-label="打开 ${escape(item.title)}${item.editionBadge ? `，${escape(item.editionBadge)}` : ''}">${html}${item.editionBadge ? `<span class="edition-badge">${escape(item.editionBadge)}</span>` : ''}</button>` } };
  container.innerHTML = withPageLayout(resolved, sources, fallback);
}

function collectionPresentation(items, batches, display, recent, noItems, explicitGrouping) {
  if (!items.length) return noItems;
  const groups = presentationBatches(recent ? batches.flatMap(batch => batch.rows) : items, {
    batches: explicitGrouping ? batches : undefined,
    groups: !recent && state.scope === `type:${IMPORT_TARGETS.book.type}` ? state.bookGroups.map(group => ({ ...group, name: ownItem(group.id)?.title || '书籍分组' })) : [],
    editions: state.editionGroups,
    labels: item => state.scope === ALL_SHELF ? item.category : itemStatusLabels(item)[item.status],
  });
  const sections = groups.map(({ name, rows, id }) => `<section class="journal-section${rows.length <= 2 && groups.length > 1 ? ' journal-short' : ''}" aria-label="${escape(name)}">
    <header class="presentation-section-heading"><div><h3>${escape(name)}</h3></div><span>${rows.length} 件${id ? action('打开分组', 'arrow', 'open-item', 'quiet', `data-id="${escape(id)}"`) : ''}</span></header>
    ${grid(rows, { ...display, layout: 'editorial-cards', showCategory: display.showCategory && rows.some(item => item.category !== name) })}</section>`).join('');
  return `<div class="collection-journal">${sections}</div>`;
}

function inspectorWritings(book, writings, key) {
  const entries = writings.filter(writing => readingTab(writing) === key);
  const help = key === 'underlines' ? '阅读时留下的原文划线' : '读书笔记、阅读随记与此前导入的记录';
  return `<div class="inspector-section-intro"><p>${help}</p>${action('写阅读记录', 'edit', 'new-reading-writing', 'quiet', `data-book="${book.id}"`)}</div>${entries.length ? `<div class="inspector-records">${entries.map((writing, index) => `<article class="inspector-record"><span class="folio-number">${String(index + 1).padStart(2, '0')}</span><div><small>${escape([READING_WRITING_LABELS[writing.writingKind] || '阅读记录', writing.recorded, IMPORT_PROVIDERS[writing.provider]].filter(Boolean).join(' · '))}</small><h3>${escape(writing.title)}</h3>${writing.excerpt ? `<p class="record-excerpt">${escape(documentExcerpt(writing.excerpt, writing.bodyFormat))}</p>` : ''}${action('展开阅读', 'arrow', 'open-reading-writing', 'quiet', `data-id="${writing.id}" data-book="${book.id}"`)}</div></article>`).join('')}</div>` : empty('note', key === 'underlines' ? '还没有划线' : '还没有书摘', key === 'underlines' ? '导入微信读书记录后，原文划线会收在这里。' : '写下读书笔记或导入阅读记录，让思考有处可寻。')}`;
}

function renderPage() {
  filmOverviewTurn++;
  disposeHomePresentation?.(); disposeHomePresentation=undefined;homePresentationTurn++;
  disposeAgent?.(); disposeAgent = undefined;
  const main = $('#main');
  main.dataset.page = state.page;
  if(state.page==='longform') {
    main.innerHTML='<div id="longform-workspace"></div>';
    loadWorkspace(main.firstElementChild, './longform.js', ({ mountLongform }, host) => mountLongform(host,{items:state.items,enabled:!!registry.get(COLLECTION_TYPE,LONGFORM_PROJECT),account:state.user.id,request,notify:toast,
      onEnable:async()=>{if(state.plugins.some(x=>x.id==='liucang-longform'))await request('/api/plugins/liucang-longform','PATCH',{enabled:true});else await request('/api/plugins/catalog/liucang-longform','POST',{withCompanions:false});setPlugins(await request('/api/plugins'));},
      onRefresh:items=>{state.items=items.map(displayItemCategory);},onEdit:(id,read)=>read?openOwnItem(id):composer(ownItem(id),'',ownItem(id)?.type===LONGFORM_CHAPTER),onRestore:restoreWritingDraft}));
  }
  if(state.page==='questions'){
    main.innerHTML='<div id="questions-workspace"></div>';
    const host=main.firstElementChild;
    loadWorkspace(host, './questions.js', ({ mountQuestions }) => mountQuestions(host,{items:state.items,enabled:hasCapability(registry,'questions'),request,notify:toast,onNew:()=>composer(null,'liucang-questions/question',true),onEdit:id=>composer(ownItem(id),'',true),onOpen:id=>ownItem(id)?openOwnItem(id):openBookWriting(id),onWrite:writeFromQuestion,onVersion:q=>{const item=ownItem(q.id);if(item){item.contentVersion=q.contentVersion;item.updated=q.updated;}}}));
  }
  if (['writing','articles'].includes(state.page)) {
    const articles = state.page === 'articles';
    const returnToShelf = articles ? action('返回收藏列表', 'left', 'navigate', 'quiet', `data-page="library" data-scope="${shelfScopes().has(`type:${ARTICLE}`) ? `type:${ARTICLE}` : ALL_SHELF}"`) : '';
    const writingLinks = articles ? returnToShelf : [
      registry.get(COLLECTION_TYPE,LONGFORM_PROJECT) && action('长篇著作','book','navigate','quiet','data-page="longform"'),
      hasQuestionsWorkspace() && action('问题页','note','navigate','quiet','data-page="questions"')
    ].filter(Boolean).join('');
    main.innerHTML = '<div id="writing-workspace"></div>';
    loadWorkspace($('#writing-workspace'), './writing-workspace.js', ({ mountWritingWorkspace }, host) => mountWritingWorkspace(host, { mode: articles ? 'articles' : 'writing', items: state.items, enabled: Boolean(registry.get(COLLECTION_TYPE, articles ? ARTICLE : ESSAY)), researchEnabled: hasCapability(registry, 'research'), comparisonEnabled:hasCapability(registry,'comparative-writing'),
      relatedNavigation: writingLinks, account: state.user.id, request, notify: toast, onNew: startManuscript, onOpen: openOwnItem, onEdit: id => composer(ownItem(id), '', true), onRestore: restoreWritingDraft,
      onResearch: researchModal, onEnable: research => enableWriting(articles, research), onManual: () => composer(null, ARTICLE) }));
  }
  document.title = state.page !== 'home' ? `${pages[state.page][0]} · 回写 Writurn` : '回写 Writurn · 我的收藏空间';
  if (state.page === 'home') {
    main.innerHTML = extensionShell('home', registry, state.presentationPreferences?.home, home(), {
      editing: state.homeEditing,
      toolbar: collectionActions(state.items.length > state.bookGroups.length),
    });
    startPresentation('home');
  }
  if (state.page === 'library') {
    const type = state.scope.startsWith('type:') ? state.scope.slice(5) : '';
    const kind = kindForType(type);
    const kinds = importKinds();
    const mediaEnabled = kinds.includes(kind);
    const name = escape(shelfScopes().get(state.scope)?.name || '收藏');
    const add = state.scope === ALL_SHELF ? action('添加收藏', 'plus', 'new', 'primary')
      : type === ARTICLE ? action('检索与收录', 'search', 'navigate', 'primary', 'data-page="articles"')
      : mediaEnabled && ['book','film'].includes(kind) ? action(`搜索添加${name}`, 'search', 'search-add-media', 'primary', `data-kind="${kind}"`)
        : registry.get(COLLECTION_TYPE, type) ? action(type === ESSAY ? '写一篇随笔' : `添加${name}`, type === ESSAY ? 'edit' : 'plus', 'compose-type', 'primary', `data-type="${escape(type)}"`) : '';
    const importLabel = { book: '批量迁移书单', film: '批量迁移片单', music: '导入音乐收藏' }[kind];
    const imports = mediaEnabled || (state.scope === ALL_SHELF && kinds.length) ? [
      action(importLabel || '导入收藏', 'upload', 'import-items', 'secondary', mediaEnabled ? `data-kind="${kind}"` : ''),
      kind === 'book' ? action('导入阅读记录', 'note', 'import-items', 'secondary', 'data-kind="book" data-provider="reading"') : '',
      action('补全导入资料', 'layers', 'repair-imports', 'quiet'),
    ].join('') : '';
    const cover = state.scope !== ALL_SHELF
      ? action('<span class="cover-action-wide">修改分类封面</span><span class="cover-action-compact" aria-hidden="true">封面</span>', 'edit', 'category-cover', 'quiet', 'aria-label="修改分类封面"')
      : '';
    const tools = `${add}${imports ? `<details class="action-fold collection-transfer"><summary>导入与整理</summary><div class="fold-content">${imports}</div></details>` : ''}${cover}`;
    main.innerHTML = pageTitle(state.scope === ALL_SHELF ? '全部收藏' : name, '<span id="shelf-count" aria-live="polite"></span>', tools) + shelf();
    const tabs = main.querySelector('.shelf-tools .tabs');
    if (tabs.scrollWidth > tabs.clientWidth) {
      const selected = tabs.querySelector('.selected')?.getBoundingClientRect();
      const visible = tabs.getBoundingClientRect();
      if (selected && selected.right > visible.right) tabs.scrollLeft += selected.right - visible.right;
    }
    if (kind === 'film') loadFilmOverview();
  }
  if (state.page === 'people') main.innerHTML = peoplePage();
  if (state.page === 'agent') {
    main.innerHTML = '<div id="agent-workspace"><p class="muted">正在打开 Agent 工作台…</p></div>';
    const agentHost=$('#agent-workspace');
    loadWorkspace(agentHost, './agent-studio.js', ({ mountAgentStudio }) => { disposeAgent = mountAgentStudio(agentHost, { enabled: hasCapability(registry, 'agent'), research: hasCapability(registry, 'research'), registry, items: state.items, request,
      onDraft: draft => {
        if (!registry.get(COLLECTION_TYPE, ESSAY)) throw new Error('请先在插件中心安装并启用随笔插件，再将结果送入写作室；也可先下载 Markdown。');
        composer(null, ESSAY, true);
        const form = dialog.querySelector('form');
        form.elements.title.value = draft.title || 'Agent 文稿'; form.elements.body.value = draft.body; form.elements.bodyFormat.value = MARKDOWN;
        updateBodyPreview(form); form.elements.body.dispatchEvent(new Event('input', { bubbles: true }));
      } }); });
  }
  if (state.page === 'plugins') {
    main.innerHTML = pluginPage();
    const guide = main.querySelector('[data-plugin-guide]');
    if (guide) loadWorkspace(guide, './plugin-guide.js', module => {
      pluginTutorial = module;
      guide.innerHTML = module.pluginGuide();
    });
  }
  if (state.page === 'room') {
    if (!registry.list(ROOM_CONTRACT).length) main.innerHTML = pageTitle('一间自己的房间', '陈列书、电影与唱片，保存属于自己的生活角落。', action('安装或启用房间', 'plus', 'enable-room', 'primary'));
    else {
      if (!document.querySelector('link[data-room-style]')) { const link=document.createElement('link');link.rel='stylesheet';link.href='/room.css';link.dataset.roomStyle='';document.head.append(link); }
      main.innerHTML='<div id="room-studio"><p class="muted">正在打开房间…</p></div>';
      const studio=main.querySelector('#room-studio');
      loadWorkspace(studio, './room-studio.js', module => module.mountRoom(studio,{items:state.items,request,onOpen:openOwnItem,notify:toast,musicState:registry.list(COLLECTION_TYPE).some(type=>type.catalog?.kind==='music'||type.key.endsWith('/music'))?'enabled':state.plugins.some(p=>p.id==='liucang-music')?'disabled':'missing',startup:roomHomeEnabled(),onStartup:enabled=>setRoomHome(enabled)}));
    }
  }
  if (state.page === 'api') main.innerHTML = apiPage();
  if (state.page === 'developer') {
    main.innerHTML = '<div data-docs-page></div>';
    mountDocs(main.firstElementChild);
  }
  if (state.page === 'bookExport') {
    const enabled = registry.list(COLLECTION_EXPORT).length || registry.list(BOOK_EXPORT).length;
    const enable = enabled ? '' : action(state.plugins.some(plugin => plugin.id === EXPORT_PLUGIN) ? '启用收藏导出' : '安装收藏导出', 'plus', 'enable-book-export', 'primary');
    const sample = '<a class="button secondary" target="_blank" rel="noopener" href="/export?sample=cinema">试读样刊 ↗</a>';
    const heading = primary => pageTitle('收藏导出', '制作专题选刊、年度报告或榜单。', primary + sample);
    main.innerHTML = heading(enable) +
      (enabled ? '<div id="book-export-studio"><p class="muted" role="status">正在整理收藏…</p></div>' :
        `<section class="export-entry"><div><h2>收藏成册</h2><p>把文章与作品编成可阅读的网页或手机图册。</p></div>
          <figure><img src="${EXPORT_ART}" alt=""></figure></section>`);
    const studio = $('#book-export-studio');
    const exportScope = state.exportScopeHint;
    const loadingHeading = main.firstElementChild;
    if (studio) loadWorkspace(studio, './book-export-studio.js', async ({ mountBookExport }) => {
      await mountBookExport(studio, state, {
        request, downloadFile, notify: toast, currentYear: localToday().slice(0, 4), registry, scopes: shelfScopes(), heading,
        entryScope: exportScope, statusLabels: key => itemStatusLabels({ type: key.startsWith('type:') ? key.slice(5) : '' }),
      });
      if (studio.isConnected) loadingHeading.remove();
    });
    if (studio) delete state.exportScopeHint;
  }
  if (state.page === 'settings') {
    main.innerHTML = appearancePage();
    updateAppearancePreview($('#appearance-form'));
    renderLayoutChoices($('#layout-form'));
  }
  renderCards();
}

const row = (glyph, title, subtitle, controls = '') => `<div class="panel-row"><span class="metric-icon">${icon(glyph, 20)}</span><div class="row-label"><strong>${title}</strong><small>${subtitle}</small></div><div class="row-controls">${controls}</div></div>`;

function friendActions(person) {
  const attrs = `data-id="${escape(person.id)}"`;
  const controls = person.state === 'friend' ? action('查看收藏', 'right', 'friend-items', 'secondary', attrs) : person.state === 'received' ? action('接受', 'check', 'accept', 'secondary', attrs) : '';
  const manage = action(person.state === 'friend' ? '移除好友' : person.state === 'sent' ? '取消申请' : '忽略', '', 'remove-person', 'quiet', attrs);
  return person.state === 'friend' ? controls + `<details class="action-fold friend-actions" name="friend-actions"><summary aria-label="${escape(person.name)}的更多操作">更多</summary><div class="fold-content">${manage}</div></details>` : controls + manage;
}

const openShare = share => `<a class="button secondary" href="/s/${escape(share.id)}">打开分享 ${icon('right', 14)}</a>`;

function peoplePage() {
  if (state.friend) return `${pageTitle(`${escape(state.friend.person.name)}的收藏`, `@${escape(state.friend.person.handle)}`, action('返回好友列表', 'left', 'navigate', 'secondary', 'data-page="people"'))}${state.friend.items.length ? grid(state.friend.items, DEFAULT_SHELF, 'friend') : empty('library', '暂无可见收藏', '好友公开或设为好友可见的收藏会出现在这里。')}`;
  const sources = {
    friends: {
      name: '我的好友', rows: state.people, empty: empty('people', '还没有好友', '通过用户名添加使用同一个回写实例的好友。'),
      values: person => ({ name: person.name, handle: person.handle, state: friendshipLabels[person.state] }),
      standard: person => row('people', escape(person.name), `@${escape(person.handle)} · ${friendshipLabels[person.state]}`, friendActions(person)),
      wrap: (person, html) => `<article class="layout-social-entry" aria-label="${escape(person.name)}">${html}<div class="layout-entry-actions">${friendActions(person)}</div></article>`,
    },
    shares: {
      name: '收到的分享', rows: state.inbox, empty: empty('share', '还没有收到分享', '好友发送的收藏会显示在这里。'),
      values: share => ({ title: share.title, sender: share.name, date: dateText(share.created), message: share.message }),
      standard: share => row('share', escape(share.title), `${escape(share.name)} · ${dateText(share.created)}${share.message ? ` · ${escape(share.message)}` : ''}`, openShare(share)),
      wrap: (share, html) => `<article class="layout-social-entry" aria-label="${escape(share.title)}">${html}<div class="layout-entry-actions">${openShare(share)}</div></article>`,
    },
  };
  for (const source of Object.values(sources)) {
    source.batches = source.rows.length ? [{ rows: source.rows }] : [];
    source.slot = () => `<section class="subsection"><h2>${source.name}</h2>${source.rows.length ? `<div class="panel">${source.rows.map(source.standard).join('')}</div>` : source.empty}</section>`;
  }
  const resolved = resolvePageLayout(registry, state.layoutPreferences, 'people');
  const content = withPageLayout(resolved, sources, () => `<div class="social-shelves">${Object.values(sources).map(source => source.slot()).join('')}</div>`);
  return pageTitle('好友分享', '查看好友的收藏和收到的分享。', action('添加好友', 'plus', 'invite', 'primary')) + content;
}

const pluginBrowser = { view: '', query: '', group: '' };
const pluginGroups = [
  ['收藏与资料', 'library'], ['写作与研究', 'edit'], ['展示与分享', 'share'], ['导入与连接', 'link'],
  ['其他官方插件', 'puzzle'], ['自定义与变体', 'layers'],
];
function pluginEntries(view) {
  const locals = new Map(state.plugins.map(plugin => [plugin.id, plugin]));
  const offers = new Map(state.catalog.map(plugin => [plugin.id, plugin]));
  return (view === 'installed' ? state.plugins : state.catalog.filter(plugin => !locals.has(plugin.id))).map(plugin => {
    const official = isOfficialPlugin(plugin.id);
    const group = official ? pluginGroups.find(([name]) => name === (offers.get(plugin.id)?.group || (plugin.id === 'liucang-writing' ? '写作与研究' : ''))) || pluginGroups.at(-2) : pluginGroups.at(-1);
    return { plugin: articlePluginLabel(plugin), group, offer: offers.get(plugin.id), local: locals.get(plugin.id) };
  });
}

function pluginCard({ plugin, offer, local }) {
  const { id, name } = plugin;
  const attrs = `data-id="${escape(id)}"`;
  const inspect = action('依赖与识别', 'layers', 'inspect-plugin', 'quiet', attrs);
  const waiting = local?.enabled && registry.explain(id).status === 'waiting';
  const status = !local ? '' : !local.enabled ? '已停用' : waiting ? '等待依赖' : '已启用';
  const metadata = [`${offer || isOfficialPlugin(id) ? '官方' : plugin.derivedFrom ? '变体' : '自定义'} v${escape(plugin.version)}`];
  if (plugin.derivedFrom) {
    const base = state.catalog.find(entry => entry.id === plugin.derivedFrom.id);
    metadata.push(`基于 ${escape(base?.name || plugin.derivedFrom.id)} v${escape(plugin.derivedFrom.version)}`);
  }
  let primary = '';
  const more = [];
  if (!local) primary = action('安装', 'plus', 'install-official', 'secondary', attrs);
  else if (!local.enabled) primary = action('启用', 'check', 'toggle-plugin', 'secondary', attrs);
  else if (waiting) primary = action('查看依赖', 'layers', 'inspect-plugin', 'secondary', attrs);
  else {
    const destination = offer?.entry;
    const types = registry.list(COLLECTION_TYPE).filter(entry => entry.plugin === id);
    if (destination?.type && !registry.get(COLLECTION_TYPE, destination.type)) {
      primary = action('查看配套分类', '', 'navigate', 'secondary', `data-page="plugins" data-plugin-id="${escape(destination.type.split('/')[0])}"`);
    } else if (destination) {
      const scope = destination.type ? ` data-scope="type:${escape(destination.type)}"` : '';
      primary = action(escape(destination.label), '', 'navigate', 'secondary', `data-page="${escape(destination.page)}"` + scope);
    }
    else if (id === 'liucang-cloud-sync') primary = action('设置网盘', 'link', 'cloud-sync', 'secondary');
    else if (id === 'liucang-lan-sync') primary = action('连接设备', 'link', 'lan-sync', 'secondary');
    else if (types.length === 1) primary = action('查看收藏', '', 'navigate', 'secondary', `data-page="library" data-scope="type:${escape(types[0].key)}"`);
    else if (types.length) primary = action('打开收藏库', '', 'navigate', 'secondary', 'data-page="library"');
    else if (registry.list(THEME).some(entry => entry.plugin === id)) primary = action('选择主题', '', 'navigate', 'secondary', 'data-page="settings"');
    else if (registry.list(PAGE_LAYOUT).some(entry => entry.plugin === id)) primary = action('设置页面布局', '', 'layout-settings', 'secondary');
    const presentations=registry.list(PRESENTATION_EXTENSION).filter(entry=>entry.plugin===id);
    if(!primary&&presentations.length)primary=action(presentations.some(entry=>entry.target==='home')?'在首页选择':'去收藏选择阅读器','','navigate','secondary',`data-page="${presentations.some(entry=>entry.target==='home')?'home':'library'}"`);
    const tools = registry.list(SCRIPT_TOOL).filter(entry => entry.plugin === id);
    for (const tool of tools) {
      const run = action(escape(tool.name), 'code', 'run-tool', primary ? 'quiet' : 'secondary', `data-key="${escape(tool.key)}"`);
      if (primary) more.push(run);
      else primary = run;
    }
  }
  if (local && !waiting) more.push(inspect);
  if (offer) {
    more.push(`<a class="button quiet" href="${escape(offer.manifestUrl)}" download>原版清单</a>`);
    if (!offer.tool) more.push(action('创建变体', 'layers', 'fork-plugin', 'quiet', attrs));
    if (local && offer.revision && local.revision !== offer.revision) {
      metadata.push('与随应用清单不同');
      if (state.versionManagement) more.push(action('核对随应用版本', 'layers', 'preview-plugin-version', 'quiet', attrs + ' data-source="bundled"'));
      more.push(action('复制当前清单', '', 'fork-plugin', 'quiet', attrs + ' data-local="true"'));
    }
  } else if (!isOfficialPlugin(id)) more.push(action('编辑清单', 'edit', 'edit-plugin', 'quiet', attrs));
  if (state.restorablePlugins.includes(id)) more.push(action('恢复上一次清单', '', 'preview-plugin-version', 'quiet', attrs + ' data-source="previous"'));
  if (local?.enabled) more.push(action('停用', '', 'toggle-plugin', 'quiet', attrs));
  const scopeNotes = local?.enabled ? [
    ...registry.waitingViews.filter(view => view.plugin === id).map(view => `${view.name} 等待含 ${view.requires?.role} 字段角色的收藏类型`),
    ...registry.list(PAGE_LAYOUT).filter(layout => layout.plugin === id).flatMap(layout => layoutDependencies(registry, layout).map(issue => issue.message)),
  ] : [];
  const info = [...(local && offer?.location ? [offer.location] : []), ...scopeNotes];
  return `<article class="hub-card" data-plugin-id="${escape(id)}">
    <div class="hub-title"><h3>${escape(name)}</h3>${status ? `<span class="hub-status" data-ready="${local.enabled && !waiting}">${status}</span>` : ''}</div>
    <p>${escape(plugin.description || '')}</p>${info.length ? `<p class="hub-location">${info.map(escape).join(' · ')}</p>` : ''}
    <div class="hub-card-foot"><small>${metadata.join(' · ')}</small><div class="hub-actions">${primary}
    <details class="action-fold plugin-fold" name="plugin-actions"><summary aria-label="${escape(name)}的更多操作">更多</summary><div class="fold-content">${more.join('')}</div></details></div></div>
  </article>`;
}

function pluginDirectory(entries) {
  const groups = pluginGroups.map(([name]) => [name, entries.filter(entry => entry.group[0] === name).length]).filter(([, count]) => count);
  if (!groups.some(([name]) => name === pluginBrowser.group) || groups.length < 2) pluginBrowser.group = '';
  const choices = [['', entries.length], ...groups];
  const filters = groups.length < 2 ? '' : `<aside class="hub-index" aria-label="插件用途">
    <fieldset><legend>按用途浏览</legend>${choices.map(([name,count]) => `<label><input type="radio" name="hub-group" data-hub-group value="${escape(name)}" ${name === pluginBrowser.group ? 'checked' : ''}><span>${name || '全部用途'}</span><small>${count}</small></label>`).join('')}</fieldset>
    <label class="hub-index-compact"><span>按用途浏览</span><select data-hub-group>${choices.map(([name,count]) => `<option value="${escape(name)}" ${name === pluginBrowser.group ? 'selected' : ''}>${name || '全部用途'} · ${count}</option>`).join('')}</select></label></aside>`;
  return `<div class="hub-directory">${filters}<div data-plugin-results>${pluginResults(entries)}</div></div>`;
}

function pluginResults(entries = pluginEntries(pluginBrowser.view)) {
  const query = pluginBrowser.query.trim().toLowerCase();
  const matches = entries.filter(({plugin, group, offer}) => (!pluginBrowser.group || group[0] === pluginBrowser.group) && [plugin.name, plugin.description, plugin.id, group[0], offer?.location].some(value => value?.toLowerCase().includes(query)));
  if (!matches.length) {
    if (query) return empty('search', '没有匹配的插件', '试试插件名、用途或分类。', action('清除搜索', '', 'clear-plugin-search', 'secondary'));
    const installed = pluginBrowser.view === 'installed';
    return empty('puzzle', installed ? '还没有安装插件' : '官方插件已全部安装', installed ? '从你想做的事开始，选择需要的插件。' : '前往已安装查看使用位置或管理状态。', action(installed ? '去发现插件' : '查看已安装', 'arrow', 'plugin-view', 'secondary', `data-value="${installed ? 'discover' : 'installed'}"`));
  }
  return pluginGroups.map(group => {
    const members = matches.filter(entry => entry.group === group);
    return members.length ? `<section class="hub-group"><h2>${icon(group[1],19)} ${group[0]} <small>${members.length}</small></h2><div class="hub-grid">${members.map(pluginCard).join('')}</div></section>` : '';
  }).join('');
}

function pluginPage() {
  if (!pluginBrowser.view) pluginBrowser.view = state.plugins.length ? 'installed' : 'discover';
  const installed = pluginBrowser.view === 'installed';
  const guide = pluginBrowser.view === 'guide';
  const tab = (value, label, count) => action(`${label} <span>${count}</span>`, '', 'plugin-view', 'hub-tab', `data-value="${value}" aria-pressed="${pluginBrowser.view === value}"`);
  const dev = `<details class="action-fold hub-dev" name="plugin-actions"><summary>开发工具</summary><div class="fold-content">${action('导入插件', 'plus', 'install', 'quiet')}${action('组合诊断', 'layers', 'inspect-plugins', 'quiet')}${action('从段落整理示例开始', 'code', 'tool-example', 'quiet')}</div></details>`;
  return `<div class="plugin-hub">${pageTitle('插件中心', guide ? '从第一次安装，到与 Agent 一起制作自己的插件。' : installed ? '打开已启用的功能，或查看配套工具在哪里使用。' : '按用途挑选插件。安装后，可在「已安装」找到使用入口。', dev)}
    <div class="hub-toolbar"><div class="hub-tabs" role="group" aria-label="插件范围">${tab('discover','发现插件',pluginEntries('discover').length)}${tab('installed','已安装',state.plugins.length)}${action('教程与创作', 'book', 'plugin-view', 'hub-tab', `data-value="guide" aria-pressed="${guide}"`)}</div>
    ${guide ? '' : `<label class="hub-search">${icon('search',17)}<input id="plugin-search" type="search" aria-label="搜索当前范围的插件" placeholder="搜索${installed ? '已安装的' : '可安装的'}插件" value="${escape(pluginBrowser.query)}"></label>`}</div>
    ${!state.versionManagement ? '<p class="muted" role="status">本机后台仍在运行旧版。重启回写服务后，即可核对和恢复插件清单。</p>' : ''}
    ${guide ? '<div data-plugin-guide></div>' : pluginDirectory(pluginEntries(pluginBrowser.view))}</div>`;
}

function showInstalledPlugin(id) {
  if (state.page !== 'plugins') return renderPage();
  pluginBrowser.view = 'installed';
  pluginBrowser.query = '';
  pluginBrowser.group = '';
  renderPage();
  const card = document.querySelector(`[data-plugin-id="${CSS.escape(id)}"]`);
  card?.querySelector('button, summary')?.focus({ preventScroll: true });
  card?.scrollIntoView({ block: 'nearest' });
}

function appearancePage() {
  const themes = registry.list(THEME);
  const selected = state.user.theme;
  const pending = !Object.hasOwn(PALETTES, selected) && !registry.get(THEME, selected);
  const labels = { size: '正文大小', spacing: '行距', measure: '阅读宽度' };
  return `${pageTitle('外观与阅读', '调整收藏册配色和长文排版。设置随账户保存。')}
    <nav class="settings-index" aria-label="外观设置分区"><a href="#reading-appearance">主题与排版</a><a href="#page-layout-settings">页面布局</a><a href="#startup-settings">启动页</a></nav>
    <h2 id="reading-appearance" tabindex="-1" class="settings-section-title">主题与排版</h2><div class="appearance-grid">
      <form class="panel appearance-form" id="appearance-form" data-form="appearance">
        <label>收藏册主题<select name="theme">
          ${pending ? `<option value="${escape(selected)}" selected>原主题暂不可用 · ${PALETTES[''].name}</option>` : ''}
          <optgroup label="内置配色">${options(Object.fromEntries(Object.entries(PALETTES).map(([key, theme]) => [key, theme.name])), selected)}</optgroup>
          ${themes.length ? `<optgroup label="主题插件">${options(Object.fromEntries(themes.map(theme => [theme.key, theme.name])), selected)}</optgroup>` : ''}
        </select></label>
        ${pending ? '<p class="muted">重新启用原主题后会自动恢复。</p>' : ''}
        ${Object.entries(labels).map(([key, label]) => `<label>${label}<select name="${key}">${options(READING_OPTIONS[key], state.reading[key])}</select></label>`).join('')}
        ${errorMessage}<div class="dialog-footer">${action('恢复默认值', '', 'appearance-defaults', 'quiet', 'type="button"')}<button type="submit" class="button primary">保存设置</button></div>
      </form>
      <section class="panel appearance-preview" aria-label="外观预览">
        <span class="muted">阅读预览</span>
        <article class="preview-sheet"><h2>散步之后</h2>
          <div class="detail-text formatted-text"><p>傍晚沿河走了一段。回程时我记下路边那家借阅室的开放时间，想下周带一本读过的书去换。</p><p>回到家，翻出<span class="body-link">上一次的散步笔记</span>，才发现两条路线在桥下交会。</p></div>
        </article>
      </section>
    </div>${pageLayoutSettings()}
    <section class="subsection" id="startup-settings" tabindex="-1"><h2>启动页</h2><label class="room-home-option"><input type="checkbox" data-home-room ${roomHomeEnabled()?'checked':''}> 将我的房间设为首页</label><p class="muted">启用房间插件后生效，选择保存在当前浏览器与账户。</p></section>`;
}

function updateAppearancePreview(form) {
  const data = new FormData(form);
  const reading = Object.fromEntries(Object.keys(READING_OPTIONS).map(key => [key, data.get(key)]));
  applyPresentation($('.appearance-preview'), { colors: themeColors(registry, data.get('theme')), reading, style: themeStyle(registry, data.get('theme')) });
}

function pageLayoutSettings() {
  const scopes = { ...layoutSurfaces };
  for (const { key, name } of shelfScopes().values()) {
    if (key.startsWith('type:')) scopes[layoutScope(key)] = `收藏 · ${name}`;
  }
  for (const scope of Object.keys(state.layoutPreferences)) {
    if (!Object.hasOwn(scopes, scope)) scopes[scope] = `收藏 · ${scope.slice(8)}（类型暂不可用）`;
  }
  if (!Object.hasOwn(scopes, state.layoutSettingsScope)) state.layoutSettingsScope = 'library';
  return `<section class="subsection" id="page-layout-settings" tabindex="-1"><h2>页面布局</h2>
    <form class="panel layout-settings-form" id="layout-form" data-form="page-layout">
      <div class="form-grid"><label>应用范围<select name="scope">${options(scopes, state.layoutSettingsScope)}</select></label>
      <label>页面布局<select name="layout"></select></label></div>
      <p class="muted" id="layout-selection-note"></p>${errorMessage}
      <div class="dialog-footer"><span></span><button type="submit" class="button primary">保存页面布局</button></div>
    </form></section>`;
}

function renderLayoutChoices(form) {
  const scope = form.elements.scope.value;
  state.layoutSettingsScope = scope;
  const inherited = scope.startsWith('library:');
  const selected = state.layoutPreferences[scope] ?? (inherited ? '@inherit' : '');
  const choices = registry.list(PAGE_LAYOUT).filter(layout => layoutTargetMatches(layout, scope) && !layoutDependencies(registry, layout).length);
  const values = { ...(inherited ? { '@inherit': '跟随全部收藏' } : {}), '': '内置布局', ...Object.fromEntries(choices.map(layout => [layout.key, layout.name])) };
  const pending = !Object.hasOwn(values, selected);
  form.elements.layout.innerHTML = `${pending ? '<option selected disabled>首选布局暂不可用</option>' : ''}${options(values, selected)}`;
  form.querySelector('#layout-selection-note').textContent = pending ? '正在使用备用布局，重新启用原布局及其依赖后会恢复。'
    : choices.length ? '此设置只影响当前账户，以及这里选择的页面。' : '插件中心可导入含页面布局声明的清单。';
  form.querySelector('[type="submit"]').disabled = pending;
}

function shelfSettingsModal() {
  const scope = state.scope;
  const current = shelfSettings(state.shelfPreferences, scope);
  const { fields, groups } = shelfControls(registry, scope);
  const groupOptions = Object.fromEntries(groups.map(({ key, label, type }) => [key, `${label}${scope === ALL_SHELF && type ? '（仅适用类型）' : ''}`]));
  if (!Object.hasOwn(groupOptions, current.group)) groupOptions[current.group] = '原分组暂不可用 · 不分组';
  const custom = resolvePageLayout(registry, state.layoutPreferences, layoutScope(scope)).layout;
  modal(`自定义排版 · ${escape(shelfScopes().get(scope).name)}`, shelfDesigner({
    scope, current, fields, groupOptions, layoutName: custom?.name, options, errorMessage,
  }), true);
  dialog.classList.add('shelf-design-dialog');
  const form = dialog.querySelector('form');
  form.unavailableFields = current.fields.filter(key => !fields.some(field => field.key === key));
  const groupIds = new Set(state.bookGroups.map(group => group.id));
  const sample = shelfEditions(state.items.filter(item => !groupIds.has(item.id) && (scope === ALL_SHELF || itemShelf(item) === scope)));
  const inherited = { ...state.shelfPreferences };
  delete inherited[scope];
  form.shelfDefaults = shelfSettings(inherited, scope);
  bindShelfDesigner(form, sample, grid);
}

const shelfSaves = new Map();
async function saveShelf(scope, changes, replace = false) {
  const account = state.user.id;
  const key = `${account}/${scope}`;
  const operation = (shelfSaves.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => {
    if (state.user?.id !== account) return;
    const { settings } = await request('/api/shelf-preferences', 'PATCH', { scope, changes, replace });
    if (state.user?.id !== account) return;
    if (settings) state.shelfPreferences[scope] = settings;
    else delete state.shelfPreferences[scope];
  });
  shelfSaves.set(key, operation);
  try { await operation; }
  finally { if (shelfSaves.get(key) === operation) shelfSaves.delete(key); }
}

function apiPage() {
  const keys = state.tokens.map(token => row('key', escape(token.name), `${token.private ? '全部可见范围' : '仅公开收藏'} · ${token.notes ? '含正文和扩展字段' : '仅元数据'} · ${escape(token.expires.slice(0, 10))} 到期`,
    action('撤销', '', 'revoke-token', 'secondary', `data-id="${escape(token.id)}"`))).join('');
  return `${pageTitle('数据与 API', '下载收藏数据，或授权其他工具按需读取。')}
    <section class="subsection"><h2>下载数据</h2><div class="panel">${row('library', '收藏 JSON', '包含收藏正文和扩展字段，可交给自己的工具处理。', action('导出收藏', '', 'export', 'secondary'))}</div></section>
    <section class="subsection"><div class="section-heading"><h2>只读 API</h2>${action('新建密钥', 'plus', 'token', 'secondary')}</div>
      <div class="panel">${row('code', '读取收藏', '<code>GET /api/v1/items</code> · 支持日期、分类和分页', action('查看用法', 'right', 'api-help', 'quiet'))}</div>
      <h3 class="api-keys-heading">访问密钥</h3>${keys ? `<div class="panel">${keys}</div>` : '<p class="muted">还没有访问密钥。创建时可以选择有效期和可读取的内容。</p>'}</section>`;
}

let detailRequest = 0;
let inspectorReturnFocus;
let inspectorBackdropPointer = null;
function modal(title, html, wide = false) {
  disposeReaderPresentation?.(); disposeReaderPresentation=undefined;readerPresentationTurn++;
  dialog.querySelector(writingForm)?.writingDraft?.leave();
  dialog.querySelector(writingForm)?.stopWritingToolbar?.();
  dialog.querySelector('.writing-export-panel')?.exportCleanup?.();
  toolJob?.abort(); toolJob = undefined;
  detailRequest++;
  inspectorBackdropPointer = null;
  delete dialog.dataset.item;delete dialog.dataset.presentationDocument;
  filmTicketEditor?.closeFilmTicketEditor(dialog.querySelector('form[data-form="film-viewing"]'));
  dialog.className = wide ? 'wide' : '';
  dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${title}</h2>${iconButton('关闭', 'close', 'close')}</div><div class="dialog-body">${html}</div>`;
  if (!dialog.open) dialog.showModal();
  document.dispatchEvent(new Event('presentation-surface-change'));
  dialog.querySelector('[autofocus]')?.focus({ preventScroll: true });
}

const options = (values, selected) => Object.entries(values).map(([key, label]) => `<option value="${escape(key)}" ${key === selected ? 'selected' : ''}>${escape(label)}</option>`).join('');
const footer = (label, helper = '') => `<div class="dialog-footer">${helper}<button type="submit" class="button primary">${label}</button></div>`;
const errorMessage = '<p class="form-error" role="alert" hidden></p>';

const templateFieldKinds = { text: '文本', number: '数字', date: '日期', url: '网址', select: '单选' };
const pluginManifest = ({ enabled, revision, ...spec }) => spec;

function updatePluginTemplate(form) {
  const section = form.querySelector('#plugin-template');
  let draft;
  try { draft = JSON.parse(form.elements.manifest.value); } catch { /* 草稿可能尚未写完。 */ }
  if (form.elements.variantName && draft && typeof draft === 'object') {
    if (typeof draft.name === 'string') form.elements.variantName.value = draft.name;
    form.querySelector('[data-variant-id]').textContent = typeof draft.id === 'string' ? draft.id : '';
  }
  const definitions = draft?.manifestVersion === 2 ? draft.contributes : draft?.types;
  const types = Array.isArray(definitions) ? definitions.filter(entry => entry && typeof entry.id === 'string' &&
    (draft.manifestVersion === 1 || entry.contract === COLLECTION_TYPE)) : [];
  section.hidden = !types.length;
  if (section.hidden) return {};
  const picker = form.elements.templateType;
  const previous = picker.value;
  picker.innerHTML = options(Object.fromEntries(types.map(type => [type.id, type.name || type.id])), previous);
  const type = types.find(entry => entry.id === picker.value);
  const fields = Array.isArray(type?.fields) ? type.fields : [];
  section.querySelector('#template-fields').innerHTML = fields.map(field =>
    `<span>${escape(field?.name || field?.id)} · ${escape(templateFieldKinds[field?.kind] || field?.kind)}${field?.required ? ' · 必填' : ''}</span>`).join('');
  section.querySelector('[data-template-options]').hidden = form.elements.templateKind.value !== 'select';
  return { draft, type };
}

function addPluginField(form) {
  const { draft, type } = updatePluginTemplate(form);
  if (!type) throw new Error('请先选择一个有效的收藏类型');
  if (type.fields === undefined) type.fields = [];
  if (!Array.isArray(type.fields) || type.fields.length >= 20) throw new Error('每个收藏类型最多包含 20 个字段');
  const { templateName, templateId, templateKind, templateOptions, templateRequired } = form.elements;
  const name = templateName.value.trim();
  if (!name) { templateName.focus(); throw new Error('请输入字段名称'); }
  if (type.fields.some(field => field?.name === name)) throw new Error('该模板已经有同名字段');
  const ids = new Set(type.fields.map(field => field?.id));
  let id = templateId.value.trim();
  if (!id) {
    let next = 1;
    do { id = `field-${next++}`; } while (ids.has(id));
  }
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw new Error('字段 ID 须用小写字母开头，可包含数字和连字符');
  if (ids.has(id)) throw new Error('该模板已经有相同 ID 的字段');
  const field = { id, name, kind: templateKind.value, required: templateRequired.checked };
  if (field.kind === 'select') {
    const labels = templateOptions.value.split(/\r?\n/).map(label => label.trim()).filter(Boolean);
    if (!labels.length || labels.length > 30 || labels.some(label => label.length > 48)) throw new Error('请填写 1 至 30 行选项名称，每行最多 48 字');
    field.options = [...new Set(labels)].map((label, index) => ({ id: `option-${index + 1}`, name: label }));
  }
  type.fields.push(field);
  form.elements.manifest.value = JSON.stringify(draft, null, 2);
  templateName.value = templateId.value = templateOptions.value = '';
  templateRequired.checked = false;
  clearPluginReview(form);
  updatePluginTemplate(form);
  templateName.focus();
  toast('已加入字段模板');
}

function pluginEditor(plugin, newDraft) {
  const draft = newDraft ?? (plugin && pluginManifest(plugin));
  const text = draft ? JSON.stringify(draft, null, 2) : '';
  modal(newDraft ? '创建插件变体' : plugin ? `编辑插件 · ${escape(plugin.name)}` : '导入插件', `
    <form data-form="plugin" data-id="${escape(plugin?.id)}" data-revision="${escape(plugin?.revision)}">
      ${newDraft ? `<label>变体名称<input name="variantName" maxlength="48" value="${escape(newDraft.name)}" required></label>
        <p class="muted">独立 ID <code data-variant-id>${escape(newDraft.id)}</code> · 可与官方插件一起启用。</p>` : '<label>选择清单文件<input name="file" type="file" accept=".json,application/json"></label>'}
      <details class="extra" id="plugin-template" ${draft ? 'open' : ''} hidden><summary>收藏字段模板 ${icon('down', 15)}</summary>
        <div class="extra-fields">
          <label>收藏类型<select name="templateType"></select></label>
          <div class="tag-list" id="template-fields" aria-label="模板已有字段"></div>
          <div class="form-grid"><label>字段名称<input name="templateName" maxlength="48" placeholder="例如 译者"></label>
            <label>字段类型<select name="templateKind">${options(templateFieldKinds, 'text')}</select></label></div>
          <label>字段 ID（可选）<input name="templateId" maxlength="40" placeholder="留空则自动生成"></label>
          <label data-template-options hidden>选项名称<textarea name="templateOptions" rows="3" placeholder="每行一个选项"></textarea></label>
          <label class="checkbox"><input type="checkbox" name="templateRequired">设为必填</label>
          <div>${action('添加字段', 'plus', 'add-plugin-field', 'secondary', 'type="button"')}</div>
        </div>
      </details>
      <details class="extra" ${newDraft ? '' : 'open'}><summary>插件清单 JSON ${icon('down', 15)}</summary>
        <div class="extra-fields"><textarea aria-label="插件清单" name="manifest" rows="9" placeholder='{ "manifestVersion": 2, … }' spellcheck="false">${escape(text)}</textarea></div>
      </details>
      <details class="extra" ${draft ? '' : 'open'}><summary>对照其他来源的插件 ${icon('down', 15)}</summary><div class="extra-fields">
        <p class="muted">已安装插件会自动参与检查。也可以选择官方或其他作者的 JSON 清单来模拟组合。</p>
        <label class="checkbox"><input name="includeBundled" type="checkbox">同时对照回写官方插件和参考清单</label>
        <label>对照清单（最多 8 份）<input name="references" type="file" multiple accept=".json,application/json"></label>
        <div class="tag-list"><a class="source" href="/examples/rankable-collections.json" download>示例收藏类型</a><a class="source" href="/examples/shared-ranking.json" download>示例共享分组</a></div>
      </div></details>
      ${errorMessage}<div id="plugin-check" class="plugin-check" aria-live="polite" hidden></div>
      ${footer(plugin ? '保存修改' : newDraft ? '安装变体' : '安装插件', `<div>${action('检查清单', '', 'check-plugin', 'secondary', 'type="button"')}${action('下载草稿', '', 'download-plugin', 'quiet', 'type="button"')}</div>`)}</form>`, true);
  updatePluginTemplate(dialog.querySelector('form'));
}

function showPluginReview(form, result, references, note = '') {
  const output = form.querySelector('#plugin-check');
  const summary = result.compatible ? '清单符合宿主要求' : '有问题需要修正';
  const issues = result.diagnostics.map(issue => {
    const reference = /^\/references\/(\d+)/.exec(issue.path);
    const file = reference ? `${escape(references[Number(reference[1])])} · ` : '';
    return `<li class="${issue.severity}"><strong>${issue.severity === 'error' ? '错误' : '提示'} · ${escape(issue.message)}</strong><code>${file}${escape(issue.path)}</code><small>${escape(issue.hint)}</small></li>`;
  });
  const matches = (result.bindings || []).map(binding => {
    const use = binding.layout ? `页面布局 · ${layoutSurfaces[binding.layout]}` : binding.formats ? `正文格式 ${binding.formats.map(format => DOCUMENT_FORMATS[format]).join('、')}` : `字段 ${binding.field}`;
    return `<li><strong>${escape(binding.provider)} → ${escape(binding.type)}</strong><small>${escape(use)}${binding.comparisonOnly ? ' · 对照场景可用' : ' · 当前组合可用'}</small></li>`;
  });
  output.innerHTML = `<strong>${summary}</strong>${note ? `<p>${escape(note)}</p>` : ''}${issues.length ? `<ul>${issues.join('')}</ul>` : ''}${matches.length ? `<h3>可组合的能力</h3><ul>${matches.join('')}</ul>` : ''}`;
  output.hidden = false;
}

async function checkDraft(form) {
  const text = form.elements.manifest.value;
  const files = [...form.elements.references.files];
  const includeBundled = form.elements.includeBundled.checked;
  if (files.length > 8) throw new Error('一次最多对照 8 份清单');
  const draft = readManifest(text);
  const references = await Promise.all(files.map(async file => {
    if (file.size > 100_000) throw new Error(`${file.name} 超过 100 KB`);
    try { return JSON.parse(await file.text()); } catch { throw new Error(`${file.name} 不是有效的 JSON 清单`); }
  }));
  const editing = form.dataset.id ? { pluginId: form.dataset.id, revision: form.dataset.revision } : {};
  const result = await request('/api/plugins/validate', 'POST', { draft, references, includeBundled, ...editing });
  if (!form.isConnected || !dialog.open || text !== form.elements.manifest.value || includeBundled !== form.elements.includeBundled.checked ||
    files.some((file, index) => file !== form.elements.references.files[index]) || files.length !== form.elements.references.files.length) return null;
  return { draft, result, sources: [...files.map(file => file.name), ...result.bundledReferences] };
}

function clearPluginReview(form) {
  form.querySelector('#plugin-check').hidden = true;
  form.querySelector('.form-error').hidden = true;
  delete form.dataset.confirmBindings;
}

function fieldsHtml(type, values) {
  return (type?.fields || []).map(field => {
    const name = escape(field.id);
    const value = values[field.id] ?? '';
    const required = field.required ? 'required' : '';
    const input = field.kind === 'select'
      ? `<select name="ext-${name}" ${required}><option value="">请选择</option>${options(Object.fromEntries(field.options.map(option => [option.id, option.name])), value)}</select>`
      : field.id === 'abstract' && field.kind === 'text' ? `<textarea name="ext-${name}" rows="5" maxlength="2000" ${required}>${escape(value)}</textarea>`
      : `<input name="ext-${name}" type="${field.kind}" value="${escape(value)}" ${required} ${field.kind === 'number' ? 'step="any"' : 'maxlength="2000"'}>`;
    return `<label>${escape(field.name)}${input}</label>`;
  }).join('');
}

function writingField(format, itemForm = false) {
  const unknown = format && !Object.hasOwn(DOCUMENT_FORMATS, format);
  const symbols = { heading: 'H', bold: '<b>B</b>', italic: '<i>I</i>', highlight: '<mark>A</mark>', quote: '“', list: '☷', numbered: '1.', code: '&lt;/&gt;', math:'𝑓', equation:'∑' };
  const views = { live: '实时', edit: '源码', preview: '预览', split: '对照' };
  return `<section class="writing-field" aria-labelledby="body-label">
    <div class="editor-bar"><div class="writing-heading"><label for="body-source" id="body-label">正文或备注</label><div class="writing-view-controls">
      <div class="writing-revisions" role="group" aria-label="正文编辑历史">
        <button type="button" class="icon-button" data-writing-revision="undo" aria-label="撤销正文修改" title="撤销正文修改 · Ctrl / ⌘ Z" disabled>${icon('undo', 17)}</button>
        <button type="button" class="icon-button" data-writing-revision="redo" aria-label="重做正文修改" title="重做正文修改 · Ctrl / ⌘ ⇧ Z" disabled>${icon('redo', 17)}</button>
      </div>
      <label class="editor-view-choice" ${unknown ? 'hidden' : ''}><span>视图</span><select data-editor-view aria-label="文稿视图">${Object.entries(views).map(([view,label]) => `<option value="${view}">${label}</option>`).join('')}</select></label>
      ${action('<span>插入链接</span>', 'link', 'toggle-citation', 'quiet', 'type="button" aria-label="插入链接" title="插入链接 · Ctrl / ⌘ K" aria-controls="citation-picker" aria-expanded="false"')}
      ${action('写作大窗', 'expand', 'writing-space', 'quiet', 'type="button"')}
      <button type="button" class="button quiet editor-tools-toggle" data-action="toggle-writing-tools" aria-expanded="false" aria-controls="editor-options-body">写作工具 ${icon('down',14)}</button>
    </div></div>
    <div id="editor-options-body" class="editor-options-body" hidden>
    <div id="writing-tools" class="writing-tools" ${unknown ? 'hidden' : ''}>
      <div class="format-tools" role="group" aria-label="格式">${Object.entries(WRITING_COMMANDS).map(([kind, label]) =>
        `<button type="button" class="format-button" data-action="format-body" data-format="${kind}" aria-label="${label}" title="${label}${kind === 'bold' ? ' · Ctrl / ⌘ B' : kind === 'italic' ? ' · Ctrl / ⌘ I' : ''}">${symbols[kind]}</button>`).join('')}</div>
    </div>
    <details class="action-fold editor-options-menu" name="editor-options"><summary aria-label="排版与插入"><span>排版与插入</span><span class="compact-tool-label" aria-hidden="true">排版</span></summary>
    <div class="fold-content">
    <div class="writing-layout-bar"><label class="writing-format writer-palette">纸面配色<select data-writing-palette aria-label="纸面配色"><option value="theme">跟随主题</option><option value="white">白色</option><option value="eye">护眼</option><option value="dark">关灯</option></select></label><label class="writing-format">内容排版<select data-document-columns><option value="1">单栏正文</option><option value="2">双栏正文</option></select></label>
      <label class="writing-format" ${unknown ? 'hidden' : ''}>正文格式<select name="bodyFormat">${unknown ? `<option value="${escape(format)}">${escape(format)}</option>` : options(DOCUMENT_FORMATS, format || MARKDOWN)}</select></label></div>
    <div class="editor-insert-actions">${action('插入公式', '', 'writing-math', 'quiet', 'type="button" aria-haspopup="dialog"')}${action('插入图片', 'plus', 'writing-image', 'quiet', 'type="button"')}${action('导入文稿', 'upload', 'pick-document', 'quiet', 'type="button"')}</div>
    <label class="writing-toolbar-pin" hidden><input type="checkbox" data-writing-pin> 固定工具栏</label>
    </div></details></div>
    <section class="writing-image-panel" hidden aria-label="插入正文图片"><div class="writing-heading"><strong>插入图片</strong><button type="button" class="button quiet" data-action="cancel-writing-image">收起</button></div><p class="muted">可上传、粘贴或拖入 JPG、PNG、WebP（单张 5 MB 以内），也可使用图片网址。</p><button type="button" class="button secondary" data-action="writing-image-library">我的图片</button><div class="writing-image-library" hidden></div><label>本地图片<input type="file" data-writing-image-file accept="image/png,image/jpeg,image/webp"></label><div class="image-url-row"><label>图片网址<input type="url" data-writing-image-url placeholder="https://…"></label><button type="button" class="button secondary" data-action="preview-writing-image">预览链接</button></div><label>图片说明<input data-writing-image-caption maxlength="300" placeholder="可选，同时用作图片替代文字"></label><div class="form-grid"><label>图片占栏<select data-writing-image-span><option value="column">单栏插入</option><option value="all">横跨两栏</option></select></label><label>显示宽度<select data-writing-image-width><option value="100">整行</option><option value="75">四分之三</option><option value="50">半幅</option><option value="25">四分之一</option></select></label><label>对齐方式<select data-writing-image-align><option value="center">居中</option><option value="left">靠左</option><option value="right">靠右</option></select></label></div><figure class="writing-image-preview" hidden><img alt="待插入图片预览" referrerpolicy="no-referrer"><figcaption></figcaption></figure><div class="image-flow-demo" hidden aria-label="图片占栏预览"></div><button type="button" class="button primary" data-action="insert-writing-image">插入正文</button><p class="muted">本地图片随草稿保留，分享时随正文权限开放。外链图片依赖原网站；下载 Markdown 不打包图片文件。</p></section>
    <input id="document-file" type="file" accept=".docx,.pdf,.txt,.md,.markdown" hidden>
    <section id="document-import" class="document-import" aria-label="文稿导入预览" hidden>
      <div class="writing-heading"><strong>导入预览</strong>${action('取消', '', 'cancel-document', 'quiet', 'type="button"')}</div>
      <p id="document-import-status" class="muted" aria-live="polite"></p>
      <div id="document-import-preview" class="detail-text writing-preview" hidden></div>
      <div id="document-import-actions" class="writing-view-controls" hidden>${action('追加到正文', '', 'apply-document', 'primary', 'type="button" data-mode="append"')}${action('替换正文…', '', 'apply-document', 'secondary', 'type="button" data-mode="replace"')}</div>
    </section>
    <div id="citation-picker" class="citation-picker" hidden>
      <label>链接文字（可选）<input id="citation-label" maxlength="180" placeholder="引用的文字"></label>
      <div class="citation-web"><label>网页链接<input id="citation-url" type="text" inputmode="url" maxlength="2048" placeholder="https://…"></label>${action('插入网页', '', 'insert-web-link', 'secondary', 'type="button"')}</div>
      <label>引用收藏或书籍分组<input id="citation-filter" type="search" placeholder="搜索标题、分类或标签"></label>
      <div id="citation-results" class="citation-results"></div>
      <p id="citation-error" class="form-error" role="alert" hidden></p>
    </div>
    </div>
    <div class="draft-status-bar"><output data-draft-status role="status">修改后自动保存草稿</output><button type="button" class="button quiet" data-action="writing-history" hidden>历史版本</button><details class="draft-actions"><summary>草稿与导出 ${icon('down',13)}</summary><div>${itemForm ? '<button type="submit" class="button quiet writer-save-exit" data-save-mode="close">保存并退出</button>' : ''}${action('保存草稿', '', 'save-writing-draft', 'quiet', 'type="button"')}${action('保存副本', '', 'fork-writing-draft', 'quiet', 'type="button"')}${action('下载文稿', '', 'download-manuscript', 'quiet', 'type="button"')}${action('导出与分享', '', 'export-document', 'quiet', 'type="button"')}</div></details></div>
    <section data-history-panel class="writing-history-panel" aria-label="文稿历史版本" hidden></section>
    <section class="writing-export-panel" hidden aria-label="文稿分页导出"></section>
    <div class="writing-body-layout"><details id="writing-outline" class="writing-outline-panel" open hidden><summary>大纲与素材 <span data-outline-count></span>${icon('down',13)}</summary>
    <details data-materials><summary>收藏素材</summary><label>查找素材<input type="search" maxlength="200" placeholder="搜书摘、笔记、观影记录…"></label><div class="material-search-options"><label>素材范围<select data-material-scope><option value="all">全部素材</option><option value="original">原文与划线</option><option value="notes">笔记与评论</option><option value="viewing">观影笔记</option></select></label><button type="button" class="button quiet" data-material-clear>清空搜索</button></div><div data-material-pins class="material-pins" aria-label="本次写作固定的材料" hidden></div><div data-material-results></div></details><nav id="writing-headings" aria-label="文稿章节"></nav><p data-outline-empty class="muted">用标题组织文章。添加章节，或在正文行首输入 #、##、###。</p><div class="outline-insert"><label>标题层级<select data-outline-level><option value="1">一级章节</option><option value="2">二级小节</option><option value="3">三级小节</option></select></label><button type="button" class="button secondary" data-action="outline-add">添加章节</button></div></details>
    <div class="writing-paper" data-page-size="a4"><textarea id="body-source" name="body" rows="5" maxlength="${MAX_BODY_LENGTH}" ${unknown ? 'readonly' : ''}></textarea>
    <div id="writing-preview" class="detail-text formatted-text writing-preview" aria-label="正文预览" hidden></div><div class="live-document" aria-label="实时渲染编辑器" hidden></div></div></div>
    <div class="writing-foot"><button type="button" class="button quiet" data-writing-resume hidden>回到上次写作位置</button><output id="writing-count" class="muted" for="body-source"></output>
    </div>

    ${unknown ? '<p class="muted">当前版本可查看此格式的原文。</p>' : ''}
  </section>`;
}

function updateWriting(form) {
  const type = form.elements.type?.value || '';
  const writing = registry.get(COLLECTION_TYPE, type, true)?.writing;
  const { body } = form.elements;
  body.placeholder = writing?.placeholder || '写下一句话、笔记或长文…';
  form.querySelector('#body-label').textContent = writing?.label || '正文或备注';
  form.querySelector('#document-file').accept = '.docx,.pdf,.txt,.md,.markdown'+documentCodecs().filter(c=>c.decode).map(c=>','+c.extension).join('') + (kindForType(type) === 'film' ? ',.html,.htm' : '');
  updateBodyPreview(form);
}

function saveWritingRevision(form, inputType) {
  const { body, bodyFormat } = form.elements;
  if (body.readOnly) return;
  const snapshot = {
    body: body.value, format: bodyFormat.value,
    start: body.selectionStart, end: body.selectionEnd,
  };
  form.writingRevisions ??= writingRevisions(snapshot);
  form.writingRevisions.record(snapshot, inputType, performance.now());
  form.querySelector('[data-writing-revision="undo"]').disabled = !form.writingRevisions.canUndo;
  form.querySelector('[data-writing-revision="redo"]').disabled = !form.writingRevisions.canRedo;
}

function restoreWritingRevision(form, direction) {
  const revision = form.writingRevisions?.move(direction);
  if (!revision) return;
  const { body, bodyFormat } = form.elements;
  body.value = revision.body;
  bodyFormat.value = revision.format;
  body.setSelectionRange(revision.start, revision.end);
  refreshWritingSelection(form, revision.start, revision.end);
}

function updateBodyPreview(form, inputType = '') {
  saveWritingRevision(form, inputType);
  const historyButton=form.querySelector('[data-action="writing-history"]');
  if(historyButton)historyButton.hidden=!form.dataset.id||!hasCapability(registry,'writing-history');
  form.writingDraft?.schedule();
  const expanded = dialog.classList.contains('writer');
  const source = form.elements.body;
  form.querySelector('.writing-paper').dataset.documentColumns=String(form.elements.bodyFormat.value === MARKDOWN ? documentColumns(source.value) : 1);
  form.querySelector('[data-document-columns]').value=String(form.elements.bodyFormat.value === MARKDOWN ? documentColumns(source.value) : 1);
  form.querySelector('[data-document-columns]').disabled=source.readOnly;
  form.querySelector('[data-action="writing-image"]').hidden=source.readOnly;
  form.querySelector('[data-action="writing-math"]').hidden=source.readOnly;
  const view = source.readOnly ? 'edit' : form.dataset.writingView || 'edit';
  const split = expanded && !narrowWritingSpace.matches && view === 'split';
  const active = split ? 'split' : view === 'live' ? 'live' : view === 'preview' ? 'preview' : 'edit';
  // Resolve the destination paper width before rendering or measuring its columns.
  // A live layout measured inside the previous split grid keeps the wrong geometry.
  const paper=form.querySelector('.writing-paper');
  paper.classList.toggle('split',split);paper.dataset.paperView=active;
  dialog.classList.toggle('writer-split',split);
  const viewSelect = form.querySelector('[data-editor-view]');
  const splitOption = viewSelect.querySelector('[value="split"]');
  splitOption.hidden = splitOption.disabled = !expanded || narrowWritingSpace.matches;
  viewSelect.value = active;
  form.querySelector('[data-action="pick-document"]').disabled = source.readOnly;
  source.hidden = active === 'preview' || active === 'live';
  form.querySelector('#writing-tools').hidden = active === 'preview' || source.readOnly;
  form.querySelector('[data-action="toggle-citation"]').hidden = active === 'preview' || source.readOnly;
  if (active === 'preview' || source.readOnly) closeCitationPicker(form);
  const output = form.querySelector('#writing-preview');
  output.hidden = active === 'edit' || active === 'live';
  form.querySelector('.live-document').hidden = active !== 'live';
  if (active === 'live' && !form.liveBlock) renderLiveDocument(form);
  output.classList.toggle('formatted-text', form.elements.bodyFormat.value === MARKDOWN);
  if (!output.hidden) {
    output.innerHTML = renderWritingDocument(source.value, form.elements.bodyFormat.value) || '<p class="muted">正文为空</p>';
    for (const link of output.querySelectorAll('a[data-body-item]')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  }
  const stats = writingStats(source.value);
  form.querySelector('#writing-count').textContent = `${stats.characters.toLocaleString('zh-CN')} 字符 · ${stats.paragraphs} 段${stats.minutes ? ` · 约 ${stats.minutes} 分钟阅读` : ''}`;
  resizeWritingTitle(form);
  const headings = expanded && form.elements.bodyFormat.value === MARKDOWN ? writingHeadings(source.value) : [];
  form.querySelector('#writing-outline').hidden = !expanded || source.readOnly;
  form.querySelector('[data-outline-count]').textContent = `${headings.length} 节`;
  form.querySelector('[data-outline-empty]').hidden = Boolean(headings.length);
  form.querySelector('[data-outline-empty]').textContent = form.elements.bodyFormat.value === MARKDOWN ? '用标题组织文章。添加章节，或在正文行首输入 #、##、###。' : '纯文本没有标题层级。添加章节会将正文格式切换为 Markdown。';
  form.querySelector('#writing-headings').innerHTML = headings.map(({ offset, title, level }) =>
    `<button type="button" data-action="outline-jump" data-offset="${offset}" data-level="${level}" draggable="true" title="${escape(title)}"><small>H${level}</small><span>${escape(title)}</span></button>`).join('');
  output.querySelectorAll('h2,h3,h4').forEach((node,index) => { node.dataset.outlineOffset = headings[index]?.offset ?? ''; });
  if (expanded) mountWritingLayout?.(form,{account:state.user?.id||state.user?.username||'local',onResize:phase=>{const editor=form.querySelector('.live-source');if(!editor)return;if(phase==='before')return liveCaretTop(editor);growLiveEditor(editor,phase);},onMove:(from,to,after)=>{
    const next=moveWritingSection(source.value,from,to,after);if(next===source.value)return;
    if(next.length>MAX_BODY_LENGTH)return toast('正文已接近字数上限',true);
    source.value=next;form.liveBlock=null;updateBodyPreview(form);toast('章节顺序已调整');
  }});
  updateOutlinePosition(form);
}

function renderLiveParagraph(source,format,offset=0) {
  const html=renderWritingDocument(source,format);
  return html.replace(/data-math-start="(\d+)" data-math-end="(\d+)"/g,(_,start,end)=>`data-math-start="${start}" data-math-end="${end}" data-action="edit-writing-math" data-start="${offset+Number(start)}" data-end="${offset+Number(end)}" tabindex="0" role="button" aria-label="编辑公式" aria-haspopup="dialog"`) || '<p class="muted">从这里开始写…</p>';
}

function liveBlockMarkup(body, format, start, end, index) {
  const source = body.slice(start, end);
  const image = format === MARKDOWN && parseDocumentImage(source);
  const flow = image?.span === 'all' ? ' live-image-span-all' : image && image.flow !== 'block' ? ` live-image-${image.flow} live-image-width-${image.width}` : /^#{1,3}\s/.test(source) ? ' live-heading' : '';
  const label = image ? '调整图片排版' : `编辑第 ${index + 1} 段`;
  return `<div class="live-block detail-text formatted-text${flow}" role="button" tabindex="0" data-action="live-edit" data-start="${start}" data-end="${end}" aria-label="${label}">${renderLiveParagraph(source, format,start)}</div>`;
}

function renderLiveDocument(form) {
  const body=form.elements.body, host=form.querySelector('.live-document');
  const markdown=form.elements.bodyFormat.value === MARKDOWN;
  const stripped=markdown ? setDocumentColumns(body.value,1) : body.value;
  const offset=body.value.length-stripped.length;
  const blocks = writingBlocks(stripped).map(({start, end}, index) =>
    liveBlockMarkup(body.value, form.elements.bodyFormat.value, start + offset, end + offset, index));
  host.innerHTML='<p class="live-hint">点击文字编辑；拖动可跨行、跨段选择和复制。公式与图片可点击调整。</p><div class="document-layout'+(markdown && documentColumns(body.value)===2 ? ' document-columns' : '')+'">'+keepDocumentLeads(blocks)+'</div><button type="button" class="button quiet" data-action="live-append">＋ 新段落</button>';
  lockLiveColumns(host.querySelector('.document-columns'));
}

function openWritingMath(form,range) {
  const body=form.elements.body;
  if(body.readOnly)throw new Error('当前正文格式仅可查看');
  const snapshot=body.value,active=form.querySelector('.live-source');
  const existing=!!range,start=existing?Number(range.start):active?form.liveBlock.start+active.selectionStart:body.hidden&&form.dataset.writingView!=='live'?snapshot.length:body.selectionStart;
  const end=existing?Number(range.end):active?form.liveBlock.start+active.selectionEnd:body.hidden&&form.dataset.writingView!=='live'?snapshot.length:body.selectionEnd;
  const expression=existing?range.mathSource:snapshot.slice(start,end)||'x^2',display=existing?range.mathDisplay==='block':true;
  const anchor=existing?range.element||form.querySelector(`.live-document [data-action="edit-writing-math"][data-start="${start}"]`):active?.parentElement;
  const anchorTop=anchor?.getBoundingClientRect().top;let returnTarget;
  function apply(source,block) {
    if(!form.isConnected||body.value!==snapshot)throw new Error('文稿已变化，请取消后重新打开公式，避免覆盖新的内容。');
    if(existing&&source===expression&&block===display){returnTarget=anchor;return;}
    const edit=writingMathEdit(snapshot,start,end,source,block);
    if(edit.value.length>MAX_BODY_LENGTH)throw new Error('正文已接近字数上限，请缩短公式。');
    body.value=edit.value;body.setSelectionRange(edit.end,edit.end);form.elements.bodyFormat.value=MARKDOWN;
    form.liveBlock=null;form.liveNavigationX=null;updateBodyPreview(form);
    const host=form.dataset.writingView==='live'?form.querySelector('.live-document'):form.querySelector('#writing-preview');
    returnTarget=host?.querySelector(`[data-math-start="${edit.start}"]`);
    // In live blocks locations are relative to that block; absolute ranges are
    // attached separately for edits, including repeated identical expressions.
    if(form.dataset.writingView==='live')returnTarget=host.querySelector(`[data-action="edit-writing-math"][data-start="${edit.start}"]`)||[...host.querySelectorAll('.live-block')].find(node=>Number(node.dataset.end)>=edit.start);
    if(!body.hidden)returnTarget=body;
    if(returnTarget&&anchorTop!==undefined)dialog.scrollTop+=returnTarget.getBoundingClientRect().top-anchorTop;
  }
  openDocumentMathEditor({source:expression,display,existing,owner:dialog,onApply:apply,onDelete:()=>apply(null,false),onClose:reason=>{
    if(reason!=='cancel'&&returnTarget?.isConnected){if(!returnTarget.hasAttribute('tabindex'))returnTarget.tabIndex=-1;returnTarget.focus({preventScroll:true});returnTarget.scrollIntoView({block:'nearest'});}
  }});
}

function openWritingImage(form) {
  const body=form.elements.body;
  if (body.readOnly) throw new Error('当前正文格式仅可查看');
  form.imageReplacement=null;
  const anchor=form.querySelector('.is-editing') || form.querySelector('.live-block[data-start="'+body.selectionStart+'"]');
  form.imageReturnAnchor=anchor ? {start:Number(anchor.dataset.start),top:anchor.getBoundingClientRect().top} : null;
  form.imageRange={position:body.hidden && form.dataset.writingView !== 'live' ? body.value.length : body.selectionStart,value:body.value};
  form.querySelector('.writing-image-panel').hidden=false;
  form.querySelector('.writing-image-panel').scrollIntoView({block:'nearest'});
}
function restoreImageAnchor(form) {
  const anchor=form.imageReturnAnchor;if(!anchor)return;
  const block=[...form.querySelectorAll('.live-block')].find(n=>Number(n.dataset.start)<=anchor.start&&Number(n.dataset.end)>=anchor.start);
  if(block)dialog.scrollTop+=block.getBoundingClientRect().top-anchor.top;form.imageReturnAnchor=null;
}
function previewWritingImage(form) {
  const panel=form.querySelector('.writing-image-panel'), preview=panel.querySelector('figure');
  preview.hidden=!form.writingImage;
  if (!form.writingImage) return;
  preview.querySelector('img').src=form.writingImage;
  preview.style.width=panel.querySelector('[data-writing-image-width]').value+'%';
  const span=panel.querySelector('[data-writing-image-span]').value;
  const width=panel.querySelector('[data-writing-image-width]'), alignment=panel.querySelector('[data-writing-image-align]');
  for (const option of width.options) option.disabled=false;
  alignment.disabled=false;
  const align=alignment.value;
  preview.style.marginLeft=align==='left' ? '0' : 'auto'; preview.style.marginRight=align==='right' ? '0' : 'auto';
  preview.querySelector('figcaption').textContent=panel.querySelector('[data-writing-image-caption]').value;
  panel.querySelector('[data-action="insert-writing-image"]').textContent=form.imageReplacement ? '更新图片排版' : '插入正文';
  const demo=panel.querySelector('.image-flow-demo'); demo.hidden=false;
  const sample='文字按阅读顺序流入两栏。图片保持完整比例，图注与图片一起呈现。';
  demo.innerHTML='<p class="muted">'+(span==='all' ? '横跨两栏：上方文字排完后，图片占据正文通栏，下面继续分栏。' : '单栏插入：图片留在当前文字栏内。')+'窄屏自动合并成单栏。</p>'+renderDocument(setDocumentColumns(sample+'\n\n'+makeDocumentImage('',imageDestination(form.writingImage) || '/assets/folio.webp',width.value,align,'block',span)+'\n\n'+sample.repeat(3),2),MARKDOWN);
  demo.querySelector('img').src=form.writingImage;
}
async function pickWritingImage(form,file) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('请使用 JPG、PNG 或 WebP 图片');
  if (form.querySelector('.writing-image-panel').hidden) openWritingImage(form);
  const data=await toDataUrl(file,5_000_000,'图片需小于 5 MB');
  if (!form.isConnected) return;
  form.writingImage=data; previewWritingImage(form);
}

// Keep the current reading columns while typing; preview performs a fresh balance.
function lockLiveColumns(layout) {
  if (!layout || layout.classList.contains('live-columns-locked') || getComputedStyle(layout).columnCount !== '2') return;
  const style=getComputedStyle(layout);
  if (layout.clientWidth < 2*parseFloat(style.columnWidth)+parseFloat(style.columnGap)) return;
  const middle=layout.getBoundingClientRect().left+layout.clientWidth/2;
  const children=[...layout.children], positions=children.map(node=>({node,left:node.getBoundingClientRect().left,span:getComputedStyle(node).columnSpan==='all'}));
  const fragment=document.createDocumentFragment(); let row;
  for (const {node,left,span} of positions) {
    if (span) { row=null; fragment.append(node); continue; }
    if (!row) {
      row=document.createElement('div'); row.className='live-column-row';
      row.innerHTML='<div class="live-column-stack"></div><div class="live-column-stack"></div>';
      fragment.append(row);
    }
    row.children[left<middle ? 0 : 1].append(node);
  }
  layout.replaceChildren(fragment); layout.classList.add('live-columns-locked');
}
function liveCaretMeter(editor) {
  const style=getComputedStyle(editor),mirror=document.createElement('div');
  for(const key of ['fontFamily','fontSize','fontWeight','fontStyle','fontKerning','fontFeatureSettings','fontVariantLigatures','lineHeight','letterSpacing','padding','tabSize','wordSpacing','boxSizing','textIndent','textAlign','direction','whiteSpace','overflowWrap','wordBreak','textTransform'])mirror.style[key]=style[key];
  Object.assign(mirror.style,{position:'fixed',visibility:'hidden',pointerEvents:'none',width:editor.clientWidth+'px',top:'0',left:'0'});
  const before=document.createTextNode(''),marker=document.createElement('span'),after=document.createTextNode('');marker.textContent='\u200b';mirror.append(before,marker,after);document.body.append(mirror);
  return {line:parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.7,at(position){before.data=editor.value.slice(0,position);after.data=editor.value.slice(position);return {top:marker.offsetTop,left:marker.offsetLeft};},close(){mirror.remove();}};
}
function liveCaretTop(editor) {
  const meter=liveCaretMeter(editor);try{return editor.getBoundingClientRect().top+meter.at(editor.selectionStart).top-editor.scrollTop;}finally{meter.close();}
}
function liveLinePosition(editor,last,x) {
  const meter=liveCaretMeter(editor);try{
    const target=meter.at(last?editor.value.length:0).top;
    let low=0,high=editor.value.length;
    // Restrict the search to the destination's first or last visual row.
    if(last){while(low<high){const mid=Math.floor((low+high)/2);if(meter.at(mid).top<target-meter.line/2)low=mid+1;else high=mid;}}
    else{while(low<high){const mid=Math.ceil((low+high)/2);if(meter.at(mid).top>target+meter.line/2)high=mid-1;else low=mid;}}
    const from=last?low:0,to=last?editor.value.length:low;
    low=from;high=to;
    while(low<high){const mid=Math.floor((low+high)/2);if(meter.at(mid).left<x)low=mid+1;else high=mid;}
    const candidates=[low,Math.max(from,low-1)];
    let position=candidates.reduce((best,offset)=>Math.abs(meter.at(offset).left-x)<Math.abs(meter.at(best).left-x)?offset:best,low);
    if(position>0&&position<editor.value.length&&/[\uD800-\uDBFF]/.test(editor.value[position-1])&&/[\uDC00-\uDFFF]/.test(editor.value[position]))position--;
    return position;
  }finally{meter.close();}
}
function focusLiveNeighbour(form,node,position,last=false,x=null) {
  const start=Number(node.dataset.start),end=Number(node.dataset.end);
  if(form.elements.bodyFormat.value===MARKDOWN&&parseDocumentImage(form.elements.body.value.slice(start,end))){
    const previous=form.querySelector('.live-block.is-editing');
    if(previous){previous.querySelector('.live-source')?.remove();previous.classList.remove('is-editing');previous.dataset.action='live-edit';previous.setAttribute('role','button');previous.tabIndex=0;}
    form.liveBlock={start,end};form.elements.body.setSelectionRange(start,start);node.focus({preventScroll:true});node.scrollIntoView({block:'nearest'});return;
  }
  activateLiveBlock(form,start+position);
  const active=form.querySelector('.live-source');
  if(x!==null){const offset=liveLinePosition(active,last,x);active.setSelectionRange(offset,offset);form.elements.body.setSelectionRange(start+offset,start+offset);}
  growLiveEditor(active);updateOutlinePosition(form);
}
function liveBoundaryKey(event) {
  const editor=event.target;
  if(!editor.matches('.live-source')||editor.readOnly||event.isComposing||event.keyCode===229||event.shiftKey||event.ctrlKey||event.metaKey||event.altKey||editor.selectionStart!==editor.selectionEnd)return false;
  const form=editor.form,block=editor.closest('.live-block'),blocks=[...form.querySelectorAll('.live-block')],index=blocks.indexOf(block),caret=editor.selectionStart;
  let direction=0,x=null;
  if(['ArrowUp','ArrowDown'].includes(event.key)){
    const meter=liveCaretMeter(editor);try{const current=meter.at(caret),edge=meter.at(event.key==='ArrowUp'?0:editor.value.length);if(Math.abs(current.top-edge.top)>meter.line/2)return false;x=form.liveNavigationX??current.left;form.liveNavigationX=x;}finally{meter.close();}
    direction=event.key==='ArrowUp'?-1:1;
  }else if((event.key==='ArrowLeft'&&caret===0)||(event.key==='ArrowRight'&&caret===editor.value.length)){direction=event.key==='ArrowLeft'?-1:1;form.liveNavigationX=null;}
  if(direction){const target=blocks[index+direction];if(!target)return false;event.preventDefault();focusLiveNeighbour(form,target,direction<0?Number(target.dataset.end)-Number(target.dataset.start):0,direction<0,x);return true;}
  if(!((event.key==='Backspace'&&caret===0)||(event.key==='Delete'&&caret===editor.value.length)))return false;
  const left=event.key==='Backspace'?blocks[index-1]:block,right=event.key==='Backspace'?block:blocks[index+1];if(!left||!right)return false;
  const body=form.elements.body,range=node=>({start:Number(node.dataset.start),end:Number(node.dataset.end)}),a=range(left),b=range(right);
  const atomic=range=>form.elements.bodyFormat.value===MARKDOWN&&(parseDocumentImage(body.value.slice(range.start,range.end))||documentMathRanges(body.value.slice(range.start,range.end)).length);
  // Keep images and display formulas intact at paragraph boundaries.
  if((atomic(a)||atomic(b))&&body.value.slice(a.start,a.end).trim()&&body.value.slice(b.start,b.end).trim())return false;
  const edit=mergeWritingBlocks(body.value,a,b);if(!edit)return false;
  event.preventDefault();const anchor=liveCaretTop(editor);body.value=edit.value;form.liveBlock=null;form.liveNavigationX=null;
  right.remove();
  for(const node of form.querySelectorAll('.live-block'))if(node!==left&&Number(node.dataset.start)>=b.end){node.dataset.start=Number(node.dataset.start)+edit.delta;node.dataset.end=Number(node.dataset.end)+edit.delta;}
  const template=document.createElement('template');template.innerHTML=liveBlockMarkup(body.value,form.elements.bodyFormat.value,edit.start,edit.end,0);const replacement=template.content.firstElementChild;left.replaceWith(replacement);
  form.querySelectorAll('.document-section-lead:empty').forEach(node=>node.remove());
  form.querySelectorAll('.live-block').forEach((node,index)=>{if(node.getAttribute('aria-label')!=='调整图片排版')node.setAttribute('aria-label',`编辑第 ${index+1} 段`);});
  focusLiveNeighbour(form,replacement,edit.caret-edit.start);
  if(form.querySelector('.live-source'))growLiveEditor(form.querySelector('.live-source'),anchor);
  updateBodyPreview(form);form.writingDraft?.schedule();return true;
}

function alignLiveParagraph(editor) {
  const block=editor.parentElement,children=[...block.children].filter(node=>node!==editor);
  const properties=['fontFamily','fontSize','fontWeight','fontStyle','fontKerning','fontFeatureSettings','fontVariantLigatures','lineHeight','letterSpacing','wordSpacing','textAlign','direction','textIndent','overflowWrap'];
  for(const property of properties)editor.style[property]='';
  if(children.length!==1||!children[0].matches('p:not(.muted)'))return;
  const paragraph=children[0],style=getComputedStyle(paragraph);
  for(const property of properties)editor.style[property]=style[property];
  const indent=paragraph.querySelector(':scope > .document-indent:first-child');
  if(indent){
    const context=document.createElement('canvas').getContext('2d');context.font=`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const prefix=indent.textContent,spacing=parseFloat(style.letterSpacing)||0;
    editor.style.textIndent=(indent.getBoundingClientRect().width-context.measureText(prefix).width-spacing*prefix.length)+'px';
  }
}

function liveTextNodes(block) {
  const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT),nodes=[];
  while(walker.nextNode())if(!walker.currentNode.parentElement.closest('textarea,.document-math'))nodes.push(walker.currentNode);
  return nodes;
}
function liveDomOffset(form,block,node,offset) {
  if(!node||!block?.contains(node)||node.nodeType!==Node.TEXT_NODE)return null;
  const nodes=liveTextNodes(block);
  const index=nodes.indexOf(node);if(index<0)return null;
  const start=Number(block.dataset.start),source=form.elements.body.value.slice(start,Number(block.dataset.end));
  const position=writingClickOffset(source,nodes.map(n=>n.textContent),index,offset);
  return position===null?null:start+position;
}
function liveCaretFromPoint(x,y) {
  const caret=document.caretPositionFromPoint?.(x,y),range=caret?null:document.caretRangeFromPoint?.(x,y);
  return {node:caret?.offsetNode||range?.startContainer,offset:caret?.offset??range?.startOffset};
}
function livePointerPosition(form,block,event) {
  if(!event||event.detail===0)return Number(block.dataset.start);
  const point=liveCaretFromPoint(event.clientX,event.clientY);return liveDomOffset(form,block,point.node,point.offset);
}
function liveDomPoint(form,block,position) {
  const nodes=liveTextNodes(block),chunks=nodes.map(n=>n.textContent),source=form.elements.body.value.slice(Number(block.dataset.start),Number(block.dataset.end));
  let nearest;
  for(let i=0;i<nodes.length;i++){
    const start=writingClickOffset(source,chunks,i,0);if(start===null)continue;
    nearest={node:nodes[i],offset:Math.max(0,Math.min(chunks[i].length,position-start))};
    if(position<=start+chunks[i].length)return nearest;
  }
  return nearest;
}
function rememberLiveSelection() {
  const selection=window.getSelection();if(!selection||selection.isCollapsed)return false;
  const a=selection.anchorNode?.parentElement?.closest('.live-block'),b=selection.focusNode?.parentElement?.closest('.live-block'),form=a?.closest('form');
  if(!a||!b||!form||b.closest('form')!==form)return false;
  const start=liveDomOffset(form,a,selection.anchorNode,selection.anchorOffset),end=liveDomOffset(form,b,selection.focusNode,selection.focusOffset);
  if(start===null||end===null)return false;
  form.elements.body.setSelectionRange(Math.min(start,end),Math.max(start,end));
  return true;
}
function captureWritingSelection(form) {
  if(form.dataset.writingView!=='live')return;
  if(rememberLiveSelection())return;
  const editor=form.querySelector('.live-source');
  if(editor&&form.liveBlock)form.elements.body.setSelectionRange(form.liveBlock.start+editor.selectionStart,form.liveBlock.start+editor.selectionEnd);
}
function refreshWritingSelection(form,start,end=start) {
  const live=form.dataset.writingView==='live';
  form.liveBlock=null;liveDrag=null;
  if(live&&!writingBlocks(form.elements.body.value).some(range=>range.start<=start&&range.end>=end)){
    form.dataset.writingView='edit';toast('已保留跨段选择，切换到源码继续调整。');
  }
  window.getSelection()?.removeAllRanges();
  updateBodyPreview(form);
  if(form.dataset.writingView==='live'){
    activateLiveBlock(form,start);
    const editor=form.querySelector('.live-source');
    if(editor)editor.setSelectionRange(start-form.liveBlock.start,end-form.liveBlock.start);
  }else form.elements.body.focus({preventScroll:true});
  form.elements.body.setSelectionRange(start,end);
}
let liveDrag;
document.addEventListener('pointerdown',event=>{
  liveDrag=null;
  if(event.button!==0||event.pointerType==='touch'||!event.target.matches('.live-source'))return;
  const editor=event.target;liveDrag={editor,form:editor.form,id:event.pointerId};
  const gesture=liveDrag;requestAnimationFrame(()=>{if(liveDrag===gesture)gesture.offset=editor.selectionDirection==='backward'?editor.selectionEnd:editor.selectionStart;});
},true);
document.addEventListener('pointermove',event=>{
  const drag=liveDrag;if(!drag||drag.id!==event.pointerId||!(event.buttons&1)||!drag.form.isConnected)return;
  const block=drag.editor.parentElement,hit=document.elementFromPoint(event.clientX,event.clientY)?.closest('.live-block');
  if(!drag.anchor){
    if(!hit||hit===block||hit.closest('form')!==drag.form)return;
    drag.anchor=liveDomPoint(drag.form,block,drag.offset??drag.editor.selectionStart);if(!drag.anchor)return;
    drag.editor.remove();block.classList.remove('is-editing');block.dataset.action='live-edit';block.setAttribute('role','button');block.tabIndex=0;drag.form.liveBlock=null;
  }
  const point=liveCaretFromPoint(event.clientX,event.clientY);
  if(point.node&&drag.form.querySelector('.live-document').contains(point.node)){
    event.preventDefault();window.getSelection().setBaseAndExtent(drag.anchor.node,drag.anchor.offset,point.node,point.offset);rememberLiveSelection();
  }
},true);
document.addEventListener('pointerup',()=>{rememberLiveSelection();liveDrag=null;},true);
document.addEventListener('pointercancel',()=>{liveDrag=null;},true);

function livePointInEditor(editor,x,y) {
  const rect=editor.getBoundingClientRect(),meter=liveCaretMeter(editor);
  try {
    const targetY=y-rect.top+editor.scrollTop-meter.line/2;
    let low=0,high=editor.value.length;
    while(low<high){const mid=Math.floor((low+high)/2);if(meter.at(mid).top<targetY)low=mid+1;else high=mid;}
    const edge=meter.at(low).top,targetX=x-rect.left;
    let end=editor.value.length,start=low;
    while(start<end){const mid=Math.ceil((start+end)/2);if(meter.at(mid).top>edge+meter.line/2)end=mid-1;else start=mid;}
    const last=start;start=low;end=last;
    while(start<end){const mid=Math.floor((start+end)/2);if(meter.at(mid).left<targetX)start=mid+1;else end=mid;}
    const before=Math.max(low,start-1);let point=Math.abs(meter.at(before).left-targetX)<Math.abs(meter.at(start).left-targetX)?before:start;
    if(point>0&&point<editor.value.length&&/[\uD800-\uDBFF]/.test(editor.value[point-1])&&/[\uDC00-\uDFFF]/.test(editor.value[point]))point--;
    return point;
  }finally{meter.close();}
}

function growLiveEditor(editor, anchor) {
  const block=editor.parentElement, form=editor.form;
  // Update the hidden reading layer while typing. Its final metrics are already
  // present when editing ends, so a click never commits a different-sized box.
  if (block.renderedSource !== editor.value) {
    const template=document.createElement('template');
    template.innerHTML=renderLiveParagraph(editor.value,form.elements.bodyFormat.value,form.liveBlock.start);
    for(const child of [...block.childNodes])if(child!==editor)child.remove();
    block.insertBefore(template.content,editor);block.renderedSource=editor.value;
  }
  alignLiveParagraph(editor);
  block.style.height='auto';
  const readingHeight=block.getBoundingClientRect().height;
  editor.style.height='0px';
  const sourceHeight=editor.scrollHeight;
  block.style.height=Math.max(36,readingHeight,sourceHeight)+'px';
  editor.style.height='100%';editor.scrollTop=0;
  const bar = editor.form.hasAttribute('data-writing-tools-pinned')
    ? editor.form.querySelector('.editor-bar') : dialog.querySelector('.dialog-heading');
  const top = liveCaretTop(editor), min = (bar?.getBoundingClientRect().bottom ?? 78) + 22, max = innerHeight - 45;
  const desired=Math.min(max,Math.max(min,anchor ?? top));
  dialog.scrollTop+=top-desired;
}

function activateLiveBlock(form, position, reveal=false, point=null) {
  const blocks=[...form.querySelectorAll('.live-block')];
  const target=blocks.find(node => Number(node.dataset.start)<=position && Number(node.dataset.end)>=position) || blocks.at(-1);
  if (!target) return;
  const scroll=dialog.scrollTop;
  const previous=form.querySelector('.live-block.is-editing');
  if (previous && previous!==target) {
    previous.querySelector('.live-source').remove();
    previous.dataset.end=form.liveBlock.end;
    previous.classList.remove('is-editing');
    previous.dataset.action='live-edit';previous.setAttribute('role','button');previous.tabIndex=0;
  }
  const start=Number(target.dataset.start),end=Number(target.dataset.end);
  form.liveBlock={start,end};
  if (!target.classList.contains('is-editing')) {
    // Only an overlay changes on activation. Padding, margins, column ownership,
    // and the exact fractional reading height remain untouched until input.
    target.style.height=target.getBoundingClientRect().height+'px';
    target.renderedSource=form.elements.body.value.slice(start,end);
    target.classList.add('is-editing');
    target.removeAttribute('data-action');target.removeAttribute('role');target.removeAttribute('tabindex');
    target.insertAdjacentHTML('beforeend','<textarea class="live-source" aria-label="当前段落 Markdown" spellcheck="false"></textarea>');
  }
  const editor=target.querySelector('textarea');editor.value=form.elements.body.value.slice(start,end);
  alignLiveParagraph(editor);
  if(point)position=start+livePointInEditor(editor,point.x,point.y);
  editor.focus({preventScroll:true});editor.setSelectionRange(Math.max(0,position-start),Math.max(0,position-start));
  dialog.scrollTop=scroll;
  if(reveal)target.scrollIntoView({block:'center'});
  form.liveCaretAnchor=liveCaretTop(editor);
  form.elements.body.setSelectionRange(position,position);updateOutlinePosition(form,position);
}

function splitLiveEditor(editor) {
  const form = editor.form, body = form.elements.body;
  const start = form.liveBlock.start, caret = editor.selectionEnd;
  const ranges = writingBlocks(editor.value);
  if (ranges[0].start > 0) ranges.unshift({ start: 0, end: 0 });
  const next = ranges.find(range => range.end >= caret) || ranges.at(-1);
  const position = start + Math.max(caret, next.start);
  const block = editor.closest('.live-block');
  const lead = block.parentElement.closest('.document-section-lead');
  const fragment = ranges.map(range => liveBlockMarkup(body.value, form.elements.bodyFormat.value,
    start + range.start, start + range.end, 0));

  // Rebuild only this paragraph and its heading pair inside the existing column.
  if (lead) {
    for (const sibling of lead.children) {
      if (sibling === block) continue;
      if (sibling === lead.firstElementChild) fragment.unshift(sibling.outerHTML);
      else fragment.push(sibling.outerHTML);
    }
  }
  const anchor = form.liveCaretAnchor;
  (lead || block).outerHTML = keepDocumentLeads(fragment);
  form.querySelectorAll('.live-block').forEach((node, index) => {
    if (node.getAttribute('aria-label') !== '调整图片排版') node.setAttribute('aria-label', `编辑第 ${index + 1} 段`);
  });
  activateLiveBlock(form, position);
  const active = form.querySelector('.live-source');
  growLiveEditor(active, anchor);
  form.liveCaretAnchor = liveCaretTop(active);
}

function updateOutlinePosition(form, position = form.elements.body.selectionStart) {
  const buttons = [...form.querySelectorAll('[data-action="outline-jump"]')];
  const active = buttons.findLast(button => Number(button.dataset.offset) <= position);
  for (const button of buttons) {
    if (button === active) button.setAttribute('aria-current','location');
    else button.removeAttribute('aria-current');
  }
}

function scrollWritingCaret(body, position) {
  const style = getComputedStyle(body), mirror = document.createElement('div');
  for (const key of ['fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','padding','tabSize','wordSpacing']) mirror.style[key]=style[key];
  Object.assign(mirror.style,{position:'fixed',visibility:'hidden',pointerEvents:'none',top:'0',left:'0',width:body.clientWidth+'px',boxSizing:'border-box',whiteSpace:'pre-wrap',overflowWrap:'break-word'});
  mirror.textContent = body.value.slice(0,position);
  const marker=document.createElement('span'); marker.textContent=body.value[position] || '\u200b'; mirror.append(marker); document.body.append(mirror);
  body.scrollTop=Math.max(0,marker.offsetTop-body.clientHeight/3); mirror.remove();
}

function setWritingSpace(form, expanded) {
  dialog.classList.toggle('writer', expanded);
  const heading = dialog.querySelector('.dialog-heading');
  const commands = dialog.querySelector('.writer-command-bar');
  if (commands) {
    if (expanded) heading.append(commands);
    else form.prepend(commands);
  }
  if (expanded && !form.dataset.writingToolsReady) {
    form.dataset.writingToolsReady = 'true';
    setWritingToolsOpen(form, true);
  }
  if (expanded && !mountWritingLayout && !form.dataset.layoutUnavailable) {
    form.dataset.layoutUnavailable = 'true';
    toast('写作排版工具未能加载。可继续编辑文字，重新载入页面后再试。', true);
  }
  if(expanded)mountWritingDisplay?.(form,state.user?.id||state.user?.username||'local');
  form.stopWritingToolbar?.();
  form.stopWritingToolbar = expanded ? mountWritingToolbar?.(form, state.user.id) : undefined;
  if (expanded) mountWritingMaterials?.(form, {request, notify: toast, locate:scrollWritingCaret, insert: text => insertWritingMaterial(form, text), itemLink: writingItemLink});
  if(expanded&&form.elements.questionContext&&!form.dataset.questionContextReady){form.dataset.questionContextReady='true';let context;try{context=JSON.parse(form.elements.questionContext.value);}catch{}if(Array.isArray(context?.materials))form.useWritingMaterials?.(context.materials);}
  if (expanded && !form.dataset.outlineReady) {
    form.querySelector('#writing-outline').open = !narrowWritingSpace.matches && (Boolean(form.elements.reviewTarget?.value) || writingHeadings(form.elements.body.value).length > 0);
    form.dataset.outlineReady='true';
  }
  if (!expanded) dialog.classList.remove('writer-focus');
  const focus = form.querySelector('[data-action="writing-focus"]');
  if (focus) { focus.textContent = '专注写作'; focus.setAttribute('aria-pressed','false'); }
  dialog.querySelector('#dialog-title').textContent = expanded ? '写作室' : form.dataset.id ? '编辑收藏' : '添加收藏';
  const back = dialog.querySelector('.dialog-heading [data-action="close"]');
  back.innerHTML = expanded ? `${icon('left', 17)}<span>收藏信息</span>` : icon('close', 18);
  back.title = expanded ? '返回收藏表单' : '关闭';
  back.setAttribute('aria-label', back.title);
  const toggle = form.querySelector('[data-action="writing-space"]');
  updateBodyPreview(form);
  if (expanded && !form.elements.body.hidden) form.elements.body.focus();
  else toggle.focus();
}

function insertWritingMaterial(form, text) {
  const body = form.elements.body;
  if (body.readOnly || form.dataset.writingView === 'preview') throw new Error('请切换到实时、源码或对照视图后插入。');
  if (!text || body.value.length + text.length > MAX_BODY_LENGTH) throw new Error('插入后超过正文长度上限。');
  const editor = form.dataset.writingView === 'live' && form.liveBlock ? form.querySelector('.live-source') : null;
  if (editor) {
    editor.setRangeText(text, editor.selectionEnd, editor.selectionEnd, 'end');
    editor.dispatchEvent(new Event('input', {bubbles:true}));
    editor.focus({preventScroll:true});
    return;
  }
  const live = form.dataset.writingView === 'live';
  const position = Math.min(body.value.length,form.materialCaret ?? (live ? body.value.length : body.selectionEnd));
  body.setRangeText(text, position, position, 'end');
  form.materialCaret=position+text.length;
  updateBodyPreview(form);
  if (live) activateLiveBlock(form, position + text.length, true);
  else body.focus({preventScroll:true});
}

function resizeWritingTitle(form) {
  const title = form.querySelector('.composer-title textarea');
  if (!title) return;
  title.style.height = 'auto';
  title.style.height = title.scrollHeight + 'px';
}

function closeDocument(form) {
  form.documentImport?.controller.abort();
  form.documentImport = null;
  form.querySelector('#document-import').hidden = true;
}

async function readFilmReviewFile(form, file, signal) {
  const review = await parseDoubanWritingFile(file, 'film');
  if (!review) throw new Error('请在豆瓣打开单篇影评详情，再保存为 HTML。');
  const existing = form.dataset.id ? (await request(`/api/items/${form.dataset.id}/links`, 'GET', undefined, signal)).catalogRefs : [];
  const ids = new Set([form.elements.source?.value, ...existing.map(ref => ref.url), ...(form.catalogRefs ?? []).map(ref => ref.url)]
    .map(doubanSubject).filter(subject => subject?.kind === 'film').map(subject => subject.id));
  if (ids.size && !ids.has(review.filmId)) throw new Error('这篇影评对应另一部豆瓣电影。');
  if (form.elements.body.value.includes(review.source)) throw new Error('正文已包含这篇影评的来源链接。');
  return { body: `## ${review.title.replace(/\s+/g, ' ')}\n\n${review.body}\n\n${makeDocumentLink('豆瓣影评原文', review.source)}`,
    format: MARKDOWN, title: review.filmTitle, appendOnly: true, warnings: [review.filmTitle ? `豆瓣影片 · ${review.filmTitle}` : `豆瓣影片 · ${review.filmId}`] };
}

async function readDocumentFile(form, file) {
  closeDocument(form);
  const panel = form.querySelector('#document-import');
  const status = panel.querySelector('#document-import-status');
  const preview = panel.querySelector('#document-import-preview');
  const buttons = panel.querySelector('#document-import-actions');
  const kind = file.name.split('.').at(-1).toLowerCase();
  panel.hidden = false;
  buttons.hidden = true;
  preview.hidden = true;
  if (file.size > DOCUMENT_UPLOAD_LIMIT) { status.textContent = '文稿文件最多 10 MB。'; return; }
  const job = { controller: new AbortController() };
  form.documentImport = job;
  status.textContent = `正在读取 ${file.name}…`;
  try {
    let result=await decodeDocumentFile(file);
    if (result) {} else if (['html', 'htm'].includes(kind) && kindForType(form.elements.type?.value) === 'film') {
      result = await readFilmReviewFile(form, file, job.controller.signal);
    } else {
      const response = await fetch(`/api/documents/preview?kind=${encodeURIComponent(kind)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file, signal: job.controller.signal });
      result = await response.json();
      if (!response.ok) throw new Error(result.error);
    }
    if (form.documentImport !== job || !form.isConnected || !dialog.open) return;
    job.result = result;
    job.title = (result.title || file.name.replace(/\.[^.]+$/, '')).trim().slice(0, 150);
    status.textContent = [file.name, DOCUMENT_FORMATS[result.format], `${result.body.length.toLocaleString('zh-CN')} 字符`, ...result.warnings].join(' · ');
    preview.classList.toggle('formatted-text', result.format === MARKDOWN);
    preview.innerHTML = renderDocument(result.images?.length?result.body.replace(/!\[[^\n]*?\]\(liucang-attachment-\d+\)/g,'[插图见下方预览]'):result.body, result.format);
    if(result.images?.length){const gallery=document.createElement('div');gallery.className='document-import-attachments';for(const image of result.images){const img=new Image();img.src=image.image;img.alt='待导入插图';gallery.append(img);}preview.append(gallery);}

    for (const link of preview.querySelectorAll('a')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    preview.hidden = false;
    buttons.hidden = false;
    buttons.querySelector('[data-mode="replace"]').hidden = result.appendOnly || !form.elements.body.value.trim();
  } catch (error) {
    if (!job.controller.signal.aborted) status.textContent = error.message || '无法读取文稿。';
  }
}

function collectionPicker(writing = false) {
  const essay = starterTypes['liucang-essays'];
  const scopedType = state.scope.startsWith('type:') ? state.scope.slice(5) : '';
  const direct = registry.get(COLLECTION_TYPE, writing ? essay : scopedType);
  if (direct) return composer(null, direct.key, writing);
  const types = writing ? [] : registry.list(COLLECTION_TYPE);
  const offers = state.catalog.filter(plugin => Object.hasOwn(starterTypes, plugin.id) && (!writing || plugin.id === 'liucang-essays')
    && !registry.get(COLLECTION_TYPE, starterTypes[plugin.id]));
  const scopes = shelfScopes();
  const installed = types.map(type => `<button type="button" class="type-choice" data-action="compose-type" data-type="${escape(type.key)}">${icon(categoryInfo(type.name)[0], 22)}<strong>${escape(scopes.get(`type:${type.key}`)?.name || type.name)}</strong>${icon('arrow', 16)}</button>`);
  const install = offers.map(plugin => `<button type="button" class="type-choice" data-action="enable-collection" data-id="${escape(plugin.id)}" data-writing="${writing}">${icon(categoryInfo(plugin.name)[0], 22)}<strong>${escape(plugin.name)}</strong><small>启用并新建</small></button>`);
  modal(writing ? '开始写作' : '选择收藏类型', `<div class="type-choices">${[...installed, ...install].join('')}</div>`);
}

const tagEditor = (tags = []) => `<div class="tag-editor">
  <label>标签<input name="tags" maxlength="300" placeholder="输入自己的标签，用逗号分隔" value="${escape(tags.join('，'))}"></label>
  <div id="suggested-tags" class="tag-choices" aria-label="常用标签"></div>
  <div id="personal-tags" class="tag-choices" aria-label="最近使用的自定义标签" hidden></div></div>`;

function searchAddMedia(kind) {
  const target = IMPORT_TARGETS[kind];
  const definition = registry.get(COLLECTION_TYPE, target.type);
  if (!definition) throw new Error(`请先启用${target.name}插件`);
  const film = kind === 'film';
  modal(`搜索添加${target.name}`, `<form data-form="add-catalog-item" data-kind="${kind}">
    <details class="extra"><summary>状态与标签 ${icon('down', 15)}</summary><div class="extra-fields">
      <label>${film ? '观影状态' : '阅读状态'}<select name="status">${options(mediaStatusLabels[kind], 'none')}</select></label>
      ${tagEditor()}</div></details>
    <div id="catalog-lookup"></div>${errorMessage}
    <div class="dialog-footer">${action(`手动填写${target.name}`, 'edit', 'compose-type', 'quiet', `type="button" data-type="${definition.key}"`)}</div>
    <button type="submit" hidden>保存收藏</button></form>`, true);
  const form = dialog.querySelector('form');
  refreshTagChoices(form);
  mountCatalogLookup(form, definition, request, state.catalogProviders, { quick: true });
}

function refreshTagChoices(form) {
  const labels = parseTags(form.elements.tags.value);
  const type = form.elements.type?.value || IMPORT_TARGETS[form.dataset.kind]?.type;
  const kind = form.dataset.kind || catalogForType(registry.get(COLLECTION_TYPE, type, true))?.kind;
  const choices = form.querySelector('#suggested-tags');
  const personal = form.querySelector('#personal-tags');
  const presets = suggestedTags[kind] ?? [];
  const render = labelsToRender => labelsToRender.map(label => {
    const selected = labels.includes(label);
    return action(escape(label), '', 'toggle-item-tag', selected ? 'secondary selected' : 'quiet',
      `type="button" aria-pressed="${selected}" data-value="${escape(label)}"`);
  }).join('');
  choices.hidden = !presets.length;
  choices.innerHTML = render(presets);
  const recent = new Set();
  if (presets.length) for (const item of state.items) {
    if (item.type !== type) continue;
    for (const tag of item.tags) if (!presets.includes(tag)) recent.add(tag);
    if (recent.size >= 8) break;
  }
  personal.hidden = !recent.size;
  personal.innerHTML = render([...recent].slice(0, 8));
}

function mountComparison(form,options) {
  if(!form.elements.discussionTargets){const field=document.createElement('input');field.type='hidden';field.name='discussionTargets';field.value=JSON.stringify(options.selected||[]);form.append(field);}
  form.refreshComparison=()=>{};
  import('./comparative-writing.js').then(module=>{if(form.isConnected)module.mountComparison(form,options);}).catch(()=>{if(form.isConnected)toast('比较作品面板未能打开，请保存草稿后刷新重试；已有关系仍保留。',true);});
}

function composer(item, initialType = '', writing = false, draft) {
  const available = registry.list(COLLECTION_TYPE);
  const selected = item?.type ?? initialType;
  if (!item && !selected) return collectionPicker();
  const definition = registry.get(COLLECTION_TYPE, selected);
  const typeLocked = selected==='liucang-questions/question' || item?.type && (['book', 'film'].includes(kindForType(item.type)) || Object.keys(item.fields).length > 0);
  const format = item ? (item.bodyFormat || PLAIN_TEXT) : '';
  const categoryList = [...new Set([...Object.keys(categories), ...state.items.map(item => item.category)])];
  const scopes = shelfScopes();
  const choices = Object.fromEntries(available.map(type => [type.key, scopes.get(`type:${type.key}`)?.name || type.name]));
  if (item?.type && !definition) choices[item.type] = `${pluginTypeLabel(item.type, item.category)}（插件已停用）`;
  if (item && !item.type) choices[''] = `原分类 · ${item.category}`;
  modal(item ? '编辑收藏' : '添加收藏', `<form id="writing-item-form" data-form="item" data-id="${item?.id || ''}">
    <div class="writer-command-bar" role="group" aria-label="写作操作"><button type="button" class="button quiet" data-action="writing-focus" aria-pressed="false">专注写作</button><button type="submit" form="writing-item-form" class="button primary" data-save-mode="continue" title="Ctrl / ⌘ S">保存文稿</button></div>
    <label class="composer-title"><span>标题</span><textarea name="title" rows="1" autofocus required maxlength="150" placeholder="给这篇文字一个标题">${escape(item?.title)}</textarea></label>
    <div class="composer-meta">
    <label>收藏类型${typeLocked ? `<input name="type" type="hidden" value="${escape(selected)}"><input readonly value="${escape(choices[selected])}">`
      : `<select name="type" aria-label="收藏类型">${options(choices, selected)}</select>`}</label>
    <label id="category-field" ${selected ? 'hidden' : ''}>分类<input name="category" list="category-list" maxlength="48" placeholder="选择分类或输入新分类" value="${escape(item?.category)}"><datalist id="category-list">${categoryList.map(category => `<option value="${escape(category)}">`).join('')}</datalist></label>
    <div id="catalog-lookup"></div>
    </div>
    <section class="manuscript-settings" hidden aria-label="文稿类型与评价对象"><div class="manuscript-kind"></div>
      <div class="review-work-card" hidden></div>
      <div class="review-work-picker" hidden><label>查找评价作品<input type="search" data-review-search placeholder="作品名称、作者或版本…"></label>
      <label><span data-review-label>评价的作品（单选）</span><select name="reviewTarget"></select></label><p class="muted" data-review-help></p></div></section>
    ${writingField(format, true)}
    <div class="composer-meta">
    <div id="custom-fields" class="form-grid">${fieldsHtml(definition, item?.fields || {})}</div>
    ${tagEditor(item?.tags)}
    <details class="extra"><summary>更多选项 ${icon('down', 15)}</summary><div class="extra-fields">
      <label>来源链接<input name="source" type="url" maxlength="2048" placeholder="https://…" value="${escape(item?.source)}"></label>
      <div class="form-grid"><label>记录日期<input name="recorded" type="date" required value="${escape(item?.recorded || localToday())}"></label><label>状态<select name="status">${options(itemStatusLabels({ type: selected }), item?.status || 'none')}</select></label></div>
      <label>可见范围<select name="visibility">${options(visibilityLabels, item?.visibility || 'private')}</select></label>
      <label>封面或票根照片<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label>
      ${item?.cover ? '<label class="checkbox"><input type="checkbox" name="removeImage">移除现有图片</label>' : ''}
    </div></details></div>${errorMessage}${footer('保存收藏', item ? '<span></span>' : `<span class="muted">${icon('lock', 14)} 默认仅自己可见</span>`)}</form>`);
  const form = dialog.querySelector('form');
  form.allowCatalogCover = !item?.cover;
  if(selected==='liucang-questions/question'){form.elements.visibility.innerHTML=options({private:'仅自己 · 问题页'},'private');form.elements.visibility.disabled=true;}
  if(item){const base=document.createElement('input');base.type='hidden';base.name='contentBase';base.value=item.contentVersion||'';form.append(base);}
  if(item&&[LONGFORM_PROJECT,LONGFORM_CHAPTER].includes(item.type)){form.dataset.longformUpdated=item.updated;const base=document.createElement('input');base.type='hidden';base.name='longformBase';base.value=item.updated;form.append(base);}
  form.elements.body.value = item?.body || '';
  form.initialWriting = { title: form.elements.title.value, body: form.elements.body.value };
  updateWriting(form);
  refreshTagChoices(form);
  if(selected===LONGFORM_CHAPTER)for(const name of ['ext-project','ext-position']){const field=form.elements.namedItem(name);if(field)field.closest('label').hidden=true;}
  mountCatalogLookup(form, definition, request, state.catalogProviders);
  updateReviewControls(form, item?.reviewTarget || '');
  if(selected===ESSAY&&(hasCapability(registry,'comparative-writing')||item?.discussionTargets?.length||draft?.payload.values.discussionTargets))mountComparison(form,{items:state.items,selected:item?.discussionTargets||[],enabled:hasCapability(registry,'comparative-writing')});
  if(draft?.payload.values.questionContext){const context=document.createElement('input');context.type='hidden';context.name='questionContext';form.append(context);}
  attachWritingDraft(form, draft);
  form.refreshComparison?.();
  if (writing) setWritingSpace(form, true);
  mountWritingResume?.(form,{account:state.user.id,onResume:position=>{form.dataset.writingView='live';form.liveBlock=null;updateBodyPreview(form);activateLiveBlock(form,position,true);}});
  if(writing&&selected===LONGFORM_CHAPTER&&!draft&&!form.querySelector('[data-writing-resume]').hidden)form.querySelector('[data-writing-resume]').click();
}

function updateReviewControls(form, selection) {
  const section = form.querySelector('.manuscript-settings'); if (!section) return;
  form.refreshComparison?.();
  const essay = form.elements.type.value === ESSAY;
  section.hidden = !essay;
  const field = form.elements.namedItem('ext-kind');
  const holder = section.querySelector('.manuscript-kind');
  if (essay && field) {
    holder.append(field.closest('label'));
    field.required = true;
    if (!field.value) field.value = 'article';
  }
  const kind = essay && (field?.value || ownItem(form.dataset.id)?.fields.kind);
  const review = REVIEW_KINDS[kind];
  const picker = section.querySelector('.review-work-picker');
  const select = form.elements.reviewTarget;
  const chosen = selection ?? select.value;
  const card = section.querySelector('.review-work-card');
  card.hidden = true;
  picker.hidden = !review; select.disabled = !review; select.required = Boolean(review);
  if (!review) { select.innerHTML = '<option value=""></option>'; return; }
  const query = section.querySelector('[data-review-search]').value.trim().toLocaleLowerCase();
  const candidates = state.items.filter(item => item.type === review.type);
  const matching = candidates.filter(item => [item.title,...Object.values(item.fields)].join(' ').toLocaleLowerCase().includes(query));
  const matchingIds = new Set(matching.map(item => item.id));
  const matches = candidates.filter(item => item.id === chosen || matchingIds.has(item.id));
  select.innerHTML = `<option value="">请选择一部${review.work}</option>` + matches.map(item => {
    const byline = [item.fields.author || item.fields.director || item.fields.artist, item.fields.edition || item.fields.year || item.fields.release, item.fields.isbn].filter(Boolean).join(' · ');
    return `<option value="${item.id}">${escape(item.title + (byline ? ' · ' + byline : ''))}</option>`;
  }).join('');
  select.value = candidates.some(item => item.id === chosen) ? chosen : '';
  const work = candidates.find(item => item.id === select.value);
  if (work) {
    card.hidden = false;
    card.innerHTML = `${work.cover ? `<img src="${escape(work.cover)}" alt="作品封面">` : `<span class="review-cover-placeholder">${icon('book',24)}</span>`}<div><span class="review-work-caption">正在写${review.label}</span><strong>${escape(work.title)}</strong><p>${escape([work.fields.author || work.fields.director || work.fields.artist,work.fields.edition || work.fields.year || work.fields.release].filter(Boolean).join(' · '))}</p></div><button type="button" class="button quiet" data-action="change-review-work" aria-expanded="${form.dataset.reviewPicking === 'true'}">${form.dataset.reviewPicking === 'true' ? '收起选择' : '更换作品'}</button>`;
    picker.hidden = form.dataset.reviewPicking !== 'true';
  }
  section.querySelector('[data-review-label]').textContent = `评价的${review.work}（单选）`;
  section.querySelector('[data-review-help]').textContent = !candidates.length ? `还没有${review.work}条目，请先在对应插件中添加作品；当前文字可保存为草稿。` : `仅选择一个具体条目${review.type.endsWith('/book') ? '及其版本' : ''}，保存后会显示在该作品详情。${!matching.length ? '当前搜索没有匹配项' + (select.value ? '，原选择仍保留。' : '。') : ''}`;
}

function attachWritingDraft(form, draft) {
  if (draft) {
    for (const [key,value] of Object.entries(draft.payload.values)) {
      const field = form.elements.namedItem(key);
      if (!field || field.type === 'file') continue;
      if (field.type === 'checkbox') field.checked = Boolean(value);
      else field.value = value;
    }
    updateReviewControls(form, draft.payload.values.reviewTarget || '');
    delete form.writingRevisions;
    updateWriting(form);
    if (form.elements.tags) refreshTagChoices(form);
  }
  const owner = state.user.id;
  form.writingDraft = mountWritingDraft(form, { request, draft, isCurrent: () => state.user?.id === owner });
  if (draft?.payload.imageOmitted) toast('已恢复文字；图片与未保存的资料库选择需要重新添加');
}

async function finishWritingDraft(form) {
  try { await form.writingDraft?.finish(); }
  catch { toast('文稿已保存；草稿箱中的旧副本需要稍后整理', true); }
}

async function restoreWritingDraft(id) {
  const { draft } = await request(`/api/writing-drafts/${id}`);
  const p = draft.payload;
  let saved;
  try{saved=p.item?await request(`/api/items/${p.item}/read`):null;}
  catch(error){if(error.status!==404)throw error;}
  const item = saved?.item || null;
  const recover=message=>{
    modal('这份草稿仍然保留',`<p>${escape(message)}</p><p class="muted">可以先复制文字或下载完整草稿。下载包含原始资料字段和关联信息，草稿箱中的原件会继续保留。</p><label>草稿文字<textarea readonly rows="12">${escape(p.values.body||'')}</textarea></label><button type="button" class="button primary" data-action="download-recovery-draft">下载完整草稿 JSON</button>`);
    dialog.recoveryDraft=draft;
  };
  if(!item&&p.item&&p.form!=='item')return recover('原笔记或作品已被移除，暂时无法放回原位置。');
  if(p.book&&!ownItem(p.book))return recover('对应的书籍已被移除，暂时无法恢复到原来的阅读记录。');
  if(!item&&p.item&&[LONGFORM_PROJECT,LONGFORM_CHAPTER].includes(p.values.type))return recover('原著作或章节已被移除，请先保留草稿，再核对所属著作。');
  if(p.form==='reading-addendum'){await openBookWriting(p.item,p.book);showAddendumForm(p.item,p.book,draft);}
  else if (p.form === 'reading-writing') readingComposer(p.book, item, draft, saved?.readingContext);
  else {
    if (!item && !registry.get(COLLECTION_TYPE, p.values.type)) return recover('请先在插件中心启用这份草稿对应的收藏类型，再恢复编辑。');
    if (Object.keys(p.values).some(key => key.startsWith('ext-')) && !registry.get(COLLECTION_TYPE, p.values.type)) return recover('对应插件尚未启用，暂时无法还原资料字段。');
    const definition = registry.get(COLLECTION_TYPE, p.values.type, true);
    if (Object.keys(p.values).some(key => key.startsWith('ext-') && p.values[key] !== '' && !definition?.fields.some(field => key === 'ext-' + field.id))) return recover('这份草稿的字段已变化，请先恢复对应插件版本。');
    let restored=draft;
    if(!item&&p.item){restored=structuredClone(draft);restored.payload.item='';delete restored.payload.values.contentBase;delete restored.payload.values.longformBase;}
    composer(item, p.values.type, true, restored);
    if(!item&&p.item)toast('原收藏已移除，文字已恢复为新稿；保存后会创建新收藏。');
  }
}

async function enableWriting(articles = false, research = false) {
  for (const id of [articles ? 'liucang-articles' : 'liucang-essays', ...(research ? ['liucang-research'] : [])]) {
    const plugin = state.plugins.find(p => p.id === id);
    if (!plugin) await request(`/api/plugins/catalog/${id}`, 'POST', { withCompanions: false });
    else if (!plugin.enabled) await request(`/api/plugins/${id}`, 'PATCH', { enabled: true });
  }
  setPlugins(await request('/api/plugins')); renderPage(); toast(articles ? '已启用论文博客' : '已启用随笔与写作');
}

async function writeFromQuestion(question){
  if(!registry.get(COLLECTION_TYPE,ESSAY))await enableWriting(false,false);
  if(!registry.get(COLLECTION_TYPE,ESSAY))return;
  const form = await startManuscript('blank'); if (!form) return;
  form.elements.title.value=('关于：'+question.title).slice(0,150);
  form.elements.bodyFormat.value=MARKDOWN;form.elements.body.value=makeDocumentLink('问题：'+question.title,'/items/'+question.id)+'\n\n';
  const refs=[...new Map(question.materials.map(m=>[m.target,{id:m.target,title:m.title}])).values()];
  const context=document.createElement('input');context.type='hidden';context.name='questionContext';context.value=JSON.stringify({id:question.id,materials:refs.slice(0,6)});form.append(context);
  form.querySelector('#writing-outline').open=true;form.useWritingMaterials?.(refs);
  if(hasCapability(registry,'comparative-writing')){form.elements.discussionTargets.value=JSON.stringify(refs.filter(r=>state.items.some(i=>i.id===r.id&&i.type!=='liucang-questions/question')).slice(0,20).map(r=>r.id));form.refreshComparison?.();}
  form.liveBlock=null;updateBodyPreview(form);form.writingDraft?.schedule();toast('已带入问题链接，前六份材料固定在手边；正文可从你的判断写起');
}

async function startManuscript(key = 'blank', material) {
  const page = state.page, owner = state.user?.id;
  const { writingTemplates } = await workspaceModule('./writing-workspace.js');
  if (page !== state.page || owner !== state.user?.id) return;
  if (!registry.get(COLLECTION_TYPE, ESSAY)) return collectionPicker(true);
  composer(null, ESSAY, true);
  const form = dialog.querySelector('form');
  const template = writingTemplates[key] || writingTemplates.blank;
  form.elements.body.value = template.body;
  if (key === 'blank') form.dataset.writingView = 'live';
  if (key === 'guide' || key === 'lacan-math') { form.elements.title.value=template.name; form.elements.bodyFormat.value=MARKDOWN; form.dataset.writingView='live'; }
  const kind = form.elements.namedItem('ext-kind');
  if (kind && [...kind.options].some(option => option.value === template.kind)) kind.value = template.kind;
  if (material) {
    const review = Object.entries(REVIEW_KINDS).find(([,spec]) => spec.type === material.type);
    if (review && kind) kind.value = review[0];
    else form.elements.body.value = writingItemLink(material.id, material.title) + '\n\n';
  }
  if (!narrowWritingSpace.matches && (material || writingHeadings(template.body).length)) form.querySelector('#writing-outline').open = true;
  updateReviewControls(form, material?.id);
  updateBodyPreview(form);
  if (material) form.showWritingMaterial(material.id);
  if (key === 'blank') {
    const body = form.elements.body;
    if (form.dataset.writingView === 'live') activateLiveBlock(form, body.value.length);
    else { body.focus(); body.setSelectionRange(body.value.length,body.value.length); }
  } else form.elements.title.focus();
  return form;
}

function researchModal(blog = false) {
  modal(blog ? '收藏博客与文章' : '学术资料检索', '<div id="research-workspace"></div>', true);
  loadWorkspace($('#research-workspace'), './writing-workspace.js', ({ mountResearch }, host) => mountResearch(host, { blog, request, notify: toast, onManual: () => composer(null, ARTICLE), onCollect: async record => {
    if (!record.title) throw new Error('原网页没有标题，请使用手动填写资料');
    const { title, source, provider, ...fields } = record;
    const result = await request('/api/research/collect','POST', { title, source, fields });
    setItems(await request('/api/items')); if (['writing','articles'].includes(state.page)) renderPage();
    toast(result.existing ? '资料已在收藏中，保留了原有笔记' : '已收藏，可在论文博客中写阅读笔记');
  } }));
}

function canCloseComposer(form) {
  if (!form) return true;
  if (form.writingDraft) return form.writingDraft.clean() || window.confirm('最新改动尚未保存到草稿。仍要关闭？');
  const { title, body } = form.elements;
  return (title.value === form.initialWriting.title && body.value === form.initialWriting.body)
    || window.confirm('标题或正文还未保存。关闭这篇文稿？');
}

function editFilmPoster(id) {
  const item = ownItem(id);
  if (!item || kindForType(item.type) !== 'film') throw new Error('电影不存在');
  modal('自定义电影海报', `<form data-form="film-poster" data-id="${id}">
    <p class="muted">${escape(item.title)}</p>
    <div class="film-poster-preview"><img src="${escape(item.cover || '')}" alt="海报预览" ${item.cover ? '' : 'hidden'}></div>
    <label>选择海报图片<input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label>
    <p class="muted">支持 JPG、PNG、WebP，单张最多 2 MB。海报按原比例显示。</p>
    ${item.cover ? '<label class="checkbox"><input type="checkbox" name="removeImage">移除海报</label>' : ''}
    ${errorMessage}${footer('保存海报')}</form>`);
  const form = dialog.querySelector('form');
  const save = form.querySelector('[type="submit"]');
  const preview = form.querySelector('.film-poster-preview img');
  let revision = 0;
  save.disabled = true;
  form.addEventListener('change', async event => {
    const turn = ++revision;
    const error = form.querySelector('.form-error');
    error.hidden = true;
    form.posterImage = undefined;
    save.disabled = true;
    if (event.target.name === 'image' && form.elements.removeImage) form.elements.removeImage.checked = false;
    if (form.elements.removeImage?.checked) {
      preview.hidden = true;
      save.disabled = false;
      return;
    }
    const photo = form.elements.image.files[0];
    if (!photo) { preview.src = item.cover || ''; preview.hidden = !item.cover; return; }
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) throw new Error('请选择 JPG、PNG 或 WebP 图片');
      const data = await toDataUrl(photo, 2_000_000, '海报需小于 2 MB');
      const image = new Image();
      image.src = data;
      await image.decode();
      if (turn !== revision || !form.isConnected) return;
      form.posterImage = data;
      preview.src = data;
      preview.hidden = false;
      save.disabled = false;
    } catch (issue) {
      if (turn !== revision || !form.isConnected) return;
      error.textContent = issue.message;
      error.hidden = false;
    }
  });
}

function readItem(item, editable = false, author = '', readingContext) {
  const binding = catalogForType(registry.get(COLLECTION_TYPE, item.type, true));
  const book = binding?.kind === 'book' || kindForType(item.type) === 'book' || (!item.type && item.category === '书籍');
  const film = binding?.kind === 'film' || kindForType(item.type) === 'film';
  const displayFields = item.displayFields || projectFields(item.fields);
  const music = binding?.kind === 'music' || kindForType(item.type) === 'music';
  const creatorField = binding?.fields.creator || (book ? 'author' : film ? 'director' : 'artist');
  const byline = (book || film || music) && displayFields.find(field => field.id === creatorField);
  const facts = displayFields.filter(field => field !== byline).map(field => `<div${book && field.id === (binding?.fields.edition || 'edition') ? ' class="book-edition-fact"' : ''}><dt>${escape(field.label)}</dt><dd>${escape(field.text)}</dd></div>`).join('');
  const fields = facts ? `<dl class="detail-fields">${facts}</dl>` : '';
  const image = item.cover ? `<img class="detail-cover" src="${escape(item.cover)}" alt="${book ? '书籍封面' : film ? '电影海报' : music ? '音乐封面' : '收藏图片'}">` : '';
  const status = (book ? mediaStatusLabels.book : itemStatusLabels(item))[item.status];
  const meta = `<div class="detail-meta"><span class="pill">${icon(categoryInfo(item.category)[0], 15)}${escape(item.category)}</span>${item.recorded ? `<span>${book ? '记录于 ' : ''}${escape(item.recorded)}</span>` : ''}${item.status !== 'none' ? `<span class="detail-status">${escape(status)}</span>` : ''}${author ? `<span>${escape(author)} 分享</span>` : ''}${editable ? `<span>${icon(item.visibility === 'private' ? 'lock' : item.visibility === 'friends' ? 'people' : 'globe', 14)}${visibilityLabels[item.visibility]}</span>` : ''}</div>`;
  const body = item.body ? `<div class="detail-text${item.bodyFormat === MARKDOWN ? ' formatted-text' : ''}">${renderDocument(item.body, item.bodyFormat)}</div>` : '';
  const source = item.source ? `<a class="source" href="${escape(item.source)}" target="_blank" rel="noopener noreferrer">打开来源 ${icon('external', 15)}</a>` : '';
  const tags = item.tags.length ? `<div class="tag-list">${item.tags.map(tag => `<span>#${escape(tag)}</span>`).join('')}</div>` : '';
  const controls = editable ? `<div class="dialog-footer item-commands">${action('编辑', 'edit', 'edit-item', 'primary', `data-id="${item.id}"`)}
    <details class="action-fold"><summary>条目操作</summary><div class="fold-content">${item.body ? action('扩展阅读', 'book', 'presentation-reader', 'quiet', `data-id="${item.id}"`) : ''}${action('分享', 'share', 'share-item', 'quiet', `data-id="${item.id}"`)}${registry.get(COLLECTION_TYPE, ESSAY) ? action('以此起稿', 'edit', 'write-from-item', 'quiet', `data-id="${item.id}"`) : ''}${action('删除', 'trash', 'delete-item', 'danger quiet', `data-id="${item.id}"`)}</div></details></div>` : '';
  const readingLocation = [readingContext?.chapter,readingContext?.page ? '页码 '+readingContext.page : ''].filter(Boolean).join(' · ');
  const original = readingContext?.quote ? `<blockquote class="reading-original detail-text"><small>对应原文${readingLocation ? ` · ${escape(readingLocation)}` : ''}</small><span>${escape(readingContext.quote)}</span></blockquote>`
    : readingLocation ? `<p class="muted">${escape(readingLocation)}</p>` : '';
  if (item.type === ARTICLE) {
    const abstract = displayFields.find(field => field.id === 'abstract')?.text;
    const fulltext = displayFields.find(field => field.id === 'fulltext')?.text;
    const articleFacts = displayFields.filter(field => !['abstract','fulltext'].includes(field.id) && field.text).map(field => `<div><dt>${escape(field.label)}</dt><dd>${escape(field.text)}</dd></div>`).join('');
    return `<article class="article-entry">${meta}${image}<dl class="detail-fields">${articleFacts}</dl><div class="article-source-actions">${source}${documentDestination(fulltext)?.url ? `<a class="source" href="${escape(fulltext)}" target="_blank" rel="noopener noreferrer">全文线索 ${icon('external',15)}</a>` : ''}</div>${abstract ? `<section class="article-abstract"><h3>原文摘要</h3><p>${escape(abstract)}</p></section>` : ''}<section class="article-personal"><h3>${editable ? '我的阅读笔记' : '阅读笔记'}</h3>${body || '<p class="muted">尚未添加阅读笔记。</p>'}</section>${tags}${controls}</article>`;
  }
  if (music) return `<article class="music-entry">
    <header class="music-overview${image ? ' has-cover' : ''}">${image}<div>${byline?.text ? `<p class="music-artist">${escape(byline.text)}</p>` : ''}${meta}${fields}</div></header>
    ${original}${body}${tags}${source}${controls}</article>`;
  if (!book && !film) return `<article class="${item.type === starterTypes['liucang-essays'] ? 'essay-entry' : 'media-entry'}">${image}${meta}${original}${body}
    ${source || fields || tags ? `<div class="detail-context">${fields}${tags}${source}</div>` : ''}${controls}</article>`;
  return `<article class="book-entry${film ? ' film-entry' : ''}">
    <header class="book-overview${image || (film && editable) ? ' has-cover' : ''}">
      ${image || (film && editable) ? `<figure class="book-cover">${image}
        ${film && editable ? action(item.cover ? '更换海报' : '上传海报', 'upload', 'edit-film-poster', 'quiet', `data-id="${item.id}"`) : ''}</figure>` : ''}<div class="book-overview-info">
        ${byline ? `<p class="book-byline">${escape(byline.text)}</p>` : ''}${meta}</div>
      ${fields || tags || source ? `<div class="book-overview-details">${fields}${tags}${source}</div>` : ''}
    </header>
    ${body || (film && editable) ? `<section class="book-notes" aria-labelledby="book-notes-title"><h3 id="book-notes-title">${book ? '我的整书评论' : '我的影评'}</h3>${body ||
      action('写影评', 'edit', 'write-film-review', 'secondary', `data-id="${item.id}"`)}</section>` : ''}
    ${controls}</article>`;
}

async function openOwnItem(id, preferredTab = '') {
  const item = ownItem(id);
  if (!item) return;
  const ticket = ++detailRequest;
  const page = state.page;
  const links = await request(`/api/items/${id}/links`);
  if (ticket !== detailRequest || state.page !== page) return;
  const display = links.catalogRefs.some(ref => ref.url === item.source) ? { ...item, source: '' } : item;
  const group = ownBookGroup(id);
  const reading = group ? readBookGroup(display, group.members.map(ownItem).filter(Boolean), true) :
    readItem(display, true, '', links.origins.find(origin => origin.readingContext?.kind)?.readingContext);
  const book = !group && (kindForType(item.type) === 'book' || catalogForType(registry.get(COLLECTION_TYPE, item.type, true))?.kind === 'book');
  const film = !group && item.type===IMPORT_TARGETS.film.type;
  const related = relatedItems(item, film?{...links,viewings:[],reviews:[],omitFilmViewings:true}:book ? { ...links, writings: (links.writings || []).filter(writing => readingTab(writing) === 'info') } : links, book);
  const startWriting = group && registry.get(COLLECTION_TYPE, ESSAY) ? action('以此起稿', 'edit', 'write-from-item', 'secondary', `data-id="${escape(item.id)}"`) : '';
  const info = `${reading}${startWriting}<div class="collection-context">${related}</div>`;
  const tabs = book ? [['info', '信息'], ['underlines', '划线'], ['excerpts', '书摘']] : film?[['info','信息'],['viewings','观影与票根'],['reviews','影评']]:[['info', '信息']];
  modal(escape(item.title), `<div class="inspector-tabs" role="tablist" aria-label="收藏详情">${tabs.map(([key, name], index) => {
    const count = key==='viewings'?(links.viewings||[]).length:key==='reviews'?(links.reviews||[]).length:(links.writings || []).filter(writing => readingTab(writing) === key).length;
    return `<button role="tab" id="detail-tab-${key}" aria-controls="detail-panel-${key}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-action="detail-tab" data-value="${key}">${name}${key !== 'info' ? `<span>${count}</span>` : ''}</button>`;
  }).join('')}</div>${tabs.map(([key], index) => `<section role="tabpanel" id="detail-panel-${key}" aria-labelledby="detail-tab-${key}" tabindex="0" ${index ? 'hidden' : ''}>${key==='viewings'?filmViewingSection(item,links.viewings||[]):key==='reviews'?filmReviewPanel(item,links.reviews||[]):index ? inspectorWritings(item, links.writings || [], key) : info}</section>`).join('')}`);
  dialog.classList.add('reading', 'inspector');
  dialog.dataset.item = id;
  const requested=preferredTab||((book||film)?detailTabs.get(id):'')||'info';
  actions['detail-tab']({ value: tabs.some(([key])=>key===requested)?requested:'info' });
  dialog.scrollTop=0;
}



async function loadFilmOverview() {
  const turn = filmOverviewTurn;
  const account = state.user.id;
  const root = document.querySelector('[data-film-overview]');
  let unavailable = false;
  try {
    const { films } = await request('/api/films/overview');
    if (turn !== filmOverviewTurn || state.user?.id !== account) return;
    state.filmRecords = Object.fromEntries(films.map(row => [row.id, row]));
  } catch {
    unavailable = true;
  }
  if (!root?.isConnected || turn !== filmOverviewTurn || state.user?.id !== account) return;
  const active = root.contains(document.activeElement) ? document.activeElement.dataset.value : '';
  root.innerHTML = filmRecordFilters(state.items, state.filmRecords, mediaFilters.get(state.scope)?.focus || 'all', unavailable ? '—' : '', unavailable ? '观影统计暂不可用，可稍后刷新。' : '');
  if (active) root.querySelector(`[data-value="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
  if (!unavailable) renderCards();
}

function openPresentationReader(id) {
  const item=ownItem(id);if(!item)return;
  modal(escape(item.title),extensionShell('reader',registry,state.presentationPreferences?.reader,`<div class="detail-text formatted-text">${renderDocument(item.body,item.bodyFormat)}</div>`),true);
  dialog.dataset.presentationDocument=id;startPresentation('reader',item);
}
async function startPresentation(target, item) {
  const turn=target==='home'?homePresentationTurn:readerPresentationTurn;
  const root=document.querySelector(`[data-extension-target="${target}"]`);
  const entry=registry.get(PRESENTATION_EXTENSION,state.presentationPreferences?.[target]);
  if(!root||!entry||entry.target!==target)return;
  const account=state.user?.id;
  const excluded=new Set(state.bookGroups.map(group=>group.id));
  const items=state.items.filter(item=>!excluded.has(item.id));
  const data=projectPresentation(target,items,item?{id:item.id,title:item.title,text:documentExcerpt(item.body,item.bodyFormat)}:null,state.homeQuote??DEFAULT_HOME_INSCRIPTION);
  const images=Object.fromEntries((target==='home'?items.slice(0,60):[]).filter(item=>/^\/api\/items\/[a-f0-9-]+\/cover(?:\?|$)/.test(item.cover||'')).map(item=>[item.id,item.cover]));
  try {
    const [module,prepared]=await Promise.all([import('./presentation-runtime.js'),request('/api/presentation/prepare?target='+target)]);
    const {mountPresentation}=module;
    if(prepared.key!==entry.key)throw new Error('扩展选择已变化');
    if(!root.isConnected||state.user?.id!==account||turn!==(target==='home'?homePresentationTurn:readerPresentationTurn))return;
    const dispose=mountPresentation(root,prepared.entry,{data,images,verify:async()=>{const current=await request('/api/presentation/prepare?target='+target+'&check=1');if(current.key!==prepared.key||current.stamp!==prepared.stamp)throw new Error('扩展已变化');},onOpen:id=>{if(ownItem(id))openOwnItem(id);}});
    if(target==='home')disposeHomePresentation=dispose;else disposeReaderPresentation=dispose;
  }catch(error){if(root.isConnected)root.querySelector('[data-extension-status]').textContent='扩展无法加载，继续使用内置显示。';}
}
async function savePresentation(target, provider) {
  const account=state.user.id;
  await request('/api/presentation-preferences','PUT',{target,provider});
  if(state.user?.id!==account)return;
  state.presentationPreferences??={};state.presentationPreferences[target]=provider;
  if(target==='home')renderPage();else if(dialog.open&&dialog.dataset.presentationDocument)openPresentationReader(dialog.dataset.presentationDocument);
  toast(provider?'已应用交互展示扩展':'已恢复内置显示');
}

function relatedItems(item, { outgoing, incoming, external, origins, catalogRefs, writings = [], viewings = [], reviews = [], reviewedWork, discussionWorks=[],discussedBy=[],questionPages=[], omitFilmViewings = false }, inspector = false) {
  const book = kindForType(item.type) === 'book' || catalogForType(registry.get(COLLECTION_TYPE, item.type, true))?.kind === 'book';
  const film = kindForType(item.type) === 'film';
  const list = (title, entries) => entries.length ? `<div class="related-group"><h4>${title}</h4>${entries.map(link => row('link', escape(link.title), `${escape(link.category)}${link.label && link.label !== link.title ? ` · ${escape(link.label)}` : ''}`,
    `<a class="button quiet" href="/items/${link.id}" data-body-item="${link.id}">打开 ${icon('right', 15)}</a>`)).join('')}</div>` : '';
  const old = [...outgoing.filter(link => link.kind === 'legacy'), ...incoming.filter(link => link.kind === 'legacy')];
  const shortNotes = origins.filter(origin => origin.readingContext?.shortNote && origin.readingContext.shortNote !== item.body);
  const reviewSection = reviews.length ? `<section class="work-review-section"><h3>我的${book ? '书评' : film ? '影评' : '乐评'} <small>${reviews.length} 篇</small></h3>${reviews.map(review => `<details class="work-review"><summary>${escape(review.title)}</summary><div class="detail-text${review.bodyFormat === MARKDOWN ? ' formatted-text' : ''}">${renderDocument(review.body,review.bodyFormat) || '<p class="muted">暂无正文</p>'}</div>${action('打开评论', 'right', 'open-item', 'quiet', `data-id="${review.id}"`)}</details>`).join('')}</section>` : '';
  const reviewed = reviewedWork ? `<section class="related-items"><h3>评价的作品</h3>${row('bookmark',escape(reviewedWork.title),escape(reviewedWork.category),action('打开作品','right','open-item','quiet',`data-id="${reviewedWork.id}"`))}</section>` : '';
  return `${item.type==='liucang-questions/question'?`<a class="button secondary" href="/questions?id=${item.id}">打开问题页与材料 →</a>`:''}${reviewSection}${reviewed}${questionPages.length?`<section class="related-items"><h3>围绕这些问题</h3>${questionPages.map(q=>`<a class="button quiet" href="/questions?id=${q.id}">${escape(q.title)} →</a>`).join('')}</section>`:''}${(discussionWorks.length||discussedBy.length)?`<section class="related-items">${list('讨论的作品',discussionWorks)}${list('讨论这部作品的文章',discussedBy)}</section>`:''}${bookEditions(item)}${item.type === IMPORT_TARGETS.book.type ? bookReadingSections(item, writings, true, inspector ? '整书评论' : '阅读记录') : ''}${bookMemberships(item)}${film&&!omitFilmViewings ? filmViewingSection(item, viewings) : ''}${outgoing.length || incoming.length || external.length ? `<section class="related-items"><div class="related-heading"><h3>正文链接</h3></div>
    ${list('引用的收藏', outgoing.filter(link => link.kind === 'body'))}${list('反向链接', incoming.filter(link => link.kind === 'body'))}
    ${external.length ? `<div class="related-group"><h4>引用的网页</h4>${external.map(link => row('external', escape(link.label), escape(new URL(link.url).hostname),
      `<a class="button quiet" href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">打开 ${icon('external', 15)}</a>`)).join('')}</div>` : ''}
    ${list('此前的关联', old)}</section>` : ''}
    ${shortNotes.length ? `<section class="related-items"><div class="related-heading"><h3>来源短评</h3></div>${shortNotes.map(origin =>
      `<details class="source-card"><summary>${escape(IMPORT_PROVIDERS[origin.provider])}${origin.readingContext.date ? ` · ${escape(origin.readingContext.date)}` : ''}</summary>
      <div class="source-card-info detail-text">${escape(origin.readingContext.shortNote)}</div></details>`).join('')}</section>` : ''}
    ${origins.length ? `<div class="tag-list">${origins.map(origin => `<span>来自${escape(IMPORT_PROVIDERS[origin.provider] || origin.provider)}
      ${(book || film) && origin.readingContext?.status && origin.readingContext.status !== 'none'
        ? ` · ${escape(importStatusLabels(film ? 'film' : 'book', origin.provider)[origin.readingContext.status])}` : ''}
      ${film && origin.readingContext?.date ? ` · 标记于 ${escape(origin.readingContext.date)}` : ''}
      ${origin.rating ? ` · 原评分 ${escape(origin.rating)}/5` : ''}</span>`).join('')}</div>` : ''}
    ${origins.length && kindForType(item.type) === 'book' && registry.get(COLLECTION_TYPE, item.type) ? `<div class="related-items collection-import-actions">
      ${!item.cover && origins.some(origin => origin.provider === 'weread') ? action('补全封面和版本', 'layers', 'repair-item', 'secondary', `data-id="${escape(item.id)}"`) : ''}
      ${action('搜豆瓣选版本', 'search', 'select-book-source', 'secondary', `data-id="${escape(item.id)}"`)}</div>` : ''}
    ${catalogRefs.length || book ? `<section class="related-items"><div class="related-heading"><h3>资料库与外部来源</h3>
      ${book ? action('添加来源链接', 'link', 'add-book-source', 'quiet', `data-id="${escape(item.id)}"`) : ''}</div><div class="source-cards">
      ${catalogRefs.map((ref, index) => sourceCard(item, ref, index === 0)).join('')}</div></section>` : ''}`;
}


function filmReviewPanel(item,reviews) {
  return `<section class="film-review-panel"><div class="related-heading"><h3>我的影评</h3>${registry.get(COLLECTION_TYPE,ESSAY)?action('写影评','edit','write-film-review','secondary',`data-id="${item.id}"`):''}</div><p class="muted">${registry.get(COLLECTION_TYPE,ESSAY)?'从一个镜头开始，留下自己的判断。':'启用随笔与写作后，可撰写并关联长影评；原有短评仍在信息页。'}</p>${reviews.map(review=>`<article class="film-review-card"><h4>${escape(review.title)}</h4><p>${escape(documentExcerpt(review.body,review.bodyFormat).slice(0,180))}</p>${action('阅读影评','right','open-item','quiet',`data-id="${review.id}"`)}</article>`).join('')||'<p class="film-section-empty">这里还没有影评。</p>'}</section>`;
}

function filmViewingSection(item, viewings) {
  const previous = item.fields.watched && !viewings.some(entry => entry.date === item.fields.watched);
  const itemData = `data-id="${item.id}"`;
  return `<section class="related-items film-viewings"><div class="related-heading"><h3>观影记录</h3>
    <div class="film-ticket-tools">${action('从票根录入', '', 'edit-film-viewing', 'secondary', `${itemData} data-ticket="true"`)}
    ${action('记一次观影', 'plus', 'edit-film-viewing', 'secondary', itemData)}</div></div>
    ${previous ? `<p class="muted">此前记录 · ${escape(item.fields.watched)}${item.fields.cut ? ` · ${escape(item.fields.cut)}` : ''}</p>` : ''}
    ${!viewings.length?'<p class="film-section-empty">还没有逐次观影记录。记下影院、观看版本或票根，留住这次观看。</p>':''}
    ${viewings.map(entry => `<div class="film-viewing">
      ${row('film', escape(entry.date)+(entry.ticket?.fields.time?' · '+escape(entry.ticket.fields.time):''), escape([entry.venue, entry.edition].filter(Boolean).join(' · ')), `<div class="film-ticket-tools">
        ${entry.ticket ? '' : action('添加票根', '', 'edit-film-viewing', 'quiet', `${itemData} data-entry="${entry.id}" data-ticket="true"`)}
        ${action('编辑', 'edit', 'edit-film-viewing', 'quiet', `${itemData} data-entry="${entry.id}"`)}</div>`)}
      ${entry.note ? `<p class="film-viewing-note">${escape(entry.note)}</p>` : ''}${entry.ticket ? filmTicketSection(item.id, entry) : ''}</div>`).join('')}</section>`;
}

function filmTicketMarkup(entry) {
  return ticketMarkup({ ...entry.ticket.fields, date: entry.date, venue: entry.venue, edition: entry.edition }, entry.ticket.template);
}

function filmTicketSection(id, entry) {
  const original = ticketImagePath(id, entry.id);
  return `<div class="film-ticket-section">${filmTicketMarkup(entry)}<div class="film-ticket-tools">
    ${entry.ticket.hasOriginal ? `<a class="button quiet" href="${original}" target="_blank" rel="noopener">查看原图</a>
      <a class="button quiet" href="${original}?download" download>下载原图</a>` : ''}
    ${action('下载电子票根', '', 'download-film-ticket', 'quiet', `data-id="${id}" data-entry="${entry.id}"`)}</div></div>`;
}

async function editFilmViewing(id, viewingId, active) {
  filmTicketEditor = await import('./film-ticket-ui.js');
  const item = ownItem(id);
  if (!item) throw new Error('电影不存在');
  const [links, { templates }] = await Promise.all([
    viewingId ? request(`/api/items/${id}/links`) : null,
    request('/api/ticket-templates'),
  ]);
  const lookup = links?.viewings.find(entry => entry.id === viewingId);
  if (viewingId && !lookup) throw new Error('观影记录不存在');
  modal(active ? '从票根录入' : lookup ? '编辑观影记录' : '记一次观影', `<form data-form="film-viewing" data-id="${id}" data-entry="${lookup?.id || ''}">
    <p class="muted">${escape(item.title)}</p>
    <label>观影日期<input name="date" type="date" required value="${escape(lookup?.date || localToday())}"></label>
    <div class="form-grid"><label>地点<input name="venue" maxlength="120" placeholder="例如 资料馆" value="${escape(lookup?.venue)}"></label>
    <label>观看版本<input name="edition" maxlength="120" placeholder="例如 修复版" value="${escape(lookup?.edition)}"></label></div>
    <label>场次笔记<textarea name="note" rows="4" maxlength="3000">${escape(lookup?.note)}</textarea></label>
    <section data-ticket-intake></section>
    ${errorMessage}${footer('保存观影记录', lookup ? action('删除这次记录', 'trash', 'delete-film-viewing', 'danger quiet', `type="button" data-id="${id}" data-entry="${lookup.id}"`) : '')}</form>`, true);
  filmTicketEditor.mountFilmTicketEditor(dialog.querySelector('form'), { title: item.title, entry: lookup, active, templates, request, ocrEnabled: hasCapability(registry, 'ticket-ocr') });
}

const editionGroupOf = id => state.editionGroups.find(group => group.members.includes(id));
const editionDescription = item => [item.fields.author, item.fields.edition, item.fields.isbn, itemStatusLabels(item)[item.status]].filter(Boolean).join(' · ');
const editionFacts = item => ({ title: item.title, creator: item.fields.author, edition: item.fields.edition, isbn: item.fields.isbn });

function bookReadingSections(book, writings, editable = true, heading = '阅读记录') {
  if (!editable && !writings.length) return '';
  const sections = Object.entries({ ...READING_WRITING_LABELS, thought: '想法与阅读随记', previous: '此前导入的记录' }).map(([key, title]) => {
    const entries = writings.filter(writing => (writing.writingKind || 'previous') === key);
    if (!entries.length) return '';
    return `<details class="extra book-reading-list"${entries.length <= 4 ? ' open' : ''}><summary><span>${title} · ${entries.length} 条</span>${icon('down', 15)}</summary>
      <div class="book-reading-rows">${entries.map(writing => row('note', escape(writing.title),
        escape([IMPORT_PROVIDERS[writing.provider], writing.recorded].filter(Boolean).join(' · ')),
        editable ? action('阅读', 'right', 'open-reading-writing', 'quiet', `data-id="${writing.id}" data-book="${book.id}"`) : openItemLink(writing.id))).join('')}</div></details>`;
  }).join('');
  return `<section class="related-items reading-relations"><div class="related-heading"><h3>${heading}</h3>
    ${editable ? action('写阅读记录', 'edit', 'new-reading-writing', 'secondary', `data-book="${book.id}"`) : ''}</div>
    ${sections ? `<div class="book-reading-sections">${sections}</div>` : ''}</section>`;
}

async function showUnassignedReadings() {
  const { writings } = await request('/api/reading-writings');
  const rows = writings.map(writing => row('note', escape(writing.title),
    escape([writing.bookTitle, IMPORT_PROVIDERS[writing.provider], READING_WRITING_LABELS[writing.writingKind], writing.recorded].filter(Boolean).join(' · ')),
    action('打开', 'right', 'open-reading-writing', 'quiet', `data-id="${writing.id}"`))).join('');
  modal('待关联的阅读记录', `<p class="muted">可为这些记录选择书架上的具体版本。</p>
    ${rows ? `<label>查找记录<input type="search" id="reading-queue-search" placeholder="书名或记录标题" autofocus></label>
    <div class="panel reading-queue">${rows}</div><p class="muted" id="reading-queue-empty" hidden>没有符合条件的记录。</p>` : '<p>所有阅读记录都已关联。</p>'}`, true);
}

const returnToBook = book => book
  ? action('返回书籍', 'left', 'open-item', 'quiet', `type="button" data-id="${book}"`)
  : action('返回待关联记录', 'left', 'unassigned-readings', 'quiet', 'type="button"');

function readingAddendaMarkup(entries=[]) {
  if(!entries.length)return '';
  return `<section class="reading-addenda" data-reading-addenda><h3>后来补记</h3>${entries.map(entry=>`<article class="reading-addendum"><time>${escape(new Date(entry.created).toLocaleString('zh-CN',{hour12:false}))}</time><div class="detail-text">${renderDocument(entry.body,'plain@1')}</div><details><summary>补记所回应的原批注</summary><strong>${escape(entry.anchorTitle)}</strong>${entry.anchorContext.quote?`<blockquote class="detail-text">${escape(entry.anchorContext.quote)}</blockquote>`:''}<div class="detail-text formatted-text">${renderDocument(entry.anchorBody,entry.anchorFormat)}</div></details></article>`).join('')}</section>`;
}

async function openBookWriting(id, book = '') {
  const inspector = dialog.classList.contains('inspector');
  const [{ item, readingContext, writtenFor },continuation] = await Promise.all([request(`/api/items/${id}/read`),request(`/api/reading-writings/${id}/addenda`)]);
  if (!readingContext) return;
  book = writtenFor.find(entry => entry.id === book)?.id || writtenFor[0]?.id || '';
  const title = ownItem(book)?.title || readingContext.bookTitle || item.fields.series;
  const books = state.items.filter(item => item.type === IMPORT_TARGETS.book.type);
  const questionPages=state.items.some(i=>i.type==='liucang-questions/question')?(await request('/api/items/'+id+'/links')).questionPages||[]:[];
  modal(escape(item.title), `<div class="reading-writing-nav">${returnToBook(book)}${title ? `<span class="muted">${escape(title)}</span>` : ''}</div>
    <div data-original-reading>${readItem(readingDisplay(item, readingContext), false, '', readingContext)}</div>
    ${readingAddendaMarkup(continuation.addenda)}
    ${questionPages.length?`<section class="related-items"><h3>围绕这些问题</h3>${questionPages.map(q=>`<a class="button quiet" href="/questions?id=${q.id}">${escape(q.title)} →</a>`).join('')}</section>`:''}
    <div data-addendum-composer></div>
    ${hasCapability(registry,'reading-addenda')?action('写一则后来补记','edit','new-reading-addendum','secondary',`data-id="${id}" data-book="${book}"`):''}
    <div class="dialog-footer">${action('删除记录', 'trash', 'delete-reading-writing', 'danger quiet', `data-id="${id}" data-book="${book}"`)}
    <div>${books.length ? action(book ? '调整对应版本' : '关联到书籍', 'link', 'assign-reading-writing', 'secondary', `data-id="${id}" data-book="${book}"`) : ''}
    ${action('编辑记录', 'edit', 'edit-reading-writing', 'primary', `data-id="${id}" data-book="${book}"`)}</div></div>`);
  dialog.classList.add('reading');
  dialog.addendumContext={id,book,anchorVersion:continuation.anchorVersion,title:item.title};
  if (inspector) dialog.classList.add('inspector');
}

function showAddendumForm(id,book,draft) {
  const context=dialog.addendumContext;if(context?.id!==id)return;
  const host=dialog.querySelector('[data-addendum-composer]');
  if(host.querySelector('form')&&!draft){host.querySelector('textarea').focus();return;}
  host.innerHTML=`<form data-form="reading-addendum" data-id="${id}" data-book="${book}" class="addendum-composer"><h3>写一则后来补记</h3><p class="muted">追加现在的理解，原批注保持原样。保存后保留时间与所回应的原稿。</p><input type="hidden" name="title" value="${escape(('后来补记 · '+context.title).slice(0,150))}"><input type="hidden" name="bodyFormat" value="plain@1"><input type="hidden" name="anchorVersion" value="${escape(context.anchorVersion)}"><input type="hidden" name="addendumKey" value="${crypto.randomUUID()}"><label>现在的理解<textarea name="body" rows="6" maxlength="12000" required placeholder="现在回看，我想补充…"></textarea></label><output data-draft-status role="status"></output>${errorMessage}<div class="material-actions"><button type="submit" class="button primary">保存补记</button><button type="button" class="button secondary" data-action="refresh-addendum-anchor">重读最新原批注</button></div></form>`;
  const form=host.querySelector('form');
  if(draft)for(const [name,value] of Object.entries(draft.payload.values))if(form.elements.namedItem(name))form.elements.namedItem(name).value=value;
  const owner=state.user.id;form.writingDraft=mountWritingDraft(form,{request,draft,isCurrent:()=>state.user?.id===owner});
  form.elements.body.focus({preventScroll:true});form.scrollIntoView({block:'nearest'});
}

const readingDisplay = (item, context) => ({
  ...item, category: READING_WRITING_LABELS[context.kind] || '阅读记录', type: '', displayFields: [], tags: [],
});

function readingComposer(book, item, draft, context = {}) {
  modal(item ? '编辑阅读记录' : '写阅读记录', `<form data-form="reading-writing" data-id="${item?.id || ''}" data-book="${book}">
    ${!item ? `<label>记录类型<select name="writingKind">${options(readingKinds, 'annotation')}</select></label>` : ''}
    <label class="composer-title">标题<input name="title" autofocus required maxlength="150" value="${escape(item?.title)}"></label>
    <details class="reading-source-fields"><summary>出处与对应原文（可选）</summary><p class="muted">记录随当前书籍版本保存；章节、页码和原文可稍后补充，引用时一并带入。</p><div class="form-grid"><label>章节<input name="chapter" maxlength="150" value="${escape(context?.chapter)}" placeholder="例如 第二章"></label><label>页码或位置<input name="page" maxlength="80" value="${escape(context?.page)}" placeholder="例如 42–43，或电子书位置"></label></div><label>对应原文<textarea name="quote" rows="4" maxlength="12000" placeholder="原文放在这里，自己的理解写在正文中。">${escape(context?.quote)}</textarea></label></details>
    ${writingField(item?.bodyFormat)}${errorMessage}
    ${footer('保存记录', item ? action('取消', 'left', 'cancel-reading-writing', 'quiet', `type="button" data-id="${item.id}" data-book="${book}"`) : '')}</form>`);
  const form = dialog.querySelector('form');
  form.elements.body.value = item?.body || '';
  if(item){const base=document.createElement('input');base.type='hidden';base.name='contentBase';base.value=item.contentVersion||'';form.append(base);}
  form.initialWriting = { title: form.elements.title.value, body: form.elements.body.value };
  updateWriting(form);
  attachWritingDraft(form, draft);
}

function assignBookWriting(id, book) {
  const books = state.items.filter(item => item.type === IMPORT_TARGETS.book.type).sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  modal('关联到书籍版本', `<form data-form="assign-reading-writing" data-id="${id}">
    <label>查找书籍<input type="search" name="editionQuery" autofocus placeholder="书名、作者、出版资料或 ISBN"></label>
    <div class="import-list">${books.map(item => `<label class="import-row"><input type="radio" name="book" value="${item.id}" ${item.id === book ? 'checked' : ''} required>
      <span><strong>${escape(item.title)}</strong><small>${escape(editionDescription(item))}</small></span></label>`).join('')}</div>
    ${errorMessage}${footer('保存归属', action('返回记录', 'left', 'open-reading-writing', 'quiet', `type="button" data-id="${id}" data-book="${book}"`))}</form>`);
}

function versionCandidates() {
  const map = new Map();
  for (const item of state.items) {
    if (item.type !== IMPORT_TARGETS.book.type) continue;
    const key = bookWorkKey(editionFacts(item));
    if (!key) continue;
    const bucket = map.get(key) || [];
    bucket.push(item);
    map.set(key, bucket);
  }
  return [...map.values()].filter(([first, ...rest]) => {
    const group = editionGroupOf(first.id);
    return rest.some(item => !group?.members.includes(item.id));
  });
}

const autoVersionPrompts = new Set();
function promptForVersions(ids) {
  const fresh = ids && new Set(ids);
  const books = versionCandidates().find(candidates => {
    const key = [state.user?.id, ...candidates.map(item => item.id).sort()].join(':');
    if ((fresh && !candidates.some(item => fresh.has(item.id))) || autoVersionPrompts.has(key)) return false;
    autoVersionPrompts.add(key);
    return true;
  });
  if (books) reviewVersions(books[0].id);
}

function versionReviewShelf() {
  const candidates = versionCandidates();
  if (!candidates.length) return '';
  return `<details class="action-fold category-panel version-review" name="shelf-options">
    <summary>核对版本 <span class="shelf-tool-count">${candidates.length}</span></summary>
    <div class="fold-content"><p class="muted">以下书名与作者相同。可以核对出版资料，再按需合成版本。</p>
    ${candidates.map(books => {
      const [first, ...rest] = books;
      const facts = rest.map(book => bookEditionDifference(editionFacts(first), editionFacts(book)));
      return row('layers', escape(first.title), escape(`${books.length} 条 · ${[...new Set(facts)].join(' · ')}`),
        action('核对', 'right', 'review-versions', 'quiet', `data-id="${first.id}"`));
    }).join('')}</div></details>`;
}

function reviewVersions(id) {
  const books = versionCandidates().find(entries => entries.some(item => item.id === id));
  if (!books) return editionEditor(id);
  const anchor = books.find(item => editionGroupOf(item.id)) || books[0];
  const group = editionGroupOf(anchor.id);
  const compatible = books.filter(item => !editionGroupOf(item.id) || editionGroupOf(item.id) === group);
  const members = new Set([...compatible.map(item => item.id), ...(group?.members || [])]);
  const candidates = [...new Set([...books, ...[...members].map(ownItem).filter(Boolean)])];
  modal('核对书籍版本', `<form data-form="review-versions" data-id="${anchor.id}">
    <p class="muted">选中的版本会在书架上合到一起。选择用于展示的封面和资料，组内每个版本仍能单独打开。</p>
    <div class="version-compare-list">${candidates.map(item => {
      const allowed = members.has(item.id);
      const detail = item.id === anchor.id ? '' : bookEditionDifference(editionFacts(anchor), editionFacts(item));
      return `<article class="version-compare-card" data-edition-id="${item.id}">
        ${item.cover ? `<img src="${escape(item.cover)}" alt="">` : `<span class="version-cover-empty">${icon('book', 25)}</span>`}
        <div><strong>${escape(item.title)}</strong><small>${escape(editionDescription(item))}</small>
        ${detail ? `<small>${escape(detail)}</small>` : ''}
        <label class="checkbox"><input type="checkbox" name="members" value="${item.id}" ${allowed ? 'checked' : 'disabled'} ${item.id === anchor.id ? 'disabled' : ''}>
        ${allowed ? '纳入合成' : '属于其他版本组'}</label></div>
        ${action('删除此版本', 'trash', 'delete-reviewed-version', 'quiet danger', `type="button" data-id="${item.id}"`)}</article>`;
    }).join('')}</div>
    <label>书架封面和资料使用<select name="primary"></select></label>
    ${errorMessage}${footer('合成选中的版本', action('保留各版本', '', 'close', 'secondary', 'type="button"'))}</form>`, true);
  const form = dialog.querySelector('form');
  form.originalEditions = group?.members || [anchor.id];
  updateEditionPrimary(form, group?.primary || anchor.id);
}

function bookGroupShelf() {
  const add = booksEnabled() ? action('新建分组', 'plus', 'book-group-editor', 'secondary') : '';
  const groups = state.bookGroups.map(group => {
    const item = ownItem(group.id);
    return item ? `<a class="book-group-card" href="/items/${item.id}" data-body-item="${item.id}">${icon('layers', 20)}
      <span><strong>${escape(item.title)}</strong><small>${group.members.length} 本</small></span>${icon('right', 15)}</a>` : '';
  }).join('');
  return add || groups ? `<details class="action-fold category-panel book-group-shelf" name="shelf-options">
    <summary>书籍分组 <span class="shelf-tool-count">${state.bookGroups.length}</span></summary>
    <div class="fold-content">${add}${groups ? `<div class="book-group-cards">${groups}</div>` : ''}</div></details>` : '';
}

const openItemLink = id => `<a class="button quiet" href="/items/${id}" data-body-item="${id}">打开 ${icon('right', 15)}</a>`;

function readBookGroup(item, books, editable = false) {
  return `<article class="book-group-entry"><p class="muted">${icon('lock', 14)}仅自己 · ${books.length} 本书</p>
    ${item.body ? `<div class="detail-text">${renderDocument(item.body, item.bodyFormat)}</div>` : ''}
    ${books.length ? `<div class="panel book-group-books">${books.map(book => row('book', escape(book.title),
      escape([book.fields.author, book.fields.edition].filter(Boolean).join(' · ')), openItemLink(book.id))).join('')}</div>`
    : '<p class="muted">分组里还没有书。</p>'}
    ${editable ? `<div class="dialog-footer">${booksEnabled() ? action('删除分组', 'trash', 'delete-book-group', 'danger quiet', `data-id="${item.id}"`) : '<span></span>'}
      <div>${action('复制分组链接', 'link', 'copy', 'secondary', `data-value="${escape(location.origin + '/items/' + item.id)}"`)}
      ${booksEnabled() ? action('编辑分组', 'edit', 'book-group-editor', 'primary', `data-id="${item.id}"`) : ''}</div></div>` : ''}</article>`;
}

function bookMemberships(item) {
  if (item.type !== IMPORT_TARGETS.book.type) return '';
  const groups = state.bookGroups.filter(group => group.members.includes(item.id));
  if (!groups.length && !booksEnabled()) return '';
  return `<section class="related-items reading-relations"><div class="related-heading"><h3>所属分组</h3>
    ${booksEnabled() ? action('加入分组', 'layers', 'choose-book-group', 'quiet', `data-id="${item.id}"`) : ''}</div>
    ${groups.map(group => row('layers', escape(ownItem(group.id)?.title), `${group.members.length} 本`, openItemLink(group.id))).join('')}</section>`;
}

function chooseBookGroup(book) {
  modal('加入分组', `<div class="type-choices">${state.bookGroups.map(group => {
    const included = group.members.includes(book);
    return `<button type="button" class="type-choice" data-action="book-group-editor" data-id="${group.id}" data-book="${book}">${icon('layers', 20)}
      <strong>${escape(ownItem(group.id)?.title)}</strong><small>${included ? '已在组内' : `${group.members.length} 本`}</small></button>`;
  }).join('')}${action('新建分组', 'plus', 'book-group-editor', 'secondary', `data-book="${book}"`)}</div>`);
}

function bookGroupEditor(id, book) {
  const group = ownBookGroup(id);
  const item = group && ownItem(group.id);
  const members = new Set([...(group?.members || []), ...(book ? [book] : [])]);
  const books = [...members].map(ownItem).filter(Boolean).concat(state.items.filter(entry =>
    entry.type === IMPORT_TARGETS.book.type && !members.has(entry.id)));
  modal(item ? '编辑书籍分组' : '新建书籍分组', `<form data-form="book-group" data-id="${item?.id || ''}">
    <label>分组名称<input name="title" maxlength="150" value="${escape(item?.title)}" required autofocus></label>
    <label>分组说明（可选）<textarea name="description" maxlength="3000" rows="2">${escape(item?.body)}</textarea></label>
    <label>搜索并选择书籍<input name="editionQuery" type="search" placeholder="书名、作者、版本或 ISBN"></label>
    ${books.length ? `<div class="import-list">${books.map(entry => `<label class="import-row"><input type="checkbox" name="members" value="${entry.id}" ${members.has(entry.id) ? 'checked' : ''}>
      <span><strong>${escape(entry.title)}</strong><small>${escape(editionDescription(entry))}</small></span></label>`).join('')}</div>`
    : '<p class="muted">添加书籍后，可以在这里选择组内的书。</p>'}
    ${errorMessage}${footer('保存分组', item ? action('返回分组', 'left', 'open-item', 'quiet', `type="button" data-id="${item.id}"`) : '')}</form>`, true);
  dialog.querySelector('form').bookGroupRevision = group?.revision;
}

function bookEditions(item) {
  if (kindForType(item.type) !== 'book') return '';
  const group = editionGroupOf(item.id);
  const members = (group?.members || []).filter(id => id !== item.id).map(ownItem).filter(Boolean);
  if (!members.length && !state.items.some(other => other.id !== item.id && other.type === item.type && !editionGroupOf(other.id))) return '';
  const manage = action(group ? '管理版本' : '合成版本', 'layers', 'book-editions', 'quiet', `data-id="${escape(item.id)}"`);
  return `<section class="related-items"><div class="related-heading"><h3>版本</h3>${manage}</div>
    ${members.map(other => row('book', escape(other.title), escape(editionDescription(other)), action('打开', 'right', 'open-item', 'quiet', `data-id="${escape(other.id)}"`))).join('')}</section>`;
}

function editionEditor(id) {
  const anchor = ownItem(id);
  if (!anchor) return;
  const group = editionGroupOf(id);
  const selected = group?.members || [id];
  const rows = state.items.filter(item => item.type === anchor.type && (selected.includes(item.id) || !editionGroupOf(item.id)));
  const key = bookWorkKey(editionFacts(anchor));
  const unselected = rows.filter(item => !selected.includes(item.id));
  const similar = key ? unselected.filter(item => bookWorkKey(editionFacts(item)) === key) : [];
  const suggested = new Set(similar.map(item => item.id));
  const ordered = [...selected.map(ownItem).filter(Boolean), ...similar, ...unselected.filter(item => !suggested.has(item.id))];
  modal(group ? '管理版本' : '合成版本', `<form data-form="book-editions" data-id="${escape(id)}">
    <p class="muted">选择同一本书的版本和书架主封面。每个版本保留独立的笔记、评分和来源。</p>
    <label>搜索已有书籍<input type="search" name="editionQuery" placeholder="书名、作者、版本或 ISBN"></label>
    <div class="import-list">${ordered.map(item => `<label class="import-row"><input type="checkbox" name="members" value="${escape(item.id)}" ${selected.includes(item.id) ? 'checked' : ''} ${item.id === id ? 'disabled' : ''}>
      <span><strong>${escape(item.title)}</strong><small>${escape(editionDescription(item))}</small>${suggested.has(item.id) ?
        `<small>${escape(bookEditionDifference(editionFacts(anchor), editionFacts(item)))}</small>` : ''}</span></label>`).join('')}</div>
    <label>书架主版本<select name="primary"></select></label>
    ${errorMessage}${footer('保存版本组', group ? action('拆开版本组', 'layers', 'split-book-editions', 'quiet', 'type="button"') : action('返回收藏', 'left', 'open-item', 'quiet', `type="button" data-id="${escape(id)}"`))}</form>`, true);
  const form = dialog.querySelector('form');
  form.originalEditions = selected;
  updateEditionPrimary(form, group?.primary || id);
}

function updateEditionPrimary(form, preferred = form.elements.primary.value) {
  const selected = [...form.querySelectorAll('input[name="members"]:checked')];
  form.elements.primary.innerHTML = selected.map(input => {
    const item = ownItem(input.value);
    return `<option value="${escape(input.value)}" ${input.value === preferred ? 'selected' : ''}>${escape([item.title, item.fields.edition, item.fields.isbn].filter(Boolean).join(' · '))}</option>`;
  }).join('');
  form.querySelector('[type="submit"]').disabled = selected.length < 2 && (form.dataset.form === 'review-versions' || form.originalEditions.length < 2);
  markPrimaryEdition(form);
}

function markPrimaryEdition(form) {
  for (const card of form.querySelectorAll('[data-edition-id]')) {
    card.toggleAttribute('data-primary-version', card.dataset.editionId === form.elements.primary.value);
  }
}

async function saveBookEditions(form, members, primary) {
  const id = form.dataset.id;
  const account = state.user.id;
  const result = await request(`/api/items/${id}/editions`, 'PUT', { primary, members, expected: form.originalEditions });
  if (state.user?.id !== account) return;
  Object.assign(state, result);
  renderPage();
  if (form.isConnected && dialog.open) await openOwnItem(primary);
  toast(members.length > 1 ? `已合成 ${members.length} 个版本` : '已拆开版本组');
}

function sourceCard(item, ref, first) {
  const kind = kindForType(item.type);
  const labels = { creator: { book: '作者', film: '导演', music: '艺人' }[kind] || '创作者', edition: '版本与发行', isbn: 'ISBN', year: '年份', match: '匹配依据',
    region: '制片地区', genres: '豆瓣类型', runtime: '片长', alternate: '又名' };
  const facts = Object.entries(labels).filter(([key]) => ref.facts?.[key]).map(([key, label]) => `<div><dt>${label}</dt><dd>${escape(ref.facts[key])}</dd></div>`).join('');
  return `<details class="source-card" ${first ? 'open' : ''}><summary><span>${escape(ref.name)}</span><strong>${escape(ref.title)}</strong>${icon('down', 15)}</summary>
    <div class="source-card-info">${facts ? `<dl>${facts}</dl>` : ''}
    ${ref.facts?.summary || ref.facts?.synopsisLine ? `<p class="source-card-summary">${escape(ref.facts.summary || ref.facts.synopsisLine)}</p>` : facts ? '' : '<p class="muted">已保留条目来源。</p>'}
    <div class="source-card-actions"><a class="button quiet" href="${escape(ref.url)}" target="_blank" rel="noopener noreferrer">原站详情 ${icon('external', 15)}</a>
      ${iconButton('移除来源链接', 'close', 'remove-catalog-ref', `data-id="${escape(item.id)}" data-provider="${escape(ref.provider)}" data-ref="${escape(ref.id)}"`)}</div></div></details>`;
}

function citationCredit(item) {
  const catalog = catalogForType(registry.get(COLLECTION_TYPE, item.type, true));
  const kind = catalog?.kind || kindForType(item.type);
  const field = catalog?.fields.creator || IMPORT_TARGETS[kind]?.people || 'author';
  const name = String(item.fields?.[field] || '').trim();
  return name ? `${{ film: '导演', music: '艺人' }[kind] || '作者'}：${name}` : '';
}

function citationTitle(item) {
  if (state.bookGroups.some(group => group.id === item.id)) return item.title;
  const title = item.title.trim();
  const work = title.startsWith('《') && title.endsWith('》') ? title : `《${title}》`;
  const credit = citationCredit(item);
  return credit ? `${work}（${credit}）` : work;
}

function writingItemLink(id, fallback) {
  const item = ownItem(id);
  return makeDocumentLink(item ? citationTitle(item) : fallback, '/items/' + id);
}

function renderCitationChoices(form) {
  const query = form.querySelector('#citation-filter').value.trim().toLocaleLowerCase();
  const matches = state.items.filter(item => item.id !== form.dataset.id && [item.title, item.category, citationCredit(item), item.fields?.series || '', ...item.tags].some(value => value.toLocaleLowerCase().includes(query)));
  form.querySelector('#citation-results').innerHTML = matches.slice(0, 10).map(item => `<div class="citation-entry"><button type="button" class="citation-choice" data-action="insert-item-link" data-id="${item.id}"><span>${escape(item.title)}</span><small>${escape([item.category,citationCredit(item)].filter(Boolean).join(' · '))}</small></button>${item.type === ARTICLE ? action('参考条目', '', 'insert-reference', 'quiet', `type="button" data-id="${item.id}"`) : ''}</div>`).join('') || '<p class="muted">没有匹配的收藏。</p>';
}

function closeCitationPicker(form) {
  form.querySelector('#citation-picker').hidden = true;
  form.querySelector('[data-action="toggle-citation"]').setAttribute('aria-expanded', 'false');
}

function setWritingToolsOpen(form, open) {
  form.querySelector('#editor-options-body').hidden = !open;
  form.querySelector('.editor-tools-toggle').setAttribute('aria-expanded', String(open));
  if (!open) form.querySelector('.editor-options-menu').open = false;
}

function insertCitation(form, destination, fallback) {
  const body = form.elements.body;
  const draft = form.citationRange;
  const start = body.value === draft.value ? draft.start : body.selectionStart;
  const end = body.value === draft.value ? draft.end : body.selectionEnd;
  const link = makeDocumentLink(form.querySelector('#citation-label').value.trim() || fallback, destination);
  const error = form.querySelector('#citation-error');
  if (!link || body.value.length - (end - start) + link.length > MAX_BODY_LENGTH) {
    error.textContent = link ? '插入链接后正文超过长度上限。' : '请输入完整的 HTTP 或 HTTPS 网址。';
    error.hidden = false;
    return;
  }
  body.setRangeText(link, start, end, 'end');
  form.elements.bodyFormat.value=MARKDOWN;
  closeCitationPicker(form);
  refreshWritingSelection(form,start+link.length);
}

async function shareModal(id) {
  const { shares } = await request(`/api/items/${id}/shares`);
  const friends = state.people.filter(person => person.state === 'friend');
  const cards = registry.list(SHARE_CARD).length > 0;
  modal('分享收藏', `<p class="muted">发给好友，或创建任何持链接的人都能打开的链接。</p>
    <form data-form="share" data-id="${id}"><label>分享给<select name="recipient"><option value="">任何持链接的人</option>${friends.map(person => `<option value="${person.id}">${escape(person.name)}</option>`).join('')}</select></label>
    ${cards ? `<label>分享形式<select name="shareMode"><option value="card">收藏卡片</option><option value="live">实时详情</option></select></label><div id="share-parts" class="share-parts">
      <label>附言<textarea name="message" rows="2" maxlength="220" placeholder="想一起分享的一句话"></textarea></label>
      <fieldset><legend>卡片内容</legend>${Object.entries(SHARE_PARTS).map(([key, label]) => `<label class="checkbox"><input name="parts" type="checkbox" value="${key}">${label}</label>`).join('')}</fieldset>
      <details class="extra"><summary>预览卡片 ${icon('down', 14)}</summary><div id="share-preview" class="share-preview"></div></details>
      <p class="muted">卡片保留发送时的内容。你可以随时撤销分享。</p>
    </div><p id="live-share-note" class="muted" hidden>实时详情包含正文和图片，后续编辑也会显示给接收方。</p>` : '<p class="muted">实时详情包含正文和图片，后续编辑也会显示给接收方。</p>'}
    ${errorMessage}${footer('创建分享')}</form>
    ${shares.length ? `<section class="subsection"><h3>已创建的分享</h3><div class="panel">${shares.map(share => row('share', escape(share.name || '链接分享'), `${share.card ? '收藏卡片' : '实时详情'} · ${dateText(share.created)}`,
      (share.recipient ? '' : action('复制', '', 'copy', 'quiet', `data-value="${escape(`${location.origin}/s/${share.id}`)}"`)) + action('撤销', '', 'revoke-share', 'quiet', `data-id="${share.id}" data-item="${id}"`))).join('')}</div></section>` : ''}`);
  if (cards) updateSharePreview(dialog.querySelector('form'));
}

function updateSharePreview(form) {
  const card = form.elements.shareMode.value === 'card';
  form.querySelector('#share-parts').hidden = !card;
  form.querySelector('#live-share-note').hidden = card;
  if (!card) return;
  const item = projectShare(ownItem(form.dataset.id), new FormData(form).getAll('parts'));
  const allowed = new Set(state.items.filter(entry => entry.visibility === 'public' || (form.elements.recipient.value && entry.visibility === 'friends')).map(entry => entry.id));
  item.body = redactDocumentLinks(item.body, item.bodyFormat, allowed);
  const message = form.elements.message.value.trim();
  form.querySelector('#share-preview').innerHTML = `<h3>${escape(item.title)}</h3>${shareMessage(message)}${readItem(item)}`;
}

const shareMessage = message => message ? `<blockquote class="share-message">${escape(message)}</blockquote>` : '';

const importKinds = () => Object.keys(IMPORT_TARGETS).filter(kind => registry.get(COLLECTION_TYPE, IMPORT_TARGETS[kind].type));
const providerOptions = kind => ({ douban: '豆瓣', ...(kind === 'book' ? { weread: '微信读书', reading: '阅读记录（划线、想法、书评）' } : {}), ...(kind === 'music' ? { netease: '网易云音乐' } : {}) });
const importStatusLabels = (kind, provider) => ({ ...statusLabels, ...(provider === 'douban' ? DOUBAN_STATUS_LABELS : mediaStatusLabels)[kind] });
const importStatuses = (labels, selected) => ['done', 'active', 'queued'].map(status => `<label class="checkbox"><input type="checkbox" name="statuses" value="${status}" ${selected.includes(status) ? 'checked' : ''}>${labels[status]}</label>`).join('');
function doubanExportGuide(kind) {
  const list = kind === 'film' ? '片单' : '书单';
  const label = DOUBAN_STATUS_LABELS[kind].done;
  return `<details class="extra douban-export-guide"><summary>用浏览器扩展导出豆瓣${list} ${icon('down', 15)}</summary>
    <div class="extra-fields">
    <ol><li>下载并解压扩展。在桌面版 Edge 打开 <code>edge://extensions</code>，开启「开发人员模式」，点击「加载解压缩的扩展」，选中解压得到的 <code>douban-export</code> 文件夹。</li>
    <li>登录豆瓣，打开未筛选的「${label}」列表第一页。在浏览器的扩展菜单点「回写 · 豆瓣收藏导出」，再点「读取${list}」。</li>
    <li>核对读取数量后下载 JSON，回到这里选择文件并预览。读取中断时也可以保存已经读到的条目。</li></ol>
    <div class="douban-export-tools"><a class="button secondary" href="/downloads/liucang-douban-extension.zip" download>${icon('down', 16)}下载浏览器扩展</a>
    <a class="button quiet" href="https://${IMPORT_TARGETS[kind].douban}/mine?status=collect" target="_blank" rel="noopener noreferrer">打开豆瓣「${label}」</a></div>
    <p class="muted">也可从豆瓣 App 的「设置 → 个人信息管理 → 个人信息下载」获取副本。<a class="source" href="https://www.douban.com/about/privacy" target="_blank" rel="noopener noreferrer">豆瓣说明</a></p></div></details>`;
}

function importModal(kind = '', provider = 'douban', restore = {}) {
  const kinds = importKinds();
  if (!kinds.length) throw new Error('请先启用书籍、电影或音乐插件');
  if (!kinds.includes(kind)) kind = kinds[0];
  if (!Object.hasOwn(providerOptions(kind), provider)) provider = 'douban';
  modal('从第三方导入', `<form data-form="import-preview"><div class="form-grid">
    <label>导入到<select name="kind">${options(Object.fromEntries(kinds.map(kind => [kind, IMPORT_TARGETS[kind].name])), kind)}</select></label>
    <label>导入来源<select name="provider">${options(providerOptions(kind), provider)}</select></label></div>
    <div id="import-input" class="import-input"></div><p class="muted import-preview-progress" role="status" hidden></p>${errorMessage}${footer('预览导入')}</form>`, true);
  const form = dialog.querySelector('form');
  form.doubanDraft = restore;
  form.dataset.doubanMode = restore.mode || 'profile';
  showImportInput(form);
}

function showImportInput(form) {
  const provider = form.elements.provider.value;
  const kind = form.elements.kind.value;
  const mode = form.dataset.doubanMode || 'profile';
  const paged = ['book', 'film'].includes(kind);
  const draft = form.doubanDraft;
  const selected = provider === 'douban' ? draft.statuses || ['done', 'active', 'queued'] : ['done', 'active'];
  const labels = importStatusLabels(kind, provider);
  const statuses = `<fieldset class="import-states"><legend>导入状态</legend>${importStatuses(labels, selected)}</fieldset>`;
  const keyLink = `<a class="source" href="https://weread.qq.com/r/weread-skills" target="_blank" rel="noopener noreferrer">获取微信读书 API Key ${icon('external', 14)}</a>`;
  const keyInput = required => `<label>微信读书 API Key<input type="password" name="apiKey" ${required ? 'required' : ''} autocomplete="off" maxlength="504" placeholder="wrk-…"></label>`;
  const profileInput = required => `<label>豆瓣用户名或个人主页<input name="profile" value="${escape(draft.profile || '')}" ${required ? 'required' : ''} maxlength="250" placeholder="https://www.douban.com/people/…/"></label>`;
  const target = form.querySelector('#import-input');
  if (provider === 'reading') {
    target.innerHTML = `<p class="muted">可填写一个或两个来源。微信读书读取密钥授权账号的划线、想法和书评。豆瓣读取指定账号的公开读书笔记和书评。</p>
      <div class="reading-import-sources"><fieldset><legend>微信读书</legend>${keyInput(false)}${keyLink}</fieldset>
      <fieldset><legend>豆瓣</legend>${profileInput(false)}</fieldset></div>
      <details class="extra"><summary>导入已保存的豆瓣书评或笔记 ${icon('down', 15)}</summary><div class="extra-fields">
      <p class="muted">用浏览器保存豆瓣的单篇书评或读书笔记详情页。可选择多份 HTML，包括登录后才能打开的正文。</p>
      <label>豆瓣书评或笔记网页<input type="file" name="writingFiles" accept=".html,.htm" multiple></label></div></details>`;
    return;
  }
  let fields;
  if (provider === 'weread') fields = `
    <p class="muted">使用微信读书签发的 API Key。回写不会保存密钥。</p>
    ${keyLink}${keyInput(true)}
    ${statuses}`;
  else if (provider === 'netease') fields = `<p class="muted">可复制网页中可见的收藏专辑列表后粘贴，也可批量粘贴专辑链接或上传保存的网页。回写会读取可访问的专辑详情。</p>
    <label>网易云专辑链接<textarea name="albumLinks" rows="3" placeholder="每行一个网易云专辑链接"></textarea></label>
    <label>收藏专辑网页（可选）<input type="file" name="albumFile" accept=".html,.htm"></label>`;
  else fields = `<label>导入方式<select name="doubanMode">${options({ profile: '读取豆瓣公开主页', file: '上传导出文件或网页' }, mode)}</select></label>
    ${mode === 'profile' ? `${profileInput(true)}${statuses}` : `
    <p class="muted">在豆瓣打开「${labels[draft.status || 'done']}」等收藏列表，用「另存为」保存第一页。${paged ? '预览时会尝试读取后续公开分页。' : '每份 HTML 对应保存时的一页，可以分次添加各页。'}</p>
    <label>添加豆瓣文件<input type="file" name="importFiles" accept=".csv,.tsv,.json,.html,.htm" multiple></label>
    <ul class="import-file-picker" aria-label="已选文件" hidden></ul>
    ${paged ? `<label class="checkbox"><input type="checkbox" name="followPages" ${draft.followPages === false ? '' : 'checked'}>自动读取豆瓣后续分页</label>${doubanExportGuide(kind)}` : ''}
    <label>文件未标状态时<select name="fallbackStatus">${options(labels, draft.status || 'done')}</select></label>`}`;
  const lookupLabel = provider === 'weread' ? '核对豆瓣版本' : kind === 'book' ? '读取豆瓣版本资料' : kind === 'film' ? '补全豆瓣电影资料' : '查找并补全公开资料';
  const writingOption = kind === 'book' && (provider === 'weread' || (provider === 'douban' && mode === 'profile'))
    ? `<label class="checkbox"><input type="checkbox" name="includeWritings" ${draft.includeWritings ? 'checked' : ''}>${provider === 'weread' ? '同时导入自己的划线、想法和书评' : '同时导入该账号的公开笔记和书评'}</label>` : '';
  target.innerHTML = fields + writingOption + `<details class="surface-section"><summary>资料补全设置</summary><label class="checkbox"><input type="checkbox" name="lookup" ${draft.lookup === false ? '' : 'checked'}>${lookupLabel}</label>
    <p class="muted">${provider === 'weread' ? '自动匹配优先核对 ISBN。缺少 ISBN 时，出版资料足够才能确认版本。' : '信息可用时，会在回写显示封面和来源资料。'}</p></details>`;
  const connected = hasCapability(registry, provider);
  if (!connected) target.insertAdjacentHTML('beforeend', '<p class="muted">此来源连接未启用。已保存的本地文件仍可导入，在线读取与资料补全需先在插件中心启用对应连接。</p>');
  if (!connected || (kind === 'book' && !hasCapability(registry, 'douban'))) {
    form.elements.lookup.checked = false;
    form.elements.lookup.disabled = true;
  }
  if (!connected && form.elements.followPages) { form.elements.followPages.checked = false; form.elements.followPages.disabled = true; }
  renderImportFiles(form);
}

function renderImportFiles(form) {
  const list = form.querySelector('.import-file-picker');
  if (!list) return;
  const files = form.doubanDraft.files || [];
  list.hidden = !files.length;
  list.innerHTML = files.map((file, index) => `<li><span>${escape(file.name)}</span>
    ${iconButton(`移除 ${escape(file.name)}`, 'close', 'remove-import-file', `type="button" data-index="${index}"`)}</li>`).join('');
}

function importFileReport(summary, kind, labels, online = []) {
  if (!summary) return '';
  const statusLinks = (links = []) => links.map(({ status, url }) =>
    `<a class="source" href="${escape(url)}" target="_blank" rel="noopener noreferrer">打开豆瓣${escape(labels[status])}列表 ${icon('external', 14)}</a>`).join('');
  const pages = summary.files.map(({ name, count, ignored, page }) => {
    const description = page?.issue === 'profile' ? '这是个人主页，请打开对应的完整收藏列表后保存。'
      : page?.issue === 'unknown' ? '未找到可识别的收藏列表，请核对文件。'
        : [page?.status && labels[page.status], page?.number ? `第 ${page.number} 页` : '', `识别 ${count} 条`,
          page?.total != null && !page.filtered ? `豆瓣列表共 ${page.total} 条` : '', ignored ? `${ignored} 条未识别` : ''].filter(Boolean).join(' · ');
    return `<li><strong>${escape(name)}</strong><span>${escape(description)}</span>${page?.issue === 'profile' ? `<div>${statusLinks(page.lists)}</div>` : ''}</li>`;
  }).join('');
  let onlineIndex = 0;
  const continuations = summary.continuations.map(({ status, count, total, filtered, moreUrl, morePage }) => {
    const result = doubanListAddress(moreUrl, kind) ? online[onlineIndex++] : null;
    const expected = filtered ? null : result?.total ?? total;
    const covered = count + (result?.added || 0);
    const progress = `${labels[status]} · ${result ? '本次覆盖' : '已上传网页覆盖'} ${covered}${expected !== null ? ` / ${expected}` : ''} 条。`;
    const reasons = { access: '豆瓣要求登录、验证或拒绝访问。', rate: '豆瓣暂时限制读取频率。', missing: '豆瓣未提供该分页。',
      format: '下一页的内容或分页信息无法确认。', network: '暂时无法连接豆瓣。', repeated: '豆瓣返回了重复的分页。',
      limit: '已达到本次读取上限。', time: '已达到本次读取时限。' };
    const details = result ? `已在线读取 ${result.pages} 页，补充 ${result.added} 条。${reasons[result.issue] ||
      (expected !== null && covered < expected ? '豆瓣没有提供更多可读取的分页。' : '')}`
      : filtered ? '当前保存的是筛选后的列表。' : '';
    const link = result ? result.resumeUrl : moreUrl;
    const linkText = (!result || (!result.pages && link === moreUrl)) && morePage ? `打开豆瓣第 ${morePage} 页` : '打开豆瓣未读到的页';
    return `<div class="import-file-continuation"><span>${escape(progress)}${escape(details)}</span>${link ?
      `<a class="source" href="${escape(link)}" target="_blank" rel="noopener noreferrer">${linkText} ${icon('external', 14)}</a>` : ''}</div>`;
  }).join('');
  return `<section class="import-file-report" aria-label="文件识别结果"><ul class="import-sections">${pages}</ul>
    ${continuations}${action('继续添加文件', 'upload', 'import-back', 'secondary', 'type="button" data-mode="file" data-add-files="1"')}</section>`;
}

function importPreview(batch) {
  const { kind, provider, entries, ignored, warnings, sections, writings, writingWarnings, fileSummary, online } = batch;
  const ready = entries.filter(entry => entry.state === 'ready').length;
  const associations = entries.filter(entry => entry.state === 'associate').length;
  const duplicates = entries.filter(entry => entry.state === 'duplicate').length;
  const skipped = entries.length - ready - associations - duplicates + ignored;
  const labels = importStatusLabels(kind, provider);
  const explanations = { access: '豆瓣拒绝公开访问', rate: '豆瓣暂时限制读取频率', missing: '豆瓣未提供此列表',
    format: '页面未返回可识别的条目', network: '暂时无法读取列表', pages: '还有分页没有读取', partial: '网页只返回了部分条目', repeated: '豆瓣返回了重复分页' };
  const statusRows = sections?.map(({ status, issue, count, total, url }) => {
    const label = labels[status];
    const countText = total !== null ? `已读取 ${count} / ${total} 条` : count ? `已读取 ${count} 条` : issue ? '未读取' : '0 条';
    return `<li><strong>${label}</strong><span>${countText}${issue ? ` · ${explanations[issue]}` : ''}</span>
      ${issue ? `<div><a class="source" href="${escape(url)}" target="_blank" rel="noopener noreferrer">打开豆瓣的${label}列表</a>
      ${action('导入保存的网页', 'upload', 'import-back', 'quiet', `type="button" data-mode="file" data-status="${status}"`)}</div>` : ''}</li>`;
  }).join('');
  const items = entries.map(({ state, record, detail, similar }, index) => `<label class="import-row">
      <input type="checkbox" name="selection" value="${index}" ${state === 'ready' || state === 'associate' ? 'checked' : 'disabled'}>
      <span><strong>${escape(record.title)}</strong><small>${escape([record.creator, kind === 'film' ? record.year : '', record.date,
        labels[record.status], kind === 'film' && record.rating ? `豆瓣评分 ${record.rating}/5` : '', detail].filter(Boolean).join(' · '))}</small>
      ${kind === 'film' && record.note ? `<span class="writing-import-excerpt">${escape(record.note.slice(0, 140))}${record.note.length > 140 ? '…' : ''}</span>` : ''}
      ${similar?.length ? `<small>同名同作者 · ${escape(similar.map(book => [book.edition, book.isbn, book.reason].filter(Boolean).join(' · ')).join('；'))}</small>` : ''}</span></label>`).join('');
  const readyWritings = writings?.filter(entry => entry.state === 'ready').length || 0;
  const writingRows = writings?.map(({ state, record }, index) => {
    if (!record) return '';
    const excerpt = documentExcerpt(record.body, PLAIN_TEXT);
    return `<label class="import-row writing-import-row" data-writing-kind="${escape(record.writingKind)}">
    <input type="checkbox" name="writingSelection" value="${index}" ${state === 'ready' ? 'checked' : 'disabled'}>
    <span><small>${escape([IMPORT_PROVIDERS[record.provider], READING_WRITING_LABELS[record.writingKind], record.bookTitle, record.chapter, record.date, state === 'duplicate' ? '已导入' : ''].filter(Boolean).join(' · '))}</small>
    <strong>${escape(record.title)}</strong>${excerpt !== record.title ? `<span class="writing-import-excerpt">${escape(excerpt.slice(0, 170))}${excerpt.length > 170 ? '…' : ''}</span>` : ''}</span></label>`;
  }).join('');
  const writingKinds = Object.fromEntries(Object.entries(READING_WRITING_LABELS).flatMap(([key, name]) => {
    const count = writings?.filter(entry => entry.record?.writingKind === key).length || 0;
    return count ? [[key, `${name} · ${count} 条`]] : [];
  }));
  modal(`导入预览 · ${IMPORT_PROVIDERS[provider] || '阅读记录'}`, `<form data-form="import-commit">
    ${provider === 'reading' ? '' : `<p>${ready} 条收藏可导入${associations ? `，${associations} 条可关联到已收藏版本` : ''}，${duplicates} 条重复，${skipped} 条未识别或不适用。导入后默认仅自己可见。</p>`}
    ${statusRows ? `<ul class="import-sections" aria-label="各状态的读取结果">${statusRows}</ul>` : ''}
    ${importFileReport(fileSummary, kind, labels, online)}
    ${warnings?.map(warning => `<p class="muted">${escape(warning)}</p>`).join('') || ''}<p class="muted import-progress" role="status" hidden></p>
    ${ready || associations ? '<label class="checkbox"><input type="checkbox" id="select-import-all" checked>全选可导入或关联的记录</label>' : ''}
    ${items ? `<div class="import-list">${items}</div>` : ''}
    ${writings ? `<section class="writing-import-preview" aria-label="阅读记录">${provider === 'reading' ? '' : '<h3>阅读记录</h3>'}
      <p class="muted">${readyWritings} 条可导入，${writings.length - readyWritings} 条已导入或无法识别。可确认版本的记录会出现在书籍详情，其余可在书架的「待关联的阅读记录」中处理。记录仅自己可见。</p>
      ${writingWarnings?.map(warning => `<p class="muted">${escape(warning)}</p>`).join('') || ''}
      ${Object.keys(writingKinds).length > 1 ? `<label>查看类型<select name="writingFilter">${options({ '': '全部类型', ...writingKinds }, '')}</select></label>` : ''}
      ${readyWritings ? '<label class="checkbox"><input type="checkbox" id="select-writing-all" checked>全选可导入的记录</label>' : ''}
      ${writingRows ? `<div class="import-list">${writingRows}</div>` : ''}</section>` : ''}
    ${errorMessage}<div class="dialog-footer">${action('返回上一步', 'left', 'import-back', 'secondary', 'type="button"')}
      <button type="submit" class="button primary" ${ready || associations || readyWritings ? '' : 'disabled'}>导入所选</button></div></form>`, true);
  dialog.querySelector('form').importBatch = batch;
}

async function repairImports(kind, itemId = '') {
  const active = importKinds();
  kind = active.includes(kind) ? kind : active.includes('book') ? 'book' : active[0];
  if (!kind) return;
  const { entries } = await request(`/api/imports/enrich?kind=${kind}`);
  const rows = entries.filter(row => !itemId || row.id === itemId).map(row => `<div class="repair-row"><label class="import-row"><input type="checkbox" name="items" value="${escape(row.id)}" ${itemId || !row.cover || !row.edition || row.sources < 2 ? 'checked' : ''}>
    <span><strong>${escape(row.title)}</strong><small>${escape([IMPORT_PROVIDERS[row.provider], row.creator, row.cover ? '' : '缺封面',
      row.edition ? '' : kind === 'film' ? '缺上映年份' : '缺版本或发行信息', `${row.sources} 条来源`].filter(Boolean).join(' · '))}</small></span></label>
    ${kind === 'book' ? action('搜豆瓣选版本', 'search', 'select-book-source', 'quiet', `type="button" data-id="${escape(row.id)}"`) : ''}</div>`).join('');
  modal('补全导入资料', `<form data-form="repair-imports" data-item="${escape(itemId)}">
    ${itemId ? `<input type="hidden" name="repairKind" value="${kind}">` : `<label>收藏类型<select name="repairKind">${options(Object.fromEntries(active.map(key => [key, IMPORT_TARGETS[key].name])), kind)}</select></label>`}
    ${kind === 'book' && entries.some(row => row.provider === 'weread') ? `<label>微信读书 API Key（可选）<input type="password" autocomplete="off" name="apiKey" maxlength="504" placeholder="用于补全微信读书的封面和版本"></label>` : ''}
    <p class="muted">${kind === 'book' ? '微信读书资料从原站补全。核对豆瓣时优先使用 ISBN，仍无法确认可点「搜豆瓣选版本」。' : '从导入来源读取可用的版本和封面。'}</p>
    <label class="checkbox"><input type="checkbox" name="lookup" checked>${kind === 'book' ? '从豆瓣补全或核对版本' : '查询公开资料'}</label>
    ${rows ? `<div class="import-list">${rows}</div>` : '<p class="muted">这个类型还没有可补全的导入条目。</p>'}
    <p class="muted import-progress" role="status" hidden></p>${errorMessage}
    ${footer('补全所选')}</form>`, true);
  dialog.querySelector('[type="submit"]').disabled = !rows;
}

function selectBookSource(id) {
  const item = ownItem(id);
  const definition = item && registry.get(COLLECTION_TYPE, item.type);
  const binding = catalogForType(definition);
  if (binding?.kind !== 'book') return;
  const fields = Object.values(binding.fields);
  modal('搜豆瓣选版本', `<form data-form="select-book-source" data-id="${escape(id)}">
    <p><strong>${escape(item.title)}</strong>${item.fields.author ? ` · ${escape(item.fields.author)}` : ''}</p>
    <input type="hidden" name="title" value="${escape(item.title)}">
    ${fields.map(field => `<input type="hidden" name="ext-${escape(field)}" value="${escape(item.fields[field] || '')}">`).join('')}
    <div id="catalog-lookup"></div>${errorMessage}${footer('保存所选版本', action('返回收藏', 'left', 'open-item', 'quiet', `type="button" data-id="${escape(id)}"`))}</form>`, true);
  const form = dialog.querySelector('form');
  form.initialCatalogIsbn = normalizeIsbn(String(item.fields[binding.fields.isbn] || '')) || '';
  form.allowCatalogCover = !item.cover;
  form.catalogFields = fields;
  form.querySelector('[type="submit"]').disabled = true;
  mountCatalogLookup(form, definition, request, state.catalogProviders, { repair: true });
}

function addBookSource(id) {
  const item = ownItem(id);
  if (!item) return;
  modal('添加来源链接', `<form data-form="add-book-source" data-id="${escape(id)}">
    <label>网址<input name="url" type="url" required autofocus maxlength="2048" placeholder="https://…"></label>
    <label>名称（可选）<input name="title" maxlength="150" placeholder="例如 出版社书目"></label>
    <p class="muted">保存链接后，可在收藏详情打开。书目资料可以在编辑收藏时手动填写。</p>
    ${errorMessage}${footer('保存链接', action('返回收藏', 'left', 'open-item', 'quiet', `type="button" data-id="${escape(id)}"`))}</form>`);
}

function authForm(actionName, claim = false) {
  const register = actionName === 'register';
  return `<form data-form="auth" data-auth="${actionName}">${register ? '<label>昵称<input name="name" maxlength="32" placeholder="在收藏册里显示的名字"></label>' : ''}
    <label>用户名<input name="handle" required maxlength="24" pattern="[A-Za-z0-9_\\-]{3,24}" autocomplete="username" placeholder="字母、数字、下划线或连字符" ${register ? '' : 'autofocus'}></label>
    <label>密码<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}" placeholder="至少 8 位"></label>
    ${claim ? (state.interview ? '<p class="muted">临时账户可用来体验好友与分享。请使用新密码，退出后账户与收藏一起清空。</p>' : '<p class="muted">当前体验空间的收藏和设置将保存在新账户中。</p>') : ''}${errorMessage}${footer(register ? '创建账户' : '登录')}</form>`;
}

function authScreen() {
  document.title = '回写 Writurn · 我的收藏空间';
  if (state.interview) {
    root.innerHTML = `<main class="standalone"><div class="standalone-brand">${brand()}</div><div class="standalone-card"><h1>使用回写</h1><p>收藏与文稿只在本次体验中保留。</p><div class="auth-actions">${action('进入体验空间', 'arrow', 'guest', 'primary')}<a class="button secondary" href="/">返回项目介绍</a></div></div></main>`;
    return;
  }
  root.innerHTML = `<main class="standalone"><div class="standalone-brand">${brand()}</div><div class="standalone-card"><h1>打开你的收藏册</h1>${authForm('login')}<div class="auth-actions">${action('创建账户', '', 'register', 'quiet')}${action('试用示例空间', 'arrow', 'guest', 'quiet')}</div></div><a class="source" href="${DEVELOPER_PATH}">${DEVELOPER_TITLE}</a></main>`;
}

function mountDocs(host) {
  return loadWorkspace(host, './developer-docs.js', ({ developerDocs }) => {
    host.innerHTML = developerDocs();
    scrollToDocSection();
  });
}
function scrollToDocSection() {
  document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

function accountModal() {
  if (state.interview) {
    modal('体验空间', `<div class="panel">${row('people', escape(state.user.name), state.user.handle ? `@${escape(state.user.handle)}` : '临时访客', state.user.handle ? '' : action('设置临时账户', '', 'register', 'secondary'))}</div><p>可在本次体验中保存文稿、安装插件。退出体验后，本次内容会清空。</p><div class="dialog-footer"><span></span>${action('退出体验', '', 'logout', 'secondary')}</div>`);
    return;
  }
  modal('我的账户', `<div class="panel">${row('people', escape(state.user.name), state.user.handle ? `@${escape(state.user.handle)}` : '体验空间', state.user.handle ? '' : action('创建账户', '', 'register', 'secondary'))}</div>
    ${state.user.handle ? '' : '<p class="muted">创建账户后，可以在其他设备登录并保留当前收藏。</p>'}
    <div class="dialog-footer"><span></span>${action('退出', '', 'logout', 'secondary')}</div>`);
}

function confirm(title, message, label, name, attrs = '') {
  modal(title, `<p>${message}</p><div class="dialog-footer">${action('取消', '', 'close', 'secondary')}${action(label, '', name, 'primary', attrs)}</div>`);
}

async function openReadingPage(shared) {
  const id = encodeURIComponent(location.pathname.split('/').at(-1));
  try {
    const { item, author, message, reader, groupBooks, readingContext, writtenFor, writings,addenda } = await request(shared ? `/api/shared/${id}` : `/api/items/${id}/read`);
    applyPresentation(document.documentElement, reader);
    $('meta[name="theme-color"]').content = (reader?.colors ?? PALETTES[''].colors).background;
    document.title = `${item.title} · 回写 Writurn`;
    const reading = groupBooks ? readBookGroup(item, groupBooks) : readItem(readingContext ? readingDisplay(item, readingContext) : item, false, author, readingContext);
    const parentBooks = writtenFor?.length ? `<div class="tag-list">${writtenFor.map(book => `<a class="source" href="/items/${book.id}">${escape(book.title)}</a>`).join('')}</div>` : '';
    root.innerHTML = `<main class="standalone reading"><a class="standalone-brand" href="/">${brand()}</a><div class="standalone-card shared"><h1>${escape(item.title)}</h1>${shareMessage(message)}${item.type==='liucang-questions/question'?`<a class="button secondary" href="/questions?id=${item.id}">打开问题页与材料 →</a>`:''}${parentBooks}${reading}${readingAddendaMarkup(addenda)}${writings ? bookReadingSections(item, writings, false) : ''}</div></main>`;
  } catch (error) {
    root.innerHTML = `<main class="standalone"><a class="standalone-brand" href="/">${brand()}</a>${empty('lock', shared ? '无法打开分享' : '无法打开收藏', escape(error.message), '<a class="button secondary" href="/">前往回写首页</a>')}</main>`;
  }
}

function roomHomeEnabled(){try{return localStorage.getItem('liucang-home:'+state.user?.id)==='room';}catch{return false;}}
function setRoomHome(enabled){localStorage.setItem('liucang-home:'+state.user.id,enabled?'room':'home');toast(enabled?'首页将展示我的房间':'已恢复收藏首页');}
document.addEventListener('change',e=>{if(e.target.matches('[data-home-room]')){try{setRoomHome(e.target.checked);}catch{toast('浏览器无法保存首页偏好',true);}}});
async function enter(user) {
  if (state.user?.id !== user?.id) {
    delete state.bookExportDraft;
    delete state.exportScopeHint;
    mediaFilters.clear();
    Object.assign(pluginBrowser, { view: '', query: '', group: '' });
  }
  state.user = user;
  if (!user) {
    Object.assign(state, { presentationPreferences: {}, categoryCovers: {}, categoryPicks: {}, openCategoryPick: null, filmRecords: {}, homeEditing: false, reading: DEFAULT_READING, shelfPreferences: {}, layoutPreferences: {}, layoutSettingsScope: 'library' });
    theme();
    if (location.pathname === DEVELOPER_PATH) {
      document.title = `${DEVELOPER_TITLE} · 回写 Writurn`;
      root.innerHTML = `<header class="developer-public-bar"><a class="standalone-brand" href="/">${brand()}</a><a class="button secondary" href="/">打开回写 ${icon('arrow', 16)}</a></header><main class="developer-public"></main>`;
      await mountDocs(root.querySelector('.developer-public'));
      return;
    }
    return authScreen();
  }
  if (!state.interview) localStorage.setItem('liucang-visited', '1');
  await refresh();
  if(state.page==='home'&&roomHomeEnabled()&&registry.list(ROOM_CONTRACT).length)state.page='room';
  shell();
  if (state.page === 'developer') scrollToDocSection();
}

function workspaceHasChanges(reloading=false) {
  return [...document.querySelectorAll(reloading?'[data-leave-guard],[data-reload-guard]':'[data-leave-guard]')].some(host=>host.hasUnsavedChanges?.());
}
let navigationTicket=0;
async function navigate(page, changeHistory = true, scope = ALL_SHELF) {
  const ticket=++navigationTicket;
  if(page==='home'&&roomHomeEnabled()&&registry.list(ROOM_CONTRACT).length)page='room';
  if (!Object.hasOwn(pages, page)) return false;
  if ((document.querySelector('#room-studio')?.roomHasChanges?.()||workspaceHasChanges()) && !window.confirm('当前页面还有未保存的调整，仍然离开？')) return false;
  if (page === 'people') {const people=await request('/api/people');if(ticket!==navigationTicket)return false;Object.assign(state,people);}
  const isDoc = page === 'developer';
  const path = workspacePath(page);
  if (changeHistory && location.pathname + location.search !== path) {
    history.replaceState({ page: state.page, scope: state.scope, workspacePosition }, '');
    history.pushState({ page, scope, workspacePosition: workspacePosition + 1 }, '', path);
  }
  workspacePosition = history.state?.workspacePosition ?? workspacePosition;
  state.page = page;
  state.openCategoryPick = null;state.homeEditing=false;
  state.friend = null;
  state.scope = scope;
  state.query = '';
  shell();
  window.scrollTo(0, 0);
  if (isDoc) scrollToDocSection();
  return true;
}

async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    toast('已复制');
  } catch {
    modal('复制内容', `<p class="muted">长按或选中文本复制。</p><input autofocus readonly value="${escape(value)}" aria-label="要复制的内容">`);
    dialog.querySelector('input').select();
  }
}

const actions = {
  'workspace-back': () => {
    const currentPosition = history.state?.workspacePosition ?? workspacePosition;
    if (workspacePosition <= 0 || currentPosition !== workspacePosition) return;
    const changed = new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }));
    history.back();
    return changed;
  },
  'download-recovery-draft':()=>{const draft=dialog.recoveryDraft;if(draft)downloadJson(draft,'回写-恢复草稿-'+draft.id+'.json');},
  'film-focus': ({ value }) => {
    if (!Object.hasOwn(FILM_RECORD_FILTERS, value)) return;
    const prior = mediaFilters.get(state.scope) || {};
    mediaFilters.set(state.scope, { ...prior, focus: prior.focus === value ? 'all' : value });
    renderPage();
    document.querySelector(`.film-focuses [data-value="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
  },
  'toggle-home-editing': () => {state.homeEditing=!state.homeEditing;renderPage();},
  'presentation-reader': ({id})=>openPresentationReader(id),
  'apply-presentation': ({target})=>{const root=document.querySelector(`[data-extension-target="${target}"]`);return savePresentation(target,root.querySelector('[data-extension-select]').value);},
  'reset-presentation': ({target})=>savePresentation(target,''),
  'guide-open': ({id}) => { const section = document.getElementById('guide-'+id); if (section?.classList.contains('guide-chapter')) { section.open = true; section.scrollIntoView({block:'start'}); section.querySelector('summary').focus({preventScroll:true}); } },
  'guide-copy': ({key}) => { if (pluginTutorial && Object.hasOwn(pluginTutorial.GUIDE_PROMPTS,key)) return copy(pluginTutorial.GUIDE_PROMPTS[key]); },
  'guide-download': () => downloadJson(pluginTutorial.GUIDE_STARTER, 'my-exhibition-diary.json'),
  'guide-presentation': async ({kind}) => { if(!['floating-home','spring-reader'].includes(kind))return;const spec=await request('/examples/'+kind+'.json');pluginEditor();const form=dialog.querySelector('form');form.elements.manifest.value=JSON.stringify(spec,null,2);updatePluginTemplate(form); },
  'guide-starter': () => {
    pluginEditor();
    const form = dialog.querySelector('form');
    form.elements.manifest.value = JSON.stringify(pluginTutorial.GUIDE_STARTER, null, 2);
    updatePluginTemplate(form);
  },
  'category-cover': editCategoryCover,
  'category-picks': ({scope}) => editCategoryPicks(scope),
  'home-inscription': () => modal('首页题句', `<form data-form="home-inscription">${inscriptionFields(state.homeQuote ?? DEFAULT_HOME_INSCRIPTION)}${errorMessage}${footer('保存题句', '<button type="button" class="button quiet" data-action="close">取消</button>')}</form>`),
  'plugin-view': ({ value }) => {
    if (pluginBrowser.view === value) return;
    pluginBrowser.view = value;
    pluginBrowser.query = '';
    pluginBrowser.group = '';
    renderPage();
    document.querySelector(`.hub-tab[data-value="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
  },
  'clear-plugin-search': () => {
    const search = document.querySelector('#plugin-search');
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.focus();
  },
  'writing-image': () => openWritingImage(dialog.querySelector('form')),
  'writing-image-library': async () => {
    const form=dialog.querySelector('form'), result=await request('/api/writing-images');
    if (!form.isConnected) return;
    const gallery=form.querySelector('.writing-image-library'); gallery.hidden=false;
    gallery.innerHTML=result.images.map((img,index)=>`<div><button type="button" data-action="reuse-writing-image" data-url="${escape(img.url)}" aria-label="使用图片 ${index+1}"><img src="${escape(img.url)}" alt="已上传图片 ${index+1}"></button><button type="button" class="button quiet" data-action="remove-writing-image" data-url="${escape(img.url)}">删除未引用图片</button></div>`).join('') || '<p class="muted">还没有上传图片。</p>';
  },
  'reuse-writing-image': ({url}) => { const form=dialog.querySelector('form'); form.writingImage=url; previewWritingImage(form); },
  'remove-writing-image': async ({url}) => {
    if (!confirm('删除这张未引用图片？此操作不能撤销。')) return;
    await request(url,'DELETE'); await actions['writing-image-library']();
  },
  'cancel-writing-image': () => { dialog.querySelector('.writing-image-panel').hidden=true; },
  'preview-writing-image': () => {
    const form=dialog.querySelector('form'), url=form.querySelector('[data-writing-image-url]').value.trim();
    if (!imageDestination(url)) throw new Error('请填写有效的 http 或 https 图片网址');
    form.writingImage=imageDestination(url); previewWritingImage(form);
  },
  'insert-writing-image': async () => {
    const form=dialog.querySelector('form'), body=form.elements.body;
    if (!form.writingImage) throw new Error('请先选择图片或预览图片链接');
    let src=form.writingImage;
    if (src.startsWith('data:')) {
      const result=await request('/api/writing-images','POST',{image:src});
      if (!form.isConnected) return;
      src=result.url; form.writingImage=src;
    }
    const markup=makeDocumentImage(form.querySelector('[data-writing-image-caption]').value,src,form.querySelector('[data-writing-image-width]').value,form.querySelector('[data-writing-image-align]').value,'block',form.querySelector('[data-writing-image-span]').value);
    const position=form.imageRange?.value === body.value ? form.imageRange.position : body.selectionStart;
    const lineEnd=body.value.indexOf('\n',position), offset=lineEnd < 0 ? body.value.length : lineEnd;
    const insert='\n\n'+markup+'\n\n';
    if (form.imageReplacement) {
      if (body.value !== form.imageRange.value) throw new Error('正文已变化，请重新点击图片调整');
      const {start,end}=form.imageReplacement;
      if (body.value.length-(end-start)+markup.length > MAX_BODY_LENGTH) throw new Error('正文已接近字数上限');
      body.setRangeText(markup,start,end,'end'); form.liveBlock=null; form.imageReplacement=null;
      form.querySelector('.writing-image-panel').hidden=true; updateBodyPreview(form);restoreImageAnchor(form); toast('图片排版已更新'); return;
    }
    if (body.value.length+insert.length > MAX_BODY_LENGTH) throw new Error('正文已接近字数上限');
    body.setRangeText(insert,offset,offset,'end'); form.elements.bodyFormat.value=MARKDOWN; form.liveBlock=null;
    form.querySelector('.writing-image-panel').hidden=true; updateBodyPreview(form);
    restoreImageAnchor(form);toast('图片已插入正文');
  },
  'save-writing-draft': async () => { await dialog.querySelector(writingForm)?.writingDraft?.save(); toast('草稿已保存'); },
  'fork-writing-draft': async () => { await dialog.querySelector(writingForm)?.writingDraft?.fork(); toast('已保存独立草稿副本'); },
  'export-document': async () => {
    const form=dialog.querySelector(writingForm),panel=form.querySelector('.writing-export-panel');
    panel.hidden=false;form.querySelector('.draft-actions').open=false;
    if(!panel.dataset.mounted){const {mountDocumentExport}=await import('./document-export.js');if(!form.isConnected)return;await mountDocumentExport(panel,()=>({title:form.elements.title.value,body:form.elements.body.value,format:form.elements.bodyFormat.value}));panel.dataset.mounted='true';}
    panel.scrollIntoView({block:'start'});
  },
  'download-manuscript': () => {
    const form = dialog.querySelector(writingForm);
    const markdown = form.elements.bodyFormat.value === MARKDOWN;
    const title = form.elements.title.value || '未命名文稿';
    const body=form.elements.body.value;
    const content=markdown ? encodeMarkdownDocument({title,body,format:MARKDOWN}) : `${title}\n\n${body}`;
    downloadFile(content, title.replace(/[\\/:*?"<>|]/g, '-') + (markdown ? '.md' : '.txt'), 'text/plain;charset=utf-8');
  },
  'insert-reference': async ({ id }) => {
    const form = dialog.querySelector(writingForm), item = ownItem(id); if (!item) return;
    const { bibliography } = await workspaceModule('./writing-workspace.js');
    if (!form?.isConnected) return;
    const body = form.elements.body, citation = bibliography(item, form.elements.bodyFormat.value);
    const text = `\n\n${citation}\n`;
    if (body.value.length + text.length > MAX_BODY_LENGTH) throw new Error('插入参考条目后正文超过长度上限');
    const range = form.citationRange;
    body.setRangeText(text, body.value === range.value ? range.start : body.selectionStart, body.value === range.value ? range.end : body.selectionEnd, 'end');
    closeCitationPicker(form); updateBodyPreview(form); body.focus();
  },
  'detail-tab': ({ value }) => {
    if (dialog.dataset.item) detailTabs.set(dialog.dataset.item, value);
    for (const tab of dialog.querySelectorAll('[role="tab"]')) {
      const selected = tab.dataset.value === value;
      tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
    }
    for (const panel of dialog.querySelectorAll('[role="tabpanel"]')) panel.hidden = panel.id !== 'detail-panel-' + value;
  },
  navigate: ({ page, exportScope, scope, pluginId }) => {
    if (page === 'plugins' && pluginId) {
      pluginBrowser.view = state.plugins.some(plugin => plugin.id === pluginId) ? 'installed' : 'discover';
      pluginBrowser.query = pluginId;
      pluginBrowser.group = '';
    }
    if (page === 'bookExport') {
      state.exportScopeHint = exportScope ?? (state.page === 'library' ? state.scope : state.page === 'articles' ? `type:${ARTICLE}` : undefined);
    }
    return navigate(page, true, scope);
  },
  'reload-book-export': () => renderPage(),
  'enable-book-export': async () => {
    if (state.plugins.some(plugin => plugin.id === EXPORT_PLUGIN)) await request(`/api/plugins/${EXPORT_PLUGIN}`, 'PATCH', { enabled: true });
    else await request(`/api/plugins/catalog/${EXPORT_PLUGIN}`, 'POST');
    setPlugins(await request('/api/plugins'));
    if (state.page === 'bookExport') renderPage();
    toast('已启用收藏导出');
  },
  menu: () => {
    const expanded = $('#sidebar').classList.toggle('expanded');
    document.querySelectorAll('[data-action="menu"]').forEach(button => button.setAttribute('aria-expanded', String(expanded)));
  },
  category: ({ value }) => {
    state.scope = value;
    renderPage();
    document.querySelector('.shelf-tools .tab.selected')?.focus({ preventScroll: true });
    if (state.page === 'library' && value === `type:${IMPORT_TARGETS.book.type}`) promptForVersions();
  },
  'clear-media-filters': () => { mediaFilters.delete(state.scope); renderPage(); },
  'toggle-item-tag': ({ value }) => {
    const form = dialog.querySelector('form');
    const field = form.elements.tags;
    const labels = parseTags(field.value);
    if (!labels.includes(value) && labels.length >= 12) throw new Error('每条收藏最多 12 个标签');
    field.value = (labels.includes(value) ? labels.filter(label => label !== value) : [...labels, value]).join('，');
    refreshTagChoices(form);
    form.writingDraft?.schedule();
    form.querySelector(`[data-action="toggle-item-tag"][data-value="${CSS.escape(value)}"]`)?.focus();
  },
  layout: async ({ value }) => { await saveShelf(state.scope, { layout: value }); renderPage(); },
  'shelf-settings': shelfSettingsModal,
  'layout-settings': async () => {
    state.layoutSettingsScope = state.page === 'home' ? 'home' : layoutScope(state.scope);
    await navigate('settings');
    $('#page-layout-settings').scrollIntoView({ block: 'start' });
  },
  'appearance-defaults': () => {
    const form = $('#appearance-form');
    form.elements.theme.value = '';
    for (const [key, value] of Object.entries(DEFAULT_READING)) form.elements[key].value = value;
    updateAppearancePreview(form);
  },
  new: () => collectionPicker(),
  'new-writing': () => collectionPicker(true),
  'compose-type': ({ type }) => composer(null, type),
  'enable-collection': async ({ id, writing }) => {
    const installed = state.plugins.find(plugin => plugin.id === id);
    if (installed) await request(`/api/plugins/${id}`, 'PATCH', { enabled: true });
    else await request(`/api/plugins/catalog/${id}`, 'POST');
    setPlugins(await request('/api/plugins'));
    renderPage();
    composer(null, starterTypes[id], writing === 'true');
  },
  'edit-item': ({ id }) => composer(ownItem(id)),
  'write-film-review': ({id})=>{const film=ownItem(id);if(film)return startManuscript('film-review',film);},
  'edit-film-poster': ({ id }) => editFilmPoster(id),
  'edit-film-viewing': ({ id, entry, ticket }) => editFilmViewing(id, entry, ticket === 'true'),
  'download-film-ticket': async ({ id, entry }) => {
    const [{ viewings }, response] = await Promise.all([request(`/api/items/${id}/links`), fetch('/film-ticket.css')]);
    const viewing = viewings.find(viewing => viewing.id === entry);
    if (!viewing?.ticket || !response.ok) throw new Error('电子票根暂无法下载');
    const css = await response.text();
    downloadFile(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${escape(viewing.ticket.fields.title)} · 电子票根</title>
      <style>${css}body{margin:clamp(12px,5vw,40px)}@media print{body{margin:0}}</style>
      <main>${filmTicketMarkup(viewing)}</main></html>`, `电影票根-${viewing.date}.html`, 'text/html;charset=utf-8');
  },
  'delete-film-viewing': ({ id, entry }) => confirm('删除这次观影记录？', '这次观影记录及附带的票根和原图将一并删除。',
    '删除记录', 'confirm-film-viewing-delete', `data-id="${id}" data-entry="${entry}"`),
  'confirm-film-viewing-delete': async ({ id, entry }) => {
    await request(`/api/films/${id}/viewings/${entry}`, 'DELETE');
    renderPage();await openOwnItem(id,'viewings');
    toast('已删除观影记录');
  },
  'open-item': ({ id }) => openOwnItem(id),
  'book-group-editor': ({ id, book }) => bookGroupEditor(id, book),
  'choose-book-group': ({ id }) => chooseBookGroup(id),
  'delete-book-group': ({ id }) => confirm('删除这个分组？', '组内各本书仍可在书籍收藏中打开。', '删除分组', 'confirm-delete', `data-id="${id}" data-group="true"`),
  'book-editions': ({ id }) => editionEditor(id),
  'review-versions': ({ id }) => reviewVersions(id),
  'delete-reviewed-version': ({ id }) => {
    const item = ownItem(id);
    if (item) {
      const version = [item.fields.edition, item.fields.isbn].filter(Boolean).join(' · ');
      confirm('删除这个版本？', `「${escape(item.title)}」${version ? `（${escape(version)}）` : ''}的收藏、笔记和评分将被移除。`,
        '确认删除此版本', 'confirm-delete', `data-id="${id}"`);
    }
  },
  'split-book-editions': () => {
    const form = dialog.querySelector('form[data-form="book-editions"]');
    return saveBookEditions(form, [form.dataset.id], form.dataset.id);
  },
  'remove-catalog-ref': async ({ id, provider, ref }) => { await request(`/api/items/${id}/catalog-reference`, 'DELETE', { provider, id: ref }); await openOwnItem(id); toast('已移除资料库链接'); },
  'open-friend-item': ({ id }) => {
    const item = state.friend.items.find(item => item.id === id);
    modal(escape(item.title), readItem(item));
    dialog.classList.add('reading');
  },
  'toggle-citation': () => {
    const form = dialog.querySelector('form');
    captureWritingSelection(form);
    const picker = form.querySelector('#citation-picker');
    if (!picker.hidden) { closeCitationPicker(form); return; }
    const body = form.elements.body;
    form.citationRange = { value: body.value, start: body.selectionStart, end: body.selectionEnd };
    form.querySelector('#citation-label').value = '';
    form.querySelector('#citation-url').value = '';
    form.querySelector('#citation-filter').value = '';
    form.querySelector('#citation-error').hidden = true;
    renderCitationChoices(form);
    picker.hidden = false;
    picker.querySelector('#citation-filter').focus();
    form.querySelector('[data-action="toggle-citation"]').setAttribute('aria-expanded', 'true');
  },
  'insert-item-link': ({ id }) => {
    const item = ownItem(id);
    if (item) insertCitation(dialog.querySelector('form'), `/items/${item.id}`, citationTitle(item));
  },
  'insert-web-link': () => {
    const form = dialog.querySelector('form');
    const typed = form.querySelector('#citation-url').value.trim();
    const parsed = documentDestination(typed);
    if (!parsed) { insertCitation(form, typed, ''); return; }
    const address = new URL(parsed.url, location.origin);
    const internal = address.origin === location.origin && documentDestination(address.pathname)?.id;
    const work = ownItem(internal);
    const { value, start, end } = form.citationRange;
    const selected = value.slice(start, end).trim().slice(0, 180);
    insertCitation(form, internal ? address.pathname : parsed.url, work ? citationTitle(work) : selected || address.hostname);
  },
  'write-from-item': ({id}) => { const material = ownItem(id); if (material) return startManuscript('blank', material); },
  'toggle-writing-tools': () => {
    const form = dialog.querySelector(writingForm);
    setWritingToolsOpen(form, form.querySelector('#editor-options-body').hidden);
  },
  'writing-space': () => setWritingSpace(dialog.querySelector('form'), !dialog.classList.contains('writer')),
  'writing-focus': () => {
    const active = dialog.classList.toggle('writer-focus');
    const draftActions = dialog.querySelector('.draft-actions'); if (draftActions) draftActions.open=false;
    const button = dialog.querySelector('[data-action="writing-focus"]');
    button.textContent = active ? '退出专注' : '专注写作'; button.setAttribute('aria-pressed',String(active));
    const editor = dialog.querySelector('.live-source') || dialog.querySelector('[name="body"]:not([hidden])');
    editor?.focus({preventScroll:true});
  },
  'change-review-work': () => {
    const form = dialog.querySelector('form');
    form.dataset.reviewPicking = String(form.dataset.reviewPicking !== 'true');
    updateReviewControls(form);
    if (form.dataset.reviewPicking === 'true') form.querySelector('[data-review-search]').focus();
  },
  'writing-math': () => openWritingMath(dialog.querySelector('form')),
  'edit-writing-math': (range,element) => {
    const block=element?.closest('.live-block');
    openWritingMath(dialog.querySelector('form'),block?{...range,start:Number(block.dataset.start)+Number(range.mathStart),end:Number(block.dataset.start)+Number(range.mathEnd),element}:range);
  },
  'live-edit': ({ start,end },element,event) => {
    const form=dialog.querySelector('form'),source=form.elements.body.value.slice(Number(start),Number(end)),image=parseDocumentImage(source);
    const formulas=form.elements.bodyFormat.value===MARKDOWN?documentMathRanges(source):[];
    if(formulas.length===1&&!source.slice(0,formulas[0].start).trim()&&!source.slice(formulas[0].end).trim())return openWritingMath(form,{start:Number(start)+formulas[0].start,end:Number(start)+formulas[0].end,mathSource:formulas[0].source,mathDisplay:'block'});
    if (!image) {const position=event?livePointerPosition(form,element,event):Number(start);return activateLiveBlock(form,position??Number(start),false,position===null&&event?.detail?{x:event.clientX,y:event.clientY}:null);}
    openWritingImage(form); form.imageReplacement={start:Number(start),end:Number(end)}; form.writingImage=image.url;
    for (const key of ['caption','width','align','span']) form.querySelector('[data-writing-image-'+key+']').value=image[key];
    previewWritingImage(form);
  },
  'live-append': () => {
    const form=dialog.querySelector('form'), body=form.elements.body;
    if (body.value.length+2 > MAX_BODY_LENGTH) throw new Error('正文已接近字数上限');
    body.value+='\n\n'; form.liveBlock=null; updateBodyPreview(form);
    activateLiveBlock(form,body.value.length,true);
  },
  'format-body': ({ format }) => {
    const form = dialog.querySelector('form');
    captureWritingSelection(form);
    const body = form.elements.body;
    if(body.readOnly||form.dataset.writingView==='preview')return;
    const edit = writingEdit(body.value, body.selectionStart, body.selectionEnd, format);
    if(!edit)return;
    if (body.value.length - (edit.end - edit.start) + edit.text.length > MAX_BODY_LENGTH) throw new Error('正文已接近字数上限');
    body.setRangeText(edit.text, edit.start, edit.end, 'end');
    form.elements.bodyFormat.value = MARKDOWN;
    refreshWritingSelection(form,edit.caretStart,edit.caretEnd);
  },
  'outline-jump': ({ offset }) => {
    const form = dialog.querySelector('form');
    const body = form.elements.body;
    const position = Number(offset);
    updateOutlinePosition(form,position);
    if (form.dataset.writingView === 'live') { activateLiveBlock(form,position,true); return; }
    if (body.hidden) {
      const heading = form.querySelector(`[data-outline-offset="${position}"]`);
      heading?.scrollIntoView({block:'center'});
      return;
    }
    body.focus();
    body.setSelectionRange(position, position);
    body.scrollIntoView({block:'center'});
    scrollWritingCaret(body,position);
  },
  'outline-add': () => {
    const form=dialog.querySelector('form'), body=form.elements.body;
    const edit=writingInsertHeading(body.value,body.hidden ? body.value.length : body.selectionStart,form.querySelector('[data-outline-level]').value);
    if (body.value.length+edit.text.length > MAX_BODY_LENGTH) throw new Error('正文已接近字数上限');
    body.setRangeText(edit.text,edit.start,edit.end,'end');
    body.setSelectionRange(edit.caretStart,edit.caretEnd);
    form.elements.bodyFormat.value=MARKDOWN;
    if (body.hidden) form.dataset.writingView='edit';
    form.liveBlock=null;
    updateBodyPreview(form); body.focus(); body.scrollIntoView({block:'center'}); scrollWritingCaret(body,edit.caretStart);
  },
  'pick-document': () => {const input=dialog.querySelector('#document-file');input.accept=[...new Set([...input.accept.split(','),...documentCodecs().filter(c=>c.decode).map(c=>c.extension)])].join(',');input.click();},
  'cancel-document': () => closeDocument(dialog.querySelector('form')),
  'apply-document': async ({ mode }) => {
    const form = dialog.querySelector('form');
    const document = form.documentImport;
    if (!document?.result) return;
    if (document.result.appendOnly && mode !== 'append') return;
    const { body, bodyFormat, title } = form.elements;
    const original = body.value;
    if (mode === 'replace' && original.trim() && !window.confirm('用导入的文稿替换现有正文？')) return;
    const append = mode === 'append' && original.trim();
    let imported=append && document.result.format===MARKDOWN ? setDocumentColumns(document.result.body,1) : document.result.body;
    if(original.length+imported.length+(append?2:0)>MAX_BODY_LENGTH)throw new Error('合并后超过正文长度上限，可以先拆分文稿。');
    for(const image of document.result.images||[]){if(!image.url){const result=await request('/api/writing-images','POST',{image:image.image},document.controller.signal);image.url=result.url;}imported=imported.replaceAll(']('+image.token,']('+image.url);}
    if(form.documentImport!==document||!form.isConnected||!dialog.open)return;
    if(body.value!==original)throw new Error('正文已变化，请重新核对导入预览后再确认。');
    const next = append ? original + (original.endsWith('\n\n') ? '' : original.endsWith('\n') ? '\n' : '\n\n') + imported : imported;
    if (next.length > MAX_BODY_LENGTH) throw new Error('合并后超过正文长度上限，可以先拆分文稿。');
    body.setRangeText(next, 0, original.length, 'end');
    bodyFormat.value = append && bodyFormat.value === MARKDOWN ? MARKDOWN : document.result.format;
    if (!title.value.trim()) title.value = document.title;
    closeDocument(form);form.liveBlock=null;
    updateBodyPreview(form);
    if(!body.hidden)body.focus();
  },
  'delete-item': ({ id }) => confirm('删除这条收藏？', '相关分享将失效，这条文稿的历史版本也会删除。', '删除收藏', 'confirm-delete', `data-id="${id}"`),
  'confirm-delete': async ({ id, group }) => {
    await request(`/api/items/${id}`, 'DELETE');
    setItems(await request('/api/items'));
    dialog.close(); renderPage(); toast(group ? '已删除分组' : '已删除收藏');
  },
  'share-item': ({ id }) => shareModal(id),
  'search-add-media': ({ kind }) => searchAddMedia(kind),
  'unassigned-readings': showUnassignedReadings,
  'open-reading-writing': ({ id, book }) => openBookWriting(id, book),
  'new-reading-writing': ({ book }) => readingComposer(book),
  'new-reading-addendum': ({id,book})=>showAddendumForm(id,book),
  'refresh-addendum-anchor': async()=>{
    const form=dialog.querySelector('[data-form="reading-addendum"]');
    const [{item,readingContext},data]=await Promise.all([request('/api/items/'+form.dataset.id+'/read'),request('/api/reading-writings/'+form.dataset.id+'/addenda')]);
    if(!form.isConnected)return;
    dialog.querySelector('[data-original-reading]').innerHTML=readItem(readingDisplay(item,readingContext),false,'',readingContext);
    form.elements.anchorVersion.value=data.anchorVersion;form.writingDraft.schedule();toast('已显示最新原批注，请重读后再保存补记');
  },
  'writing-history': async()=>{
    const form=dialog.querySelector(writingForm);if(!form?.dataset.id||!hasCapability(registry,'writing-history'))return;
    const {mountWritingHistory}=await import('./writing-history.js');if(!form.isConnected)return;
    mountWritingHistory(form,{request,notify:toast,onLoad:version=>{form.elements.title.value=version.title;form.elements.body.value=version.body;form.elements.bodyFormat.value=version.bodyFormat;form.liveBlock=null;updateBodyPreview(form);resizeWritingTitle(form);}});form.openWritingHistory();
  },
  'edit-reading-writing': async ({ id, book }) => {
    const { item, readingContext } = await request(`/api/items/${id}/read`);
    readingComposer(book, item, undefined, readingContext);
  },
  'cancel-reading-writing': ({ id, book }) => {
    if (canCloseComposer(dialog.querySelector(writingForm))) return openBookWriting(id, book);
  },
  'assign-reading-writing': ({ id, book }) => assignBookWriting(id, book),
  'delete-reading-writing': ({ id, book }) => confirm('删除这条阅读记录？', '本条记录、其历史版本和后来补记将一并删除；书籍及其他阅读记录保留。',
    '删除记录', 'confirm-reading-delete', `data-id="${id}" data-book="${book}"`),
  'confirm-reading-delete': async ({ id, book }) => {
    await request(`/api/items/${id}`, 'DELETE');
    setItems(await request('/api/items'));
    renderPage();
    if (book) await openOwnItem(book);
    else await showUnassignedReadings();
    toast('已删除记录');
  },
  'import-items': ({ kind, provider }) => importModal(kind, provider),
  'import-back': ({ mode, status, addFiles }) => {
    const { kind, provider, doubanDraft, lookup } = dialog.querySelector('form').importBatch;
    importModal(kind, provider, { ...doubanDraft, mode: mode || doubanDraft?.mode, status: status || doubanDraft?.status, lookup });
    if (addFiles) dialog.querySelector('[name="importFiles"]')?.focus();
  },
  'remove-import-file': ({ index }) => {
    const form = dialog.querySelector('form[data-form="import-preview"]');
    form.doubanDraft.files.splice(Number(index), 1);
    renderImportFiles(form);
    form.elements.importFiles.focus();
  },
  'repair-imports': () => repairImports(kindForType(state.scope.slice(5))),
  'repair-item': ({ id }) => repairImports('book', id),
  'select-book-source': ({ id }) => selectBookSource(id),
  'add-book-source': ({ id }) => addBookSource(id),
  'revoke-share': async ({ id, item }) => { await request(`/api/shares/${id}`, 'DELETE'); await shareModal(item); toast('已撤销分享'); },
  account: accountModal,
  register: () => modal('创建账户', authForm('register', Boolean(state.user))),
  guest: async () => { await enter((await request('/api/session', 'POST', { action: 'guest' })).user); },
  logout: () => state.interview ? confirm('退出体验空间？', '本次添加的收藏、文稿和设置会清空。', '退出并清空', 'confirm-logout') : state.user.handle ? actions['confirm-logout']() : confirm('退出体验空间？', '体验空间只能在当前会话访问。创建账户可以保留这里的收藏。', '退出体验', 'confirm-logout'),
  'confirm-logout': async () => { if(workspaceHasChanges(true)&&!window.confirm('当前页面有尚未保存的内容，仍然退出账户？'))return;await request('/api/session', 'DELETE'); dialog.close(); Object.assign(state, { page: currentRoute() || 'home', query: '', scope: ALL_SHELF, friend: null }); await enter(null); },
  invite: () => state.user.handle ? modal('添加好友', `<form data-form="invite"><label>好友用户名<input autofocus required maxlength="24" name="handle" placeholder="输入对方的用户名"></label>${errorMessage}${footer('发送请求')}</form>`) : modal('创建账户后添加好友', authForm('register', true)),
  accept: async ({ id }) => { await request(`/api/people/${id}`, 'PATCH'); Object.assign(state, await request('/api/people')); renderPage(); toast('已添加好友'); },
  'remove-person': ({ id }) => confirm('确认此操作？', '好友关系或请求将被移除。', '确认', 'confirm-person', `data-id="${id}"`),
  'confirm-person': async ({ id }) => { await request(`/api/people/${id}`, 'DELETE'); Object.assign(state, await request('/api/people')); dialog.close(); renderPage(); },
  'friend-items': async ({ id }) => { state.friend = await request(`/api/people/${id}/items`); renderPage(); },
  install: () => pluginEditor(),
  'inspect-plugins': async () => {
    const report=await request('/api/plugins/runtime');
    modal('插件组合诊断',`<p>已安装 ${report.plugins.length} 个 · 可用 ${report.plugins.filter(p=>p.status==='ready').length} 个 · 等待 ${report.plugins.filter(p=>p.status==='waiting').length} 个</p><div class="panel">${report.plugins.map(p=>row('puzzle',escape(state.plugins.find(x=>x.id===p.plugin)?.name||p.plugin),p.status==='ready'?'可用':p.status==='disabled'?'已停用':'等待必需依赖',action('依赖与识别','','inspect-plugin','quiet',`data-id="${escape(p.plugin)}"`))).join('')}</div><p class="muted">状态按当前账户即时计算，不修改清单与收藏。诊断文件不包含收藏正文、密钥或脚本代码。</p>${action('下载组合诊断','','download-plugin-runtime','secondary')}`,true);
  },
  'download-plugin-runtime': async () => downloadJson(await request('/api/plugins/runtime'),'liucang-plugin-runtime.json'),
  'inspect-plugin': async ({id}) => {
    const plan=await request(`/api/plugins/${id}/companions`),plugin=state.plugins.find(p=>p.id===id);
    modal('依赖与识别',pluginDiagnostics(registry,plugin,plan)+(plan.install.length?action('安装建议工具','plus','install-companions','secondary',`data-id="${escape(id)}" data-revision="${escape(plan.revision)}"`):''),true);
  },
  'preview-plugin-version': async ({id, source}) => {
    const report = await request(`/api/plugins/${id}/versions/${source}`);
    modal(source === 'previous' ? '恢复上一次清单' : '核对随应用版本', versionDetails(report) +
      (report.compatible ? `<form data-form="apply-plugin-version" data-id="${escape(id)}" data-source="${escape(source)}" data-token="${escape(report.token)}">${errorMessage}${footer('确认切换清单')}</form>` : ''), true);
  },
  'install-companions': async ({id,revision}) => {
    await request(`/api/plugins/${id}/companions`,'POST',{revision});setPlugins(await request('/api/plugins'));renderPage();await actions['inspect-plugin']({id});toast('已安装确定的配套工具；原有停用状态保留');
  },
  'install-official': async ({ id }) => {
    const offer = state.catalog.find(entry => entry.id === id);
    const plan = await request('/api/plugins/' + id + '/companions');
    if (plan.install.length || plan.existing.length || plan.unresolved.length) {
      const stopped = plan.existing.filter(p => !p.enabled).map(p => escape(p.name));
      const source = offer?.name || id;
      return modal('安装' + escape(source), `<form data-form="install-package" data-id="${escape(id)}" data-revision="${escape(plan.revision)}">
        <p>${escape(offer?.description || '')}</p>
        ${plan.install.length ? `<label class="checkbox"><input type="checkbox" name="companions">同时安装配套可选工具</label><p>${plan.install.map(p => escape(p.name)).join('、')}</p>` : ''}
        ${stopped.length ? `<p>已停用，将保留当前选择：${stopped.join('、')}</p>` : ''}
        ${plan.existing.some(p => p.enabled) ? `<p>已安装：${plan.existing.filter(p=>p.enabled).map(p=>escape(p.name)).join('、')}</p>` : ''}
        ${plan.unresolved.length ? '<p>部分配套能力需要安装后手动选择提供者。</p>' : ''}
        ${errorMessage}${footer('安装')}</form>`);
    }
    await request(`/api/plugins/catalog/${id}`, 'POST', { withCompanions: false });
    setPlugins(await request('/api/plugins'));
    showInstalledPlugin(id); toast('已安装插件');
  },
  'enable-room': async () => { if(state.plugins.some(p=>p.id===ROOM_PLUGIN)) await request(`/api/plugins/${ROOM_PLUGIN}`,'PATCH',{enabled:true}); else await request(`/api/plugins/catalog/${ROOM_PLUGIN}`,'POST');setPlugins(await request('/api/plugins'));await navigate('room'); },
  'tool-example': async () => pluginEditor(null, await request('/examples/text-cleanup.json')),
  'cloud-sync': async () => {
    modal('网盘同步', '<div id="cloud-sync-workspace"></div>', true);
    const { mountCloudSync } = await import('./cloud-sync.js');
    const workspace = dialog.querySelector('#cloud-sync-workspace');
    if (workspace) await mountCloudSync(workspace, { request, refresh, notify: toast, previewConnections: state.interview });
  },
  'lan-sync': () => {
    modal('局域网同步 · 预览版', `<p>两台设备分别运行回写实例，连接同一 Wi-Fi，或让电脑连接手机热点。先在发送端生成临时配对码，再在接收端填写。</p><p class="muted">此版接收新增收藏、封面、阅读记录、票根和关联。已有内容不同会列出冲突并保留本机版本，修改与删除暂不传播。自定义插件需在接收端另行安装。手机独立保存与同步仍需 Android 客户端，浏览器访问电脑不构成独立副本。</p><details class="surface-section"><summary>从这台设备发送</summary>${action('在此设备生成配对码', 'link', 'lan-offer', 'secondary')}<div data-lan-offer></div></details><details class="surface-section" open><summary>接收到这台设备</summary><form data-form="lan-preview"><label>发送设备 IPv4 地址<input name="address" required placeholder="192.168.1.100" autocomplete="off"></label><label>端口<input name="port" type="number" min="1024" max="65535" required></label><label>临时配对码<input name="code" required autocomplete="off" spellcheck="false"></label>${errorMessage}${footer('连接并预览')}</form></details>`, true);
    if (state.interview) {
      const form=dialog.querySelector('[data-form=lan-preview]');
      form.insertAdjacentHTML('beforebegin','<p role="note">面试空间可查看配对流程。传输数据需要在两台自己的设备上运行回写。</p>');
      for(const control of dialog.querySelectorAll('[data-action=lan-offer],[data-form=lan-preview] input,[data-form=lan-preview] button')) control.disabled=true;
    }
  },
  'lan-offer': async () => {
    const form = dialog.querySelector('[data-lan-offer]');
    const result = await request('/api/lan-sync/offer', 'POST');
    if (!form?.isConnected) return;
    form.innerHTML = `<section class="panel"><p>地址 <strong>${result.addresses.map(escape).join(' / ') || '未发现局域网地址，请先连接 Wi-Fi 或热点'}</strong></p><p>端口 ${result.port}</p><label>配对码<input readonly value="${escape(result.code)}"></label><p class="muted">有效期 10 分钟。${escape(result.hint)}关闭窗口后继续有效，可点停止立即撤销。此端口只提供加密同步，不开放应用管理页面。</p>${action('停止接收连接', '', 'lan-stop', 'secondary')}</section>`;
  },
  'lan-stop': async () => { await request('/api/lan-sync/offer', 'DELETE'); const output=dialog.querySelector('[data-lan-offer]'); if(output)output.textContent='配对已撤销'; },
  'run-tool': ({ key }) => {
    const tool = registry.get(SCRIPT_TOOL, key);
    if (!tool) throw new Error('工具暂不可用，请检查依赖');
    modal(escape(tool.name), `<form data-form="script-tool" data-key="${escape(key)}"><p class="muted">隔离运行 · 最多 5 秒 · 输入和输出各最多 20 万字符。仅处理你提供的内容，不联网、不读取其他收藏，不自动写回。</p><label>交给工具的内容<textarea name="input" rows="9" maxlength="200000" placeholder="${escape(tool.inputHint || '粘贴文本或 JSON')}" autofocus></textarea></label><details><summary>查看将运行的脚本</summary><pre>${escape(tool.code)}</pre></details>${errorMessage}${footer('运行并预览', action('停止', '', 'stop-tool', 'quiet', 'type="button"'))}<section data-tool-result hidden><label>结果预览<textarea name="output" rows="10" readonly></textarea></label>${action('复制结果', '', 'copy-tool-result', 'secondary', 'type="button"')}<p class="muted">结果尚未保存到收藏。请先检查，再复制到需要的位置。</p></section></form>`, true);
    const form = dialog.querySelector('form[data-form="script-tool"]');
    form.scriptToolSnapshot = JSON.stringify(tool);
    form.querySelector('[data-action="stop-tool"]').disabled = true;
  },
  'stop-tool': () => toolJob?.abort(),
  'copy-tool-result': async () => { await navigator.clipboard.writeText(dialog.querySelector('[name="output"]').value); toast('已复制结果'); },
  'fork-plugin': async ({ id, local }) => {
    const official = state.catalog.find(entry => entry.id === id);
    const installed = local === 'true' && state.plugins.find(entry => entry.id === id);
    const base = installed ? pluginManifest(installed) : await request(official.manifestUrl);
    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, '0')).join('');
    const key = `${base.id.slice(0, 19)}-custom-${suffix}`;
    const draft = createPluginVariant(base,{id:key});
    pluginEditor(null, draft);
  },
  'edit-plugin': ({ id }) => pluginEditor(state.plugins.find(plugin => plugin.id === id)),
  'add-plugin-field': () => addPluginField(dialog.querySelector('form[data-form="plugin"]')),
  'check-plugin': async () => {
    const form = dialog.querySelector('form');
    clearPluginReview(form);
    try {
      const reviewed = await checkDraft(form);
      if (reviewed) showPluginReview(form, reviewed.result, reviewed.sources);
    } catch (error) {
      const output = form.querySelector('.form-error');
      output.textContent = error.message;
      output.hidden = false;
    }
  },
  'download-plugin': () => {
    const form = dialog.querySelector('form');
    try {
      const draft = readManifest(form.elements.manifest.value);
      downloadJson(draft, `${/^[a-z][a-z0-9-]{0,39}$/.test(draft?.id) ? draft.id : 'plugin-draft'}.json`);
    } catch (error) {
      const output = form.querySelector('.form-error');
      output.textContent = error.message;
      output.hidden = false;
    }
  },
  'toggle-plugin': async ({ id }) => {
    const plugin = state.plugins.find(plugin => plugin.id === id);
    const plan=await request('/api/plugins/plan','POST',{pluginId:id,enabled:!plugin.enabled});
    if (plugin.enabled) {
      const count = state.items.filter(item => item.type.startsWith(`${id}/`)).length;
      const impact = (plan.blocked.length ? ` 同时将暂停 ${plan.blocked.map(id => escape(state.plugins.find(plugin => plugin.id === id)?.name || id)).join('、')}，恢复依赖后自动可用。` : '') +
        (plan.lostBindings.length?` ${plan.lostBindings.length} 项分组视图绑定将暂时不可用。`:'') + (plan.fallbackLayouts.length?` ${plan.fallbackLayouts.length} 项页面布局将回退到备用布局。`:'');
      return confirm(`停用「${escape(plugin.name)}」？`, (count
        ? `此插件下有 ${count} 条收藏。停用后仍可查看、引用和导出，重新启用后可继续使用插件功能。`
        : '已有内容保留。之后可从插件中心重新启用。') + impact,
      '确认停用', 'confirm-disable-plugin', `data-id="${escape(id)}" data-revision="${escape(plan.revision)}"`);
    }
    await request(`/api/plugins/${id}`, 'PATCH', { enabled: true,revision:plan.revision });
    setPlugins(await request('/api/plugins')); theme(); renderPage(); toast(registry.explain(id).status==='ready'?'已启用插件':'已启用，等待必需依赖；可查看「依赖与识别」');
  },
  'confirm-disable-plugin': async ({ id,revision }) => {
    await request(`/api/plugins/${id}`, 'PATCH', { enabled: false,revision });
    setPlugins(await request('/api/plugins')); dialog.close(); theme(); renderPage(); toast('已停用插件');
  },
  token: () => modal('新建访问密钥', `<form data-form="token"><label>密钥名称<input autofocus required name="name" maxlength="48" placeholder="例如年度书影报告"></label><label>有效期<select name="days"><option value="1">1 天</option><option value="7" selected>7 天</option><option value="30">30 天</option></select></label><label class="checkbox"><input type="checkbox" name="private">允许读取仅自己和好友可见的收藏</label><label class="checkbox"><input type="checkbox" name="notes">允许读取正文和插件字段</label>${errorMessage}${footer('生成只读密钥')}</form>`),
  'revoke-token': ({ id }) => confirm('撤销访问密钥？', '使用这个密钥的请求将无法继续读取收藏。', '撤销密钥', 'confirm-token', `data-id="${id}"`),
  'confirm-token': async ({ id }) => { await request(`/api/tokens/${id}`, 'DELETE'); Object.assign(state, await request('/api/tokens')); dialog.close(); renderPage(); toast('已撤销密钥'); },
  'api-help': () => modal('读取收藏数据', `<p>创建一个只读密钥，再用以下方式请求收藏。日期按记录日期过滤。</p><pre>${escape(`GET ${location.origin}/api/v1/items?from=${new Date().getFullYear()}-01-01&to=${new Date().getFullYear()}-12-31&limit=100\nAuthorization: Bearer <你的密钥>`)}</pre><p class="muted">可追加 category=书籍。响应中的 nextOffset 有值时，作为下一页的 offset 参数。模型需要能访问同一实例。</p>`),
  export: async () => {
    const items = state.items.filter(item => !item.demo).map(({ demo, cover, ...item }) => item);
    const { links, origins, catalogRefs, readingWritings, readingLinks, filmViewings,writingHistory,readingAddenda,questionMaterials,writingDiscussions } = await request('/api/library/relations?reading=1');
    const exported = new Set([...items, ...readingWritings].map(item => item.id));
    downloadJson({ version: 1, items, links: links.filter(link => exported.has(link.source) && exported.has(link.target)),
      origins: origins.filter(origin => exported.has(origin.item)), catalogRefs: catalogRefs.filter(ref => exported.has(ref.item)),
      writingHistory,readingAddenda,questionMaterials,writingDiscussions,
      readingWritings: readingWritings.map(({ demo, cover, ...item }) => item),
      readingLinks: readingLinks.filter(link => exported.has(link.book) && exported.has(link.writing)),
      filmViewings: filmViewings.filter(viewing => exported.has(viewing.item)),
      editionGroups: state.editionGroups.filter(group => group.members.every(id => exported.has(id))),
      bookGroups: state.bookGroups.filter(group => exported.has(group.id)).map(group => ({ id: group.id, members: group.members.filter(id => exported.has(id)) })) }, `回写-${localToday()}.json`);
    toast(`已导出 ${items.length} 条收藏`);
  },
  copy: ({ value }) => copy(value),
  close: () => {
    if (dialog.classList.contains('writer')) return setWritingSpace(dialog.querySelector('form'), false);
    if (canCloseComposer(dialog.querySelector(writingForm))) dialog.close();
  },
};

function toDataUrl(file, limit = 2_000_000, limitMessage = '封面需小于 2 MB') {
  if (file.size > limit) throw new Error(limitMessage);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result));
    reader.addEventListener('error', () => reject(new Error('无法读取图片')));
    reader.readAsDataURL(file);
  });
}

function readManifest(text) {
  try { return JSON.parse(text); } catch { throw new Error('请检查 JSON 清单格式'); }
}

function downloadJson(value, filename) {
  downloadFile(JSON.stringify(value, null, 2), filename, 'application/json');
}

function downloadFile(value, filename, type) {
  const href = URL.createObjectURL(new Blob([value], { type }));
  Object.assign(document.createElement('a'), { href, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const forms = {
  'category-picks': async form => {
    const account = state.user.id;
    const result = await request('/api/category-picks','PUT',{scope:form.dataset.scope,items:form.pickIds});
    if (state.user?.id !== account) return;
    state.categoryPicks ??= {}; state.categoryPicks[result.scope] = result.items; state.openCategoryPick = result.scope;
    if (form.isConnected) { dialog.close(); renderPage(); }
    toast('已保存首页精选');
  },
  'category-cover': async form => {
    if (form.categoryImage === undefined) throw new Error('请先选择图片或恢复默认封面');
    const account = state.user.id;
    const result = await request('/api/category-cover', 'PUT', {scope:form.dataset.scope, image:form.categoryImage});
    if (state.user?.id !== account) return;
    state.categoryCovers ??= {};
    if (result.cover) state.categoryCovers[result.scope] = result.cover;
    else delete state.categoryCovers[result.scope];
    if (form.isConnected) { dialog.close(); renderPage(); }
    toast(result.cover ? '已保存分类封面' : '已恢复默认封面');
  },
  'home-inscription': async (form, data) => {
    const account = state.user.id;
    const result = await request('/api/home-inscription', 'PUT', Object.fromEntries(data));
    if (state.user?.id !== account) return;
    state.homeQuote = result.homeQuote;
    if (form.isConnected) { dialog.close(); renderPage(); }
    toast(result.homeQuote ? '已保存首页题句' : '已恢复默认题句');
  },
  'lan-preview': async (form, data) => {
    const result = await request('/api/lan-sync/preview', 'POST', {address:data.get('address').trim(),port:Number(data.get('port')),code:data.get('code').trim()});
    modal('确认接收新内容', `<p>发送端共 ${result.items} 条收藏与阅读记录。本次可新增 ${result.added} 条数据记录（含附件与关联）。</p><p>${result.conflicts.length} 处已有内容不同，将保留本机版本。两端独立添加的同一作品可能拥有不同标识，接收后仍需核对版本与去重。</p><ul>${result.conflicts.slice(0,100).map(entry=>`<li>${escape(entry.title)} · ${escape(entry.table)}</li>`).join('')}</ul><form data-form="lan-commit" data-id="${escape(result.id)}">${errorMessage}${footer('接收新增内容')}</form>`,true);
  },
  'lan-commit': async form => {
    const result = await request('/api/lan-sync/commit','POST',{id:form.dataset.id});
    await refresh();dialog.close();renderPage();toast(`已接收 ${result.added} 条数据记录，保留 ${result.conflicts} 处本机内容`);
  },
  'apply-plugin-version': async form => {
    const { id, source, token } = form.dataset;
    await request(`/api/plugins/${id}/versions/${source}`, 'POST', { token });
    setPlugins(await request('/api/plugins')); dialog.close(); theme(); showInstalledPlugin(id); toast('已切换插件清单');
  },
  'install-package': async form => {
    await request(`/api/plugins/catalog/${form.dataset.id}`, 'POST', { withCompanions: Boolean(form.elements.companions?.checked), revision: form.dataset.revision });
    setPlugins(await request('/api/plugins')); dialog.close(); showInstalledPlugin(form.dataset.id); toast('已安装插件');
  },
  'script-tool': async form => {
    toolJob?.abort();
    const controller = new AbortController();
    toolJob = controller;
    const stop = form.querySelector('[data-action="stop-tool"]');
    stop.disabled = false;
    form.querySelector('[data-tool-result]').hidden = true;
    try {
      const { tool } = await request('/api/tools/prepare', 'POST', { key: form.dataset.key }, controller.signal);
      if (JSON.stringify(tool) !== form.scriptToolSnapshot) throw new Error('工具已更新，请关闭窗口并刷新插件中心后重新查看脚本');
      const { runIsolatedTool } = await import('./tool-runtime.js');
      const output = await runIsolatedTool(tool, form.elements.input.value, controller.signal);
      const current = await request('/api/tools/prepare', 'POST', { key: tool.key }, controller.signal);
      if (JSON.stringify(current.tool) !== JSON.stringify(tool)) throw new Error('工具已修改，请重新运行');
      if (!form.isConnected || !dialog.open || controller.signal.aborted) return;
      form.elements.output.value = output;
      form.querySelector('[data-tool-result]').hidden = false;
    } catch (error) {
      if (!controller.signal.aborted) throw error;
      if (form.isConnected && dialog.open) toast('工具已停止');
    } finally { stop.disabled = true; if (toolJob === controller) toolJob = undefined; }
  },
  'film-poster': async form => {
    const { id } = form.dataset;
    const image = form.elements.removeImage?.checked ? null : form.posterImage;
    if (image === undefined) throw new Error('请先选择一张海报图片');
    await request(`/api/items/${id}`, 'PATCH', { image });
    setItems(await request('/api/items'));
    renderPage();
    await openOwnItem(id);
    toast(image ? '已更新电影海报' : '已移除电影海报');
  },
  'add-book-source': async (form, data) => {
    const id = form.dataset.id;
    await request(`/api/items/${id}/catalog-reference`, 'POST', { url: data.get('url'), title: data.get('title') });
    if (form.isConnected && dialog.open) await openOwnItem(id);
    toast('已保存来源链接');
  },
  'book-editions': (form, data) => saveBookEditions(form, [form.dataset.id, ...data.getAll('members')], data.get('primary')),
  'review-versions': (form, data) => saveBookEditions(form, [form.dataset.id, ...data.getAll('members')], data.get('primary')),
  'book-group': async (form, data) => {
    const id = form.dataset.id;
    const owner = state.user.id;
    const saved = await request(id ? `/api/book-groups/${id}` : '/api/book-groups', id ? 'PUT' : 'POST', {
      title: data.get('title'), description: data.get('description'), members: data.getAll('members'), revision: form.bookGroupRevision,
    });
    if (state.user?.id !== owner) return;
    setItems(await request('/api/items'));
    renderPage();
    if (form.isConnected && dialog.open) await openOwnItem(saved.id);
    toast(id ? '已更新分组' : '已创建分组');
  },
  'select-book-source': async (form, data) => {
    const id = form.dataset.id;
    const account = state.user.id;
    if (form.catalogRefs.length !== 1) return;
    const fieldChanges = Object.fromEntries(form.catalogFields.map(field => [field, data.get(`ext-${field}`)]).filter(([, value]) => value));
    const { item } = await request(`/api/items/${id}`, 'PATCH', { fieldChanges, catalogRefs: form.catalogRefs, catalogCover: form.catalogCover, catalogBlankOnly: true });
    if (state.user?.id !== account) return;
    setItems(await request('/api/items'));
    renderPage();
    if (form.isConnected && dialog.open) await openOwnItem(id);
    toast(form.catalogCover && !item.cover ? '已保存版本，暂未取得封面' : '已保存所选版本');
  },
  'page-layout': async (form, data) => {
    const account = state.user.id;
    const requested = data.get('layout');
    if (requested === null) return;
    const { scope, layout } = await request('/api/layout-preferences', 'PATCH', { scope: data.get('scope'), layout: requested === '@inherit' ? null : requested });
    if (state.user?.id !== account) return;
    if (layout === null) delete state.layoutPreferences[scope];
    else state.layoutPreferences[scope] = layout;
    if (form.isConnected) renderLayoutChoices(form);
    toast('已保存页面布局');
  },
  appearance: async (form, data) => {
    const account = state.user.id;
    const reading = Object.fromEntries(Object.keys(READING_OPTIONS).map(key => [key, data.get(key)]));
    const saved = await request('/api/appearance', 'PATCH', { theme: data.get('theme'), reading });
    if (state.user?.id !== account) return;
    state.user.theme = saved.theme;
    state.reading = saved.reading;
    theme();
    if (form.isConnected) renderPage();
    toast('已保存外观与阅读设置');
  },
  shelf: async (form, data) => {
    const scope = form.dataset.scope;
    const current = form.shelfReset ? form.shelfDefaults : shelfSettings(state.shelfPreferences, scope);
    const chosen = { ...readShelfDesign(form), sort: data.get('sort'), group: data.get('group'),
      fields: [...data.getAll('field'), ...form.unavailableFields] };
    const changes = Object.fromEntries(Object.entries(chosen).filter(([key, value]) =>
      Array.isArray(value) ? value.length !== current.fields.length || value.some(field => !current.fields.includes(field)) : value !== current[key]));
    if (Object.keys(changes).length) await saveShelf(scope, changes, Boolean(form.shelfReset));
    else if (form.shelfReset) await saveShelf(scope, null);
    dialog.close(); renderPage(); toast('已保存视图');
  },
  'add-catalog-item': async (form, data) => {
    if (!form.catalogChoice) return;
    const kind = form.dataset.kind;
    const shelf = kind === 'book' ? '书架' : '片单';
    const { id, existing } = await request(`/api/${kind}s/from-catalog`, 'POST',
      { ...form.catalogChoice, status: data.get('status'), tags: parseTags(data.get('tags')) });
    setItems(await request('/api/items'));
    dialog.close();
    state.scope = `type:${IMPORT_TARGETS[kind].type}`;
    state.query = '';
    shell();
    if (existing) await openOwnItem(id);
    else if (kind === 'book') promptForVersions([id]);
    toast(existing ? `已打开${shelf}里的同一条目` : `已加入${shelf}`);
  },
  'reading-writing': async (form, data) => {
    const { id, book } = form.dataset;
    const { id: saved } = await request(id ? `/api/reading-writings/${id}` : `/api/books/${book}/reading-writings`, id ? 'PATCH' : 'POST',
      { title: data.get('title'), body: data.get('body'), bodyFormat: data.get('bodyFormat'), kind: data.get('writingKind'),
        chapter:data.get('chapter'),page:data.get('page'),quote:data.get('quote'),...(data.get('contentBase')?{expectedContentVersion:data.get('contentBase')}:{}) });
    await finishWritingDraft(form);
    await openBookWriting(saved, book);
    toast('已保存阅读记录');
  },
  'reading-addendum': async(form,data)=>{
    await request('/api/reading-writings/'+form.dataset.id+'/addenda','POST',{id:data.get('addendumKey'),body:data.get('body'),anchorVersion:data.get('anchorVersion')});
    await finishWritingDraft(form);await openBookWriting(form.dataset.id,form.dataset.book);toast('已追加后来补记，原批注保留');
  },
  'film-viewing': async (form, data) => {
    const { id, entry } = form.dataset;
    const body = Object.fromEntries(['date', 'venue', 'edition', 'note'].map(field => [field, data.get(field)]));
    const ticket = await filmTicketEditor.filmTicketPayload(form, toDataUrl);
    if (ticket !== undefined) body.ticket = ticket;
    await request(`/api/films/${id}/viewings${entry ? `/${entry}` : ''}`, entry ? 'PATCH' : 'POST', body);
    setItems(await request('/api/items'));
    renderPage();
    await openOwnItem(id,'viewings');
    toast('已保存观影记录');
  },
  'assign-reading-writing': async (form, data) => {
    const book = data.get('book');
    await request(`/api/reading-writings/${form.dataset.id}`, 'PUT', { book });
    setItems(await request('/api/items'));
    renderPage();
    await openBookWriting(form.dataset.id, book);
    toast('已关联到所选版本');
  },
  item: async (form, data) => {
    const id = form.dataset.id;
    const old = ownItem(id);
    const type = data.get('type') || '';
    const definition = registry.get(COLLECTION_TYPE, type);
    const fields = Object.fromEntries((definition?.fields || []).map(field => {
      const value = data.get(`ext-${field.id}`);
      return [field.id, field.kind === 'number' && value !== '' ? Number(value) : value];
    }));
    if (!id && kindForType(type) === 'book') {
      const code = isbn13(normalizeIsbn(fields.isbn || '') || '');
      const existing = code && state.items.find(item => item.type === type && isbn13(normalizeIsbn(item.fields.isbn || '') || '') === code);
      if (existing && !window.confirm(`「${existing.title}」的 ISBN 相同。仍要单独添加这条书籍吗？`)) return;
    }
    const body = { title: data.get('title'), category: data.get('category'), type, fields, source: data.get('source'),
      tags: parseTags(data.get('tags')), status: data.get('status'), visibility: data.get('visibility'), recorded: data.get('recorded') };
    if(id&&data.get('contentBase'))body.expectedContentVersion=data.get('contentBase');
    if(old&&[LONGFORM_PROJECT,LONGFORM_CHAPTER].includes(type))body.expectedUpdated=form.elements.longformBase?.value||form.dataset.longformUpdated||old.updated;
    if (type === ESSAY) body.reviewTarget = data.get('reviewTarget') || '';
    if(type===ESSAY&&hasCapability(registry,'comparative-writing')&&data.has('discussionTargets'))body.discussionTargets=JSON.parse(data.get('discussionTargets'));
    if(type==='liucang-questions/question')body.visibility='private';
    if (old?.type === type && definition) {
      delete body.fields;
      const changes = Object.entries(fields).filter(([key, value]) => (old.fields[key] ?? '') !== value);
      if (changes.length) body.fieldChanges = Object.fromEntries(changes);
    }
    if (form.catalogRefs?.length) body.catalogRefs = form.catalogRefs;
    if (form.catalogCover) body.catalogCover = form.catalogCover;
    if (!form.elements.body.readOnly) {
      const source = data.get('body');
      if (!old || source !== old.body.replace(/\r\n?/g, '\n')) body.body = source;
      if (!old || old.bodyFormat !== data.get('bodyFormat')) body.bodyFormat = data.get('bodyFormat');
    }
    const photo = data.get('image');
    if (photo?.size) body.image = await toDataUrl(photo);
    else if (data.has('removeImage')) body.image = null;
    const { item } = await request(id ? `/api/items/${id}` : '/api/items', id ? 'PATCH' : 'POST', body);
    const saved = displayItemCategory(item);
    // Once created, retries must update this item rather than create a duplicate.
    form.dataset.id = saved.id;
    if(!form.elements.contentBase){const base=document.createElement('input');base.type='hidden';base.name='contentBase';form.append(base);}form.elements.contentBase.value=saved.contentVersion||'';
    if([LONGFORM_PROJECT,LONGFORM_CHAPTER].includes(type)){form.dataset.longformUpdated=saved.updated;if(form.elements.longformBase)form.elements.longformBase.value=saved.updated;}
    const cached = state.items.findIndex(item => item.id === saved.id);
    if (cached < 0) state.items.push(saved); else state.items[cached] = saved;
    await finishWritingDraft(form);
    if (form.dataset.saveMode === 'continue') {
      form.catalogCover = null; form.catalogRefs = null;
      if (form.elements.image) form.elements.image.value = '';
      if (form.elements.removeImage) form.elements.removeImage.checked = false;
      form.initialWriting = { title: form.elements.title.value, body: form.elements.body.value };
      form.writingDraft?.resume();
      updateBodyPreview(form);
      renderPage();
      toast('文稿已保存，可以继续写作');
      return;
    }
    setItems(await request('/api/items'));
    dialog.close();
    state.query = '';
    if (itemShelf(saved) !== state.scope) state.scope = ALL_SHELF;
    shell();
    toast(id ? '已更新收藏' : '已添加到收藏册');
    if (saved.type === IMPORT_TARGETS.book.type) promptForVersions([saved.id]);
  },
  invite: async (form, data) => {
    await request('/api/people', 'POST', { handle: data.get('handle') });
    Object.assign(state, await request('/api/people'));
    dialog.close(); renderPage(); toast('已发送好友请求');
  },
  auth: async (form, data) => {
    const { user } = await request('/api/session', 'POST', { action: form.dataset.auth, ...Object.fromEntries(data) });
    dialog.close(); await enter(user);
  },
  plugin: async form => {
    if (form.elements.templateName.value.trim()) throw new Error('请先添加正在填写的字段，或清空字段名称');
    const reviewed = await checkDraft(form);
    if (!reviewed) return;
    const { draft, result, sources } = reviewed;
    const changes = result.diagnostics.filter(entry => ['binding-removed', 'binding-changed'].includes(entry.code));
    const impact = JSON.stringify(changes);
    if (!result.compatible || (changes.length && form.dataset.confirmBindings !== impact)) {
      showPluginReview(form, result, sources, changes.length && result.compatible ? '请查看受影响的视图。确认后可再次点击保存修改。' : '可在上方修改清单，再重新检查。');
      if (result.compatible) form.dataset.confirmBindings = impact;
      form.querySelector('#plugin-check').scrollIntoView({ block: 'nearest' });
      return;
    }
    const { id, revision } = form.dataset;
    if (id) await request(`/api/plugins/${id}`, 'PUT', { draft, revision, confirmedImpact: form.dataset.confirmBindings });
    else await request('/api/plugins', 'POST', draft);
    setPlugins(await request('/api/plugins'));
    dialog.close(); theme(); showInstalledPlugin(id || draft.id); toast(id ? '已保存插件清单' : '已安装插件');
  },
  share: async (form, data) => {
    const recipient = data.get('recipient') || null;
    const card = data.get('shareMode') === 'card' ? { parts: data.getAll('parts'), message: data.get('message') } : undefined;
    const { path } = await request(`/api/items/${form.dataset.id}/shares`, 'POST', { recipient, card });
    if (recipient) { await shareModal(form.dataset.id); toast('已发送给好友'); return; }
    const link = `${location.origin}${path}`;
    modal('分享链接已创建', `<label>分享链接<input readonly autofocus value="${escape(link)}"></label><div class="dialog-footer"><a class="button secondary" target="_blank" rel="noopener" href="${escape(path)}">打开分享</a>${action('复制链接', 'link', 'copy', 'primary', `data-value="${escape(link)}"`)}</div>`);
  },
  'import-preview': async (form, data) => {
    const kind = data.get('kind');
    const provider = data.get('provider');
    let body = { kind, provider };
    let ignored = 0;
    let fileSummary;
    const fileWarnings = [];
    const apiKey = String(data.get('apiKey') || '').trim();
    const lookup = data.has('lookup');
    const includeWritings = data.has('includeWritings');
    const followPages = data.has('followPages');
    const profile = String(data.get('profile') || '').trim();
    if (provider === 'reading') {
      const files = data.getAll('writingFiles').filter(file => file.size);
      if (!apiKey && !profile && !files.length) throw new Error('请填写来源或添加豆瓣书评、笔记网页');
      const savedWritings = [];
      for (const file of files) {
        const record = file.size <= 10_000_000 && await parseDoubanWritingFile(file);
        if (record) savedWritings.push(record);
        else fileWarnings.push(`${file.name} 未识别到正文。请选择豆瓣的单篇笔记或书评网页。`);
      }
      if (!apiKey && !profile && !savedWritings.length) throw new Error(fileWarnings[0] || '请选择有效的豆瓣书评或笔记网页');
      if (new TextEncoder().encode(JSON.stringify(savedWritings)).byteLength > 2_800_000) throw new Error('所选文件合计较大，请分批选择');
      body = { ...body, apiKey, profile, savedWritings };
      form.elements.apiKey.value = '';
    } else if (provider === 'weread') {
      body = { ...body, apiKey, statuses: data.getAll('statuses') };
      form.elements.apiKey.value = '';
    } else if (provider === 'netease') {
      const file = data.get('albumFile');
      if (file?.size > 1_800_000) throw new Error('专辑网页太大，请分批复制专辑链接');
      body.albumInput = [data.get('albumLinks'), file?.size ? await file.text() : ''].filter(Boolean).join('\n');
    } else if (data.get('doubanMode') === 'profile') {
      body = { ...body, profile, statuses: data.getAll('statuses') };
    } else {
      const files = form.doubanDraft.files || [];
      if (!files.length) throw new Error('请选择要导入的豆瓣文件');
      const oversized = files.find(file => file.size > 10_000_000);
      if (oversized) throw new Error(`${oversized.name} 超过单份 10 MB 上限。可在浏览器里用「仅 HTML」另存。`);
      const batches = [];
      for (const file of files) batches.push({ name: file.name, ...await parseDoubanFile(file, kind, data.get('fallbackStatus')) });
      const records = batches.flatMap(batch => batch.records);
      if (records.length > IMPORT_LIMIT) throw new Error(`每批最多导入 ${IMPORT_LIMIT} 条，请分批选择文件`);
      ignored = batches.reduce((count, batch) => count + batch.ignored, 0);
      fileSummary = doubanFileSummary(batches);
      body = { ...body, records };
      if (followPages) {
        const urls = fileSummary.continuations.map(page => page.moreUrl).filter(url => doubanListAddress(url, kind)).slice(0, 6);
        if (urls.length) body.followPages = urls;
      }
    }
    if (!form.isConnected || !dialog.open) return;
    const progress = form.querySelector('.import-preview-progress');
    progress.textContent = body.followPages ? '正在从豆瓣续读分页，列表较长时可能需要片刻…' :
      includeWritings || provider === 'reading' ? '正在读取所选来源，阅读记录较多时可能需要片刻…' : '正在读取收藏…';
    progress.hidden = false;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    dialog.addEventListener('close', cancel, { once: true });
    let result;
    try { result = await request('/api/imports/preview', 'POST', { ...body, includeWritings }, controller.signal); }
    catch (error) { if (controller.signal.aborted) return; throw error; }
    finally {
      dialog.removeEventListener('close', cancel);
      progress.hidden = true;
    }
    if (!form.isConnected || !dialog.open) return;
    const doubanDraft = { profile: body.profile || form.doubanDraft.profile, statuses: body.statuses, mode: data.get('doubanMode'),
      status: data.get('fallbackStatus'), includeWritings, followPages, files: form.doubanDraft.files };
    importPreview({ ...result, ignored: ignored + result.ignored, kind, provider, apiKey: provider === 'weread' ? apiKey : '', lookup, doubanDraft, fileSummary,
      writingWarnings: [...(result.writingWarnings || []), ...fileWarnings] });
  },
  'import-commit': async (form, data) => {
    const { kind, provider, entries, apiKey, lookup, writings } = form.importBatch;
    const records = data.getAll('selection').map(index => entries[Number(index)]).filter(entry => ['ready', 'associate'].includes(entry?.state)).map(entry => entry.record);
    const writingRecords = data.getAll('writingSelection').map(index => writings?.[Number(index)]).filter(entry => entry?.state === 'ready').map(entry => entry.record);
    const priorBooks = new Set(state.items.map(item => item.id));
    if (!records.length && !writingRecords.length) throw new Error('请选择要导入的记录');
    let imported = 0;
    let skipped = 0;
    let duplicates = 0;
    let associated = 0;
    let writingsImported = 0;
    let writingDuplicates = 0;
    const progress = form.querySelector('.import-progress');
    progress.hidden = false;
    try {
      for (let offset = 0; offset < records.length && form.isConnected && dialog.open; offset += IMPORT_METADATA_BATCH) {
        progress.textContent = `已处理 ${offset} / ${records.length} 条，正在读取资料…`;
        const result = await request('/api/imports/commit', 'POST', { kind, provider, records: records.slice(offset, offset + IMPORT_METADATA_BATCH), apiKey, lookup, enhance: hasCapability(registry, provider) });
        imported += result.imported;
        skipped += result.skipped;
        duplicates += result.duplicates;
        associated += result.associated || 0;
      }
      for (let offset = 0; offset < writingRecords.length && form.isConnected && dialog.open; offset += IMPORT_WRITING_BATCH) {
        progress.textContent = `正在保存所选阅读记录 · ${offset} / ${writingRecords.length}`;
        const result = await request('/api/imports/writings/commit', 'POST', { records: writingRecords.slice(offset, offset + IMPORT_WRITING_BATCH) });
        writingsImported += result.imported;
        writingDuplicates += result.duplicates;
      }
    } catch (error) {
      progress.textContent = `已保存 ${imported} 条收藏、${writingsImported} 条阅读记录。重新提交会跳过已导入的内容。`;
      throw error;
    }
    setItems(await request('/api/items'));
    if (!form.isConnected || !dialog.open) { renderPage(); return; }
    dialog.close();
    await navigate('library');
    if (['book', 'film'].includes(kind)) {
      state.scope = `type:${IMPORT_TARGETS[kind].type}`;
      renderPage();
    }
    const counts = [records.length ? `${imported} 条收藏` : '', writingRecords.length ? `${writingsImported} 条阅读记录` : ''].filter(Boolean).join('、');
    toast(`已导入 ${counts}${associated ? `，关联已有${kind === 'film' ? '片目' : '版本'} ${associated} 条` : ''}${duplicates + writingDuplicates ? `，跳过 ${duplicates + writingDuplicates} 条重复内容` : ''}${skipped > duplicates ? `，另有 ${skipped - duplicates} 条收藏未导入` : ''}`);
    if (kind === 'book' && imported) promptForVersions(state.items.filter(item => !priorBooks.has(item.id)).map(item => item.id));
  },
  'repair-imports': async (form, data) => {
    const ids = data.getAll('items');
    if (!ids.length) throw new Error('请选择要补全的条目');
    const kind = data.get('repairKind');
    const apiKey = String(data.get('apiKey') || '').trim();
    if (form.elements.apiKey) form.elements.apiKey.value = '';
    const progress = form.querySelector('.import-progress');
    progress.hidden = false;
    let checked = 0;
    let updated = 0;
    let coversAdded = 0;
    let coversMissing = 0;
    for (let offset = 0; offset < ids.length && form.isConnected && dialog.open; offset += IMPORT_METADATA_BATCH) {
      progress.textContent = `已检查 ${checked} / ${ids.length} 条，已补全 ${updated} 条。`;
      const results = await request('/api/imports/enrich', 'POST', { kind, ids: ids.slice(offset, offset + IMPORT_METADATA_BATCH), apiKey, lookup: data.has('lookup') });
      checked += results.checked;
      updated += results.updated;
      coversAdded += results.coversAdded;
      coversMissing += results.coversMissing;
    }
    setItems(await request('/api/items'));
    const active = form.isConnected && dialog.open;
    if (active) dialog.close();
    renderPage();
    if (active && form.dataset.item && checked) await openOwnItem(form.dataset.item);
    toast(`已检查 ${checked} 条，更新 ${updated} 条，新增 ${coversAdded} 张封面${coversMissing ? `，${coversMissing} 条仍缺封面` : ''}。`);
  },
  token: async (form, data) => {
    const { key } = await request('/api/tokens', 'POST', { name: data.get('name'), days: Number(data.get('days')), private: data.has('private'), notes: data.has('notes') });
    Object.assign(state, await request('/api/tokens')); renderPage();
    modal('已生成访问密钥', `<p class="muted">密钥只显示这一次，请复制后保存。</p><input readonly autofocus value="${key}" aria-label="访问密钥"><div class="dialog-footer"><span></span>${action('复制密钥', 'key', 'copy', 'primary', `data-value="${key}"`)}</div>`);
  },
};

document.addEventListener('click', async event => {
  const citation = event.target.closest('a[data-body-item]');
  if (citation && !citation.target && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && ownItem(citation.dataset.bodyItem) && !dialog.querySelector('form')) {
    event.preventDefault();
    if (!dialog.open) inspectorReturnFocus = citation;
    try { await openOwnItem(citation.dataset.bodyItem); } catch (error) { toast(error.message, true); }
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if(button.closest('.live-block')&&event.detail>0&&rememberLiveSelection()){event.preventDefault();return;}
  event.preventDefault();
  const handler = actions[button.dataset.action];
  if (!handler || button.disabled) return;
  if (button.dataset.action === 'open-item' && !dialog.open) inspectorReturnFocus = button;
  button.disabled = true;
  try { await handler(button.dataset,button,event); }
  catch (error) { toast(error.message, true); }
  finally { button.disabled = false; }
});

document.addEventListener('submit', async event => {
  const form = event.target;
  const handler = forms[form.dataset.form];
  if (!handler) return;
  event.preventDefault();
  if (form.dataset.saving === 'true') return;
  const submits = [...form.elements].filter(control => control.type === 'submit');
  const writing = form.matches(writingForm);
  const focus = document.activeElement;
  form.dataset.saveMode = event.submitter?.dataset.saveMode || (dialog.classList.contains('writer') && form.dataset.form === 'item' ? 'continue' : 'close');
  form.dataset.saving = 'true';
  const errorText = form.querySelector('.form-error');
  submits.forEach(button => { button.disabled = true; });
  if (writing) dialog.inert = true;
  errorText.hidden = true;
  try { await handler(form, new FormData(form)); }
  catch (error) { errorText.textContent = error.message; errorText.hidden = false; errorText.scrollIntoView({block:'nearest'}); }
  finally {
    delete form.dataset.saving;
    submits.forEach(button => { button.disabled = false; });
    if (writing) { dialog.inert = false; if (dialog.open && focus?.isConnected) focus.focus({preventScroll:true}); }
  }
});

dialog.addEventListener('click', event => {
  const button = event.target.closest('[data-writing-revision]');
  if (button && !button.disabled) restoreWritingRevision(button.form, button.dataset.writingRevision);
});

dialog.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing) return;
  const panel = dialog.querySelector('.editor-options-menu[open]');
  if (!panel) return;
  event.preventDefault();
  panel.open = false;
  panel.querySelector('summary').focus({ preventScroll: true });
});

document.addEventListener('beforeinput',event => {
  if (event.cancelable && ['historyUndo','historyRedo'].includes(event.inputType) && event.target.matches('#body-source,.live-source')) {
    event.preventDefault();
    restoreWritingRevision(event.target.form, event.inputType === 'historyRedo' ? 'redo' : 'undo');
    return;
  }
  if(!event.target.matches('.live-source'))return;
  if(event.cancelable&&!event.isComposing&&['deleteContentBackward','deleteContentForward'].includes(event.inputType)&&liveBoundaryKey({target:event.target,key:event.inputType==='deleteContentBackward'?'Backspace':'Delete',preventDefault:()=>event.preventDefault()}))return;
  event.target.form.liveNavigationX=null;event.target.form.liveCaretAnchor=liveCaretTop(event.target);
});
document.addEventListener('input', event => {
  if (event.target.form?.dataset.form === 'home-inscription') updateInscriptionPreview(event.target.form);
  if (event.target.id === 'plugin-search') {
    pluginBrowser.query = event.target.value;
    document.querySelector('[data-plugin-results]').innerHTML = pluginResults();
    return;
  }
  if (event.target.matches('[data-writing-image-caption]')) previewWritingImage(event.target.form);
  if (event.target.matches('.live-source')) {
    event.target.form.liveNavigationX=null;
    const form=event.target.form, range=form.liveBlock, body=form.elements.body;
    const next=body.value.slice(0,range.start)+event.target.value+body.value.slice(range.end);
    if (next.length > MAX_BODY_LENGTH) { event.target.value=body.value.slice(range.start,range.end); toast('正文已接近字数上限',true); return; }
    const delta=event.target.value.length-(range.end-range.start);
    for (const block of form.querySelectorAll('.live-block[data-action]')) if (Number(block.dataset.start)>=range.end) { block.dataset.start=Number(block.dataset.start)+delta; block.dataset.end=Number(block.dataset.end)+delta; }
    body.value=next; range.end=range.start+event.target.value.length;
    event.target.closest('.live-block').dataset.end=range.end;
    body.setSelectionRange(range.start+event.target.selectionStart,range.start+event.target.selectionEnd);
    if (!event.isComposing && /\n[ \t]*\n/.test(event.target.value)) {
      splitLiveEditor(event.target);
    } else {
      growLiveEditor(event.target,form.liveCaretAnchor);
      form.liveCaretAnchor=liveCaretTop(event.target);
    }
    updateBodyPreview(form, event.inputType);
  }
  if (event.target.matches('.composer-title textarea')) resizeWritingTitle(event.target.form);
  if (event.target.matches('[data-review-search]')) updateReviewControls(event.target.form);
  if (event.target.name === 'tags' && event.target.form?.querySelector('#suggested-tags')) refreshTagChoices(event.target.form);
  if (event.target.id === 'reading-queue-search') {
    const query = event.target.value.trim().toLowerCase();
    const rows = [...dialog.querySelector('.reading-queue').children];
    for (const row of rows) row.hidden = !row.textContent.toLowerCase().includes(query);
    dialog.querySelector('#reading-queue-empty').hidden = rows.some(row => !row.hidden);
  }
  if (event.target.name === 'editionQuery') {
    const query = event.target.value.trim().toLowerCase();
    for (const row of event.target.form.querySelectorAll('.import-row')) row.hidden = !row.textContent.toLowerCase().includes(query);
  }
  if (event.target.name === 'manifest') {
    clearPluginReview(event.target.form);
    updatePluginTemplate(event.target.form);
  }
  if (event.target.id === 'citation-filter') renderCitationChoices(event.target.form);
  if (event.target.name === 'message' && event.target.form?.dataset.form === 'share') updateSharePreview(event.target.form);
  if (event.target.id === 'body-source') updateBodyPreview(event.target.form,event.inputType);
  if (event.target.id !== 'search') return;
  state.query = event.target.value;
  if (state.page === 'home') {
    const query = state.query;
    navigate('library').then(() => { state.query = query; const input = $('#search'); if (input) { input.value = query; input.focus(); } renderCards(); });
    return;
  }
  renderCards();
});

for (const name of ['keyup','click','select']) document.addEventListener(name,event => {
  if (event.target.id === 'body-source') updateOutlinePosition(event.target.form);
  if (event.target.matches('.live-source') && event.target.form.liveBlock) {
    const form=event.target.form, offset=form.liveBlock.start;
    if(name==='click')form.liveNavigationX=null;
    form.elements.body.setSelectionRange(offset+event.target.selectionStart,offset+event.target.selectionEnd);
    updateOutlinePosition(form);
  }
},true);
document.addEventListener('click', event => {
  for (const panel of document.querySelectorAll('.action-fold[open],.home-settings[open]')) {
    if (!event.composedPath().includes(panel) || (!panel.classList.contains('library-filter-fold') && event.target.closest('button,a'))) panel.open = false;
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || dialog.open) return;
  const panel = document.activeElement?.closest('.action-fold[open],.home-settings[open]') || document.querySelector('.action-fold[open],.home-settings[open]');
  if (panel) { event.preventDefault(); panel.open = false; panel.querySelector('summary').focus({ preventScroll: true }); }
}, true);
document.addEventListener('toggle',event => {
  if (event.target.id === 'writing-outline') resizeWritingTitle(event.target.closest('form'));
},true);

document.addEventListener('paste', event => {
  const input = event.target.closest('textarea[name="albumLinks"]');
  const html = input && event.clipboardData?.getData('text/html');
  if (!html || html.length > 2_000_000) return;
  const links = neteaseAlbumLinks(html);
  if (!links.length) return;
  event.preventDefault();
  const text = links.join('\n');
  const pad = input.selectionStart > 0 && input.value[input.selectionStart - 1] !== '\n' ? '\n' : '';
  input.setRangeText(pad + text + '\n', input.selectionStart, input.selectionEnd, 'end');
  toast(`识别到 ${links.length} 张网易云专辑`);
});

document.addEventListener('change', async event => {
  const target = event.target;
  try {
    if (target.matches('[data-hub-group]')) {
      pluginBrowser.group = target.value;
      for (const control of document.querySelectorAll('[data-hub-group]')) {
        if (control.type === 'radio') control.checked = control.value === pluginBrowser.group;
        else control.value = pluginBrowser.group;
      }
      document.querySelector('[data-plugin-results]').innerHTML = pluginResults();
      return;
    }
    if (target.matches('[data-editor-view]')) {
      liveDrag=null;
      target.form.liveBlock = null;
      target.form.dataset.writingView = target.value;
      updateBodyPreview(target.form);
    }
    if (target.matches('[data-document-columns]')) {
      const form=target.form, body=form.elements.body, next=setDocumentColumns(body.value,target.value);
      if (next.length>MAX_BODY_LENGTH) { target.value=String(documentColumns(body.value)); throw new Error('正文已接近字数上限'); }
      body.value=next; form.elements.bodyFormat.value=MARKDOWN; form.liveBlock=null; updateBodyPreview(form);
    }
    if (target.matches('[data-writing-image-file]') && target.files[0]) await pickWritingImage(target.form,target.files[0]);
    if (target.matches('[data-writing-image-width],[data-writing-image-align],[data-writing-image-span]')) previewWritingImage(target.form);
    if (target.name === 'ext-kind' && target.form?.elements.type?.value === ESSAY) { delete target.form.dataset.reviewPicking; target.form.querySelector('[data-review-search]').value = ''; updateReviewControls(target.form); target.form.writingDraft?.schedule(); }
    if (target.name === 'reviewTarget') { delete target.form.dataset.reviewPicking; updateReviewControls(target.form); target.form.refreshMaterials?.(); target.form.writingDraft?.schedule(); }
    if (target.id === 'document-file' && target.files[0]) {
      const file = target.files[0];
      target.value = '';
      await readDocumentFile(target.form, file);
    }
    if (target.id === 'sort') {
      try { await saveShelf(state.scope, { sort: target.value }); }
      finally {
        const focused = document.activeElement === target;
        renderPage();
        if (focused) $('#sort')?.focus();
      }
    }
    if (['media-status-filter', 'media-tag-filter','film-year-filter'].includes(target.id)) {
      const key = target.id==='film-year-filter'?'year':target.id === 'media-status-filter' ? 'status' : 'tag';
      mediaFilters.set(state.scope, { ...mediaFilters.get(state.scope), [key]: target.value });
      renderPage();
      document.getElementById(target.id)?.focus();
    }
    if (target.form?.dataset.form === 'appearance') updateAppearancePreview(target.form);
    if (target.form?.dataset.form === 'page-layout') {
      if (target.name === 'scope') renderLayoutChoices(target.form);
      else target.form.querySelector('[type="submit"]').disabled = false;
      target.form.querySelector('.form-error').hidden = true;
    }
    if (target.name === 'type' && target.form?.dataset.form === 'item') {
      target.form.querySelector('.manuscript-kind')?.replaceChildren();
      const type = registry.get(COLLECTION_TYPE, target.value);
      const old = ownItem(target.form.dataset.id);
      $('#category-field').hidden = Boolean(target.value);
      $('#custom-fields').innerHTML = fieldsHtml(type, old?.type === target.value ? old.fields : {});
      updateReviewControls(target.form);
      if(target.value===ESSAY&&hasCapability(registry,'comparative-writing')&&!target.form.refreshComparison)mountComparison(target.form,{items:state.items,enabled:true});
      const status = target.form.elements.status;
      status.innerHTML = options(itemStatusLabels({ type: target.value }), status.value);
      updateWriting(target.form);
      refreshTagChoices(target.form);
      mountCatalogLookup(target.form, type, request, state.catalogProviders);
    }
    if (target.name === 'bodyFormat' && ['item', 'reading-writing'].includes(target.form?.dataset.form)) { target.form.liveBlock=null;updateBodyPreview(target.form); }
    if (['parts', 'shareMode', 'recipient'].includes(target.name) && target.form?.dataset.form === 'share' && target.form.elements.shareMode) updateSharePreview(target.form);
    if (target.form?.dataset.form === 'repair-imports' && target.name === 'repairKind') await repairImports(target.value);
    if (['book-editions', 'review-versions'].includes(target.form?.dataset.form) && target.name === 'members') updateEditionPrimary(target.form);
    if (target.form?.dataset.form === 'review-versions' && target.name === 'primary') markPrimaryEdition(target.form);
    if (target.form?.dataset.form === 'import-preview' && target.name === 'provider') showImportInput(target.form);
    if (target.form?.dataset.form === 'import-preview' && target.name === 'importFiles') {
      const form = target.form;
      const files = form.doubanDraft.files ??= [];
      for (const file of target.files) if (file.size && !files.some(other => other.name === file.name &&
        other.size === file.size && other.lastModified === file.lastModified)) files.push(file);
      target.value = '';
      renderImportFiles(form);
    }
    if (target.form?.dataset.form === 'import-preview' && target.name === 'doubanMode') {
      target.form.dataset.doubanMode = target.value;
      showImportInput(target.form);
    }
    if (target.form?.dataset.form === 'import-preview' && target.name === 'kind') {
      const provider = target.form.elements.provider;
      const previous = provider.value;
      provider.innerHTML = options(providerOptions(target.value), previous);
      showImportInput(target.form);
    }
    if (target.id === 'select-import-all' || target.id === 'select-writing-all') {
      const name = target.id === 'select-import-all' ? 'selection' : 'writingSelection';
      for (const checkbox of target.form.querySelectorAll(`input[name="${name}"]:enabled`)) checkbox.checked = target.checked;
    }
    if (target.name === 'writingFilter' && target.form?.dataset.form === 'import-commit') {
      for (const row of target.form.querySelectorAll('[data-writing-kind]')) row.hidden = Boolean(target.value && row.dataset.writingKind !== target.value);
    }
    if (target.name === 'selection' || target.name === 'writingSelection') {
      const selector = `input[name="${target.name}"]:enabled`;
      const selected = target.form.querySelectorAll(`${selector}:checked`).length;
      const all = target.form.querySelector(target.name === 'selection' ? '#select-import-all' : '#select-writing-all');
      all.checked = selected === target.form.querySelectorAll(selector).length;
      all.indeterminate = !all.checked && selected > 0;
    }
    if (target.name === 'file' && target.form?.dataset.form === 'plugin' && target.files[0]) {
      if (target.files[0].size > 100_000) throw new Error('插件清单需小于 100 KB');
      const file = target.files[0];
      const value = await file.text();
      if (!target.isConnected || file !== target.files[0]) return;
      target.form.elements.manifest.value = value;
      clearPluginReview(target.form);
      updatePluginTemplate(target.form);
    }
    if (target.form?.dataset.form === 'plugin' && ['templateType', 'templateKind'].includes(target.name)) updatePluginTemplate(target.form);
    if (target.name === 'variantName' && target.form?.dataset.form === 'plugin') {
      const manifest = target.form.elements.manifest;
      const draft = readManifest(manifest.value);
      draft.name = target.value;
      manifest.value = JSON.stringify(draft, null, 2);
      clearPluginReview(target.form);
    }
    if (['references', 'includeBundled'].includes(target.name)) clearPluginReview(target.form);
  } catch (error) { toast(error.message, true); }
});

document.addEventListener('click', event => {
  if (!event.target.closest('.sidebar, [data-action="menu"]')) {
    $('#sidebar')?.classList.remove('expanded');
    document.querySelectorAll('[data-action="menu"]').forEach(button => button.setAttribute('aria-expanded', 'false'));
  }
});

for (const name of ['paste','drop','dragover']) document.addEventListener(name,event => {
  const form=event.target.closest(writingForm);
  if (!form || !event.target.closest('.writing-field')) return;
  if (name === 'dragover') { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); return; }
  const files=[...(name === 'paste' ? event.clipboardData?.files || [] : event.dataTransfer?.files || [])];
  const file=files.find(file => file.type.startsWith('image/'));
  if (!file) return;
  event.preventDefault(); pickWritingImage(form,file).catch(error => toast(error.message,true));
});

document.addEventListener('keydown', event => {
  if(liveBoundaryKey(event))return;
  if(event.target.matches('[data-action="edit-writing-math"]')&&!event.isComposing&&['Enter',' '].includes(event.key)){
    event.preventDefault();actions['edit-writing-math'](event.target.dataset,event.target);return;
  }
  if(event.target.matches('.live-block')&&!event.isComposing&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
    const form=event.target.closest('form'),blocks=[...form.querySelectorAll('.live-block')],direction=['ArrowLeft','ArrowUp'].includes(event.key)?-1:1,target=blocks[blocks.indexOf(event.target)+direction];
    if(target){event.preventDefault();focusLiveNeighbour(form,target,direction<0?Number(target.dataset.end)-Number(target.dataset.start):0);return;}
  }

  if (event.target.matches('.live-block') && ['Enter',' '].includes(event.key)) {
    event.preventDefault(); actions['live-edit'](event.target.dataset); return;
  }
  if (event.target.matches('.inspector-tabs [role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault(); const tabs = [...dialog.querySelectorAll('.inspector-tabs [role="tab"]')];
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (tabs.indexOf(event.target) + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[index].focus(); actions['detail-tab'](tabs[index].dataset); return;
  }
  if (event.key === 'Escape' && !dialog.open && $('#sidebar.expanded')) {
    $('#sidebar').classList.remove('expanded');
    const button = $('[data-action="menu"]');
    button.setAttribute('aria-expanded', 'false');
    button.focus();
  }

  if (event.key === 'Enter' && !event.isComposing && ['templateName', 'templateId'].includes(event.target.name)) {
    event.preventDefault();
    event.target.form.querySelector('[data-action="add-plugin-field"]').click();
    return;
  }
  if (dialog.classList.contains('writer') && dialog.open && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    dialog.querySelector('form').requestSubmit();
    return;
  }
  if ((event.target.id === 'body-source'||event.target.matches('.live-source')||event.target.closest('.live-document')) && !event.target.readOnly && !event.isComposing && (event.ctrlKey || event.metaKey)) {
    const key = event.key.toLowerCase();
    if (!event.altKey && ['z','y'].includes(key)) {
      event.preventDefault();
      restoreWritingRevision(event.target.closest('form'), key === 'y' || event.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (key === 'k') { event.preventDefault(); actions['toggle-citation'](); return; }
    if (key === 'b' || key === 'i') { event.preventDefault(); actions['format-body']({format:key === 'b' ? 'bold' : 'italic'}); return; }
  }
  if (['citation-filter', 'citation-label', 'citation-url'].includes(event.target.id) && event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    if (event.target.id === 'citation-url') actions['insert-web-link']();
    return;
  }
  if (event.key === '/' && !dialog.open && !event.target.closest('input, textarea, select, [contenteditable]') && $('#search, #plugin-search')) {
    event.preventDefault(); $('#search, #plugin-search').focus();
  }
});

// A backdrop gesture dismisses read-only details, never an editor or a drag
// that began inside the panel. Native dialog keeps the underlying page inert.
function outsideInspector(event) {
  if (!dialog.open || !dialog.classList.contains('inspector') || event.target !== dialog) return false;
  const bounds = dialog.getBoundingClientRect();
  return event.clientX < bounds.left || event.clientX >= bounds.right || event.clientY < bounds.top || event.clientY >= bounds.bottom;
}
dialog.addEventListener('pointerdown', event => {
  inspectorBackdropPointer = event.isPrimary && event.button === 0 && outsideInspector(event) ? event.pointerId : null;
});
dialog.addEventListener('pointerup', event => {
  const dismiss = inspectorBackdropPointer === event.pointerId && outsideInspector(event);
  inspectorBackdropPointer = null;
  if (dismiss) dialog.close();
});
dialog.addEventListener('pointercancel', () => { inspectorBackdropPointer = null; });

dialog.addEventListener('cancel', event => {
  if (dialog.querySelector('[data-saving="true"]')) { event.preventDefault(); return; }
  const menu = dialog.querySelector('.action-fold[open],.draft-actions[open]');
  if (menu) { event.preventDefault(); menu.open=false; menu.querySelector('summary').focus({ preventScroll: true }); return; }
  if (dialog.classList.contains('writer-focus')) { event.preventDefault(); actions['writing-focus'](); return; }
  if (dialog.classList.contains('writer')) {
    event.preventDefault();
    setWritingSpace(dialog.querySelector('form'), false);
  } else if (!canCloseComposer(dialog.querySelector(writingForm))) event.preventDefault();
});

narrowWritingSpace.addEventListener('change', () => {
  if (dialog.open && dialog.classList.contains('writer')) updateBodyPreview(dialog.querySelector('form'));
});
window.addEventListener('resize', () => {
  const form = dialog.open && dialog.querySelector(writingForm);
  if (form) { resizeWritingTitle(form);lockLiveColumns(form.querySelector('.live-document > .document-columns')); const editor=form.querySelector('.live-source');if(editor)growLiveEditor(editor,liveCaretTop(editor)); }
});

window.addEventListener('popstate', async event => {
  if (!state.user) return;
  const page = currentRoute() || event.state?.page || 'home';
  const targetPosition = event.state?.workspacePosition;
  const back = $('.workspace-back');
  if (page === state.page) {
    workspacePosition = targetPosition ?? workspacePosition;
    if (back) back.disabled = workspacePosition <= 0;
    return;
  }
  const turn = navigationTicket + 1;
  try {
    if (await navigate(page, false, event.state?.scope || ALL_SHELF)) return;
  } catch (error) {
    toast(error.message, true);
  }
  if (turn !== navigationTicket) return;
  if (targetPosition != null && targetPosition !== workspacePosition) {
    history.go(workspacePosition - targetPosition);
    return;
  }
  let path = workspacePath(state.page);
  const selected = document.querySelector('[data-question-index] [aria-current="page"]')?.dataset.id;
  if (state.page === 'questions' && selected) path += '?id=' + selected;
  history.replaceState({ page: state.page, scope: state.scope, workspacePosition }, '', path);
  if (back) back.disabled = workspacePosition <= 0;
});

dialog.addEventListener('close', () => {
  document.dispatchEvent(new Event('presentation-surface-change'));
  if(!dialog.open){disposeReaderPresentation?.();disposeReaderPresentation=undefined;readerPresentationTurn++;delete dialog.dataset.presentationDocument;}
  if (!dialog.open) dialog.querySelector(writingForm)?.writingDraft?.leave();
  if (!dialog.open) dialog.querySelector(writingForm)?.stopWritingToolbar?.();
  if (!dialog.open) { toolJob?.abort(); toolJob = undefined; dialog.querySelector('.writing-export-panel')?.exportCleanup?.(); }
  inspectorBackdropPointer = null;
  if (!dialog.open && dialog.classList.contains('inspector') && inspectorReturnFocus?.isConnected) {
    inspectorReturnFocus.focus({ preventScroll: true });
    inspectorReturnFocus = undefined;
  }
  if (!dialog.open) filmTicketEditor?.closeFilmTicketEditor(dialog.querySelector('form[data-form="film-viewing"]'));
  const form = dialog.querySelector(writingForm);
  if (!dialog.open && form) closeDocument(form);
});

window.addEventListener('beforeunload', event => {
  const draft = dialog.open && dialog.querySelector(writingForm)?.writingDraft;
  if ((draft && !draft.clean())||workspaceHasChanges(true)||document.querySelector('#room-studio')?.roomHasChanges?.()) { event.preventDefault(); event.returnValue = ''; }
});

dialog.addEventListener('invalid', event => {
  const element = event.target;
  if (element.closest('.manuscript-settings')) {
    if (dialog.classList.contains('writer-focus')) actions['writing-focus']();
    if (element.name === 'reviewTarget') { element.form.dataset.reviewPicking='true'; updateReviewControls(element.form); }
  }
  if (!dialog.classList.contains('writer') || !element.closest('.composer-meta')) return;
  setWritingSpace(element.form, false);
  if (element.closest('details')) element.closest('details').open = true;
}, true);

try {
  if (/^\/(s|items)\//.test(location.pathname)) await openReadingPage(location.pathname.startsWith('/s/'));
  else if (location.pathname === EXPORT_PATH && new URLSearchParams(location.search).get('sample') === 'cinema') {
    const { sampleIssue, issueWebsite } = await import('./annual-report.js');
    const {items,settings,art} = sampleIssue();
    document.title = settings.title + ' · 回写 Writurn 选刊';
    document.body.classList.add('reading-export-file');
    root.innerHTML = `<nav class="issue-sample-nav"><a href="/export">返回收藏导出</a></nav>${issueWebsite(items, settings, art)}`;
  } else {
    let { user, interview } = await request('/api/bootstrap');
    state.interview = interview === true;
    state.page = currentRoute() || 'home';
    if (state.page !== 'developer' && !user && (state.interview || !localStorage.getItem('liucang-visited'))) ({ user } = await request('/api/session', 'POST', { action: 'guest' }));
    await enter(user);
  }
} catch (error) {
  root.innerHTML = `<main class="standalone">${empty('library', '暂时无法打开回写', escape(error.message), '<a class="button secondary" href="">重新加载</a>')}</main>`;
}

if (workspaceHome === '/try/' || state.interview) {
  setInterval(() => {
    if (state.user || /^\/(s|items)\//.test(location.pathname)) {
      void request('/api/bootstrap').catch(() => {});
    }
  }, 60_000);
}

