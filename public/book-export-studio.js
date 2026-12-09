import { escapeHtml as esc, makeDocumentLink } from './document-format.js';
import { ALL_SHELF, shelfControls, shelfSettings } from './preferences.js';
import { ANNUAL_ART, ANNUAL_FORMATS, ANNUAL_SPEC, ISSUE_FONTS, ISSUE_SIZES, fitIssuePrint, issueDesign, issueFigure, annualAssetPaths, annualEnvelope, annualZip, issuePage, issueWebsite, fitAnnualNotes, readAnnualDeck,
  renderAnnualPage, renderAnnualWebsite } from './annual-report.js';
import { bindAnnualReport } from './annual-report-studio.js';
import {
  EXPORT_PALETTES, EXPORT_TEMPLATES, POSTER_PARTS, POSTER_SIZES, RANK_POSITIONS,
  bookData, exportGroups, exportProfile, exportYears, itemsForExport, moveRankedItem, posterGeometry,
  rankingPosterBooks, readingLibrary, renderBookExport, reportTitle, standaloneBookExport,
} from './book-export.js';

const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
const options = (entries, selected) => entries.map(([value, label]) => option(value, label, selected)).join('');
const dimensions = { x: '左侧', y: '顶部', width: '宽度', height: '高度' };
const percent = value => Math.round(value * 100) / 100;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const newPoster = () => ({ preset: 'portrait', width: POSTER_SIZES.portrait.width, height: POSTER_SIZES.portrait.height, coverScale: 100, boxes: null });
const draftPath = '/api/export-drafts';
const folioFont = '/assets/folio.woff2';
const strings = list => Array.isArray(list) ? list.filter(item => typeof item === 'string') : [];
const pairs = list => Array.isArray(list) ? list.filter(pair => Array.isArray(pair) && typeof pair[0] === 'string') : [];

function snapshotDraft(draft, selected, annualPage) {
  const { year, title, summary, grouping, palette, highlight, links, rankingView, annualView,
    excluded, ranks, order, imported, poster, annualDeck } = draft;
  return { version: 1, year, title, summary, grouping, palette, highlight, links, rankingView, annualView,
    issueArt: draft.issueArt, issueCover: draft.issueCover, issueFigures: draft.issueFigures, issueDesign: draft.issueDesign, issueNotes: draft.issueNotes, selected: selected.map(item => item.id), excluded: [...excluded], ranks: [...ranks], order: [...order],
    imported: [...imported], poster, annualPage, annualLayout: annualDeck && annualEnvelope(annualDeck) };
}

function restoreDraft(info, base, entries) {
  const saved = info.payload;
  const year = /^\d{4}$/.test(saved.year) ? saved.year : '';
  const excluded = new Set(strings(saved.excluded));
  const selected = new Set(strings(saved.selected));
  for (const item of entries) {
    if (!year || exportYears(item, info.scope).includes(year)) {
      if (selected.has(item.id)) excluded.delete(item.id);
      else excluded.add(item.id);
    }
  }
  const imported = new Map(pairs(saved.imported).filter(([, group]) => group && typeof group.title === 'string')
    .map(([key, group]) => [key, { key, title: group.title, kind: group.kind, members: strings(group.members) }]));
  const restored = { ...base, savedId: info.id, year, excluded, imported,
    title: typeof saved.title === 'string' ? saved.title.slice(0, 70) : info.title,
    summary: typeof saved.summary === 'string' ? saved.summary.slice(0, 4000) : '',
    palette: Object.hasOwn(EXPORT_PALETTES, saved.palette) ? saved.palette : base.palette,
    grouping: ['imported', 'shelf', 'month', 'tag'].includes(saved.grouping) ? saved.grouping : base.grouping,
    highlight: typeof saved.highlight === 'string' ? saved.highlight : '',
    links: saved.links !== false,
    ranks: new Map(pairs(saved.ranks).filter(([, tier]) => RANK_POSITIONS.some(position => position.id === tier))),
    order: new Map(pairs(saved.order).map(([key, ids]) => [key, strings(ids)])),
  };
  if (info.template === 'annual') {
    restored.annualView = ['almanac', 'issue'].includes(saved.annualView) ? saved.annualView : 'slides';
    restored.issueArt = Object.hasOwn(ANNUAL_ART, saved.issueArt) ? saved.issueArt : 'coast';
    restored.issueNotes = saved.issueNotes === true;
    restored.issueDesign = issueDesign(saved.issueDesign);
    restored.issueCover = typeof saved.issueCover === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(saved.issueCover) ? saved.issueCover : '';
    if (saved.issueArt === 'upload' && restored.issueCover) restored.issueArt = 'upload';
    restored.issueFigures = Object.fromEntries(entries.filter(item => saved.issueFigures?.[item.id]).map(item => [item.id,saved.issueFigures[item.id]]));
    if (saved.annualLayout) restored.annualDeck = readAnnualDeck(saved.annualLayout);
    restored.annualPage = saved.annualPage;
  } else {
    const poster = saved.poster ?? {};
    const number = (value, min, max, fallback) => Number.isFinite(value) ? clamp(value, min, max) : fallback;
    const boxes = Object.entries(POSTER_PARTS).map(([key]) => [key, poster.boxes?.[key]]);
    restored.poster = {
      preset: Object.hasOwn(POSTER_SIZES, poster.preset) || poster.preset === 'custom' ? poster.preset : base.poster.preset,
      width: number(poster.width, 320, 3840, base.poster.width),
      height: number(poster.height, 320, 3840, base.poster.height),
      coverScale: number(poster.coverScale, 60, 140, 100), boxes: null,
    };
    if (boxes.every(([, box]) => box && Object.keys(dimensions).every(key => Number.isFinite(box[key])))) {
      restored.poster.boxes = Object.fromEntries(boxes.map(([key, box]) => {
        const x = clamp(box.x, 0, 99);
        const y = clamp(box.y, 0, 99);
        return [key, { x, y, width: clamp(box.width, 1, 100 - x), height: clamp(box.height, 1, 100 - y) }];
      }));
    }
    restored.rankingView = ['edit', 'web', 'phone'].includes(saved.rankingView) ? saved.rankingView : 'edit';
  }
  return restored;
}

function initialDraft(items, scope, currentYear) {
  const years = items.flatMap(item => exportYears(item, scope));
  const year = years.includes(currentYear) ? currentYear : years[0] ?? (items.length ? '' : currentYear);
  const books = exportProfile(scope).unit === '本';
  const mode = (template, year) => ({
    template, scope, year, title: '', summary: '',
    grouping: books ? 'shelf' : 'month', palette: 'ink', highlight: '', links: true, rankingView: 'edit',
    excluded: new Set(), ranks: new Map(), order: new Map(), imported: new Map(),
    ...(template === 'ranking' ? { poster: newPoster() } : { annualView: 'slides' }),
  });
  const textScope = [ALL_SHELF, 'type:liucang-articles/article', 'type:liucang-essays/essay'].includes(scope);
  return { template: textScope ? 'issue' : books ? 'annual' : 'ranking', modes: {
    issue: { ...mode('annual', ''), annualView: 'issue', issueArt: 'coast', issueNotes: false, issueCover:'', issueFigures:{}, issueDesign:issueDesign() },
    annual: mode('annual', year), ranking: mode('ranking', ''),
  } };
}

function assetSources(books, artwork) {
  return new Map([
    ...(artwork ? [[artwork, artwork]] : []),
    ...books.filter(book => book.cover).map(book => [book.cover, book.cover]),
  ]);
}

function blobDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function portableAssets(sources) {
  const queue = [...sources.keys()];
  const assets = new Map();
  await Promise.all(Array.from({ length: Math.min(queue.length, 5) }, async () => {
    while (queue.length) {
      const url = queue.pop();
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) continue;
        const blob = await response.blob();
        if (!/^image\/(?:png|jpeg|webp|gif)$/.test(blob.type)) continue;
        assets.set(url, await blobDataUrl(blob));
      } catch {
        // A missing image keeps its lettered cover or the original reference.
      }
    }
  }));
  return assets;
}

// Scale photographs before saving them with the draft and its portable editions.
async function issuePhoto(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 图片。');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', .85);
  } finally { bitmap.close(); }
}
const issueCoverPath = (draft, fallback) => draft.issueArt === 'upload' ? draft.issueCover : ANNUAL_ART[draft.issueArt]?.[1] || fallback;

function issueOrder(books, draft) {
  const order = draft.order.get('issue');
  if (draft.annualView !== 'issue' || !order) return books;
  const position = new Map(order.map((id,index) => [id,index]));
  return [...books].sort((a,b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity));
}
function bookPicker(books, draft) {
  return books.map((book, index) => `<div class="export-book-row" data-book-filter>
    <label><input type="checkbox" name="book" value="${esc(book.id)}"${draft.excluded.has(book.id) ? '' : ' checked'}>
      <span><strong>${esc(book.title)}</strong>${book.exportCreator ? `<small>${esc(book.exportCreator)}</small>` : ''}</span>
    </label>${draft.annualView === 'issue' ? `<div class="issue-row-order">
      <button type="button" data-issue-move="-1" data-id="${esc(book.id)}" aria-label="前移${esc(book.title)}" ${index === 0 ? 'disabled' : ''}>↑</button>
      <button type="button" data-issue-move="1" data-id="${esc(book.id)}" aria-label="后移${esc(book.title)}" ${index === books.length-1 ? 'disabled' : ''}>↓</button></div>` : ''}
  </div>`).join('') || '<p class="muted export-no-books">这个范围内没有收藏。可以切换年份或收藏类型。</p>';
}

function bindRankingBoard(element, move) {
  let pointer, marked, ghost, frame, picked, suppressClick;
  const announce = message => {
    const status = element.querySelector('[data-rank-message]');
    if (status) status.textContent = message;
  };
  function mark(target) {
    marked?.row.classList.remove('ranking-drop-active');
    marked?.card?.classList.remove('ranking-before', 'ranking-after');
    marked = target;
    marked?.row.classList.add('ranking-drop-active');
    marked?.card?.classList.add(marked.after ? 'ranking-after' : 'ranking-before');
  }
  function clearPointer() {
    const previous = pointer;
    pointer = null;
    if (previous?.grip.hasPointerCapture(previous.id)) previous.grip.releasePointerCapture(previous.id);
    previous?.grip.classList.remove('ranking-drag-source');
    mark(null);
    ghost?.remove();
    ghost = null;
    cancelAnimationFrame(frame);
  }
  function pick(grip) {
    picked?.classList.remove('ranking-picked');
    picked?.setAttribute('aria-pressed', 'false');
    picked = grip;
    picked?.classList.add('ranking-picked');
    picked?.setAttribute('aria-pressed', 'true');
  }
  const targetAt = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    const row = hit?.closest('[data-rank-drop]');
    if (!row || !element.contains(row)) return null;
    let card = hit.closest('[data-rank-card]');
    let box = card?.getBoundingClientRect();
    const grid = !card && hit.closest('.reading-book-grid');
    if (grid) {
      let distance = Infinity;
      for (const candidate of grid.children) {
        const bounds = candidate.getBoundingClientRect();
        const dx = Math.max(0, bounds.left - x, x - bounds.right);
        const dy = Math.max(0, bounds.top - y, y - bounds.bottom);
        const gap = dx * dx + dy * dy;
        if (gap >= distance) continue;
        distance = gap;
        card = candidate;
        box = bounds;
      }
    }
    if (!card) return { row };
    return { row, card, after: x >= box.left + box.width / 2 };
  };
  function animate() {
    if (!pointer || !ghost) return;
    if (!element.isConnected) { clearPointer(); return; }
    const { x, y } = pointer;
    const edge = 76;
    if (y < edge) window.scrollBy(0, -Math.min(20, (edge - y) / 3));
    else if (y > innerHeight - edge) window.scrollBy(0, Math.min(20, (y - innerHeight + edge) / 3));
    ghost.style.transform = `translate(${Math.min(x + 10, document.documentElement.clientWidth - 76)}px, ${y + 11}px)`;
    if (x !== pointer.hitX || y !== pointer.hitY || scrollY !== pointer.scroll) {
      Object.assign(pointer, { hitX: x, hitY: y, scroll: scrollY });
      const target = targetAt(x, y);
      if (target?.row !== marked?.row || target?.card !== marked?.card || target?.after !== marked?.after) mark(target);
    }
    frame = requestAnimationFrame(animate);
  }
  element.addEventListener('pointerdown', event => {
    const grip = event.target.closest('.ranking-grip');
    if (!grip || !event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    pointer = { id: event.pointerId, grip, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY };
    grip.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    Object.assign(pointer, { x: event.clientX, y: event.clientY });
    if (ghost || Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) < 6) return;
    pick(null);
    pointer.grip.classList.add('ranking-drag-source');
    ghost = document.createElement('span');
    ghost.className = 'ranking-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    const cover = pointer.grip.querySelector('img');
    if (cover?.naturalWidth) ghost.append(cover.cloneNode());
    else ghost.textContent = pointer.grip.closest('[data-rank-card]').querySelector('h3').textContent;
    document.body.append(ghost);
    animate();
  });
  element.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    const target = ghost && targetAt(event.clientX, event.clientY);
    const source = pointer.grip.closest('[data-rank-card]');
    suppressClick = Boolean(ghost);
    clearPointer();
    if (target) move(source.dataset.rankCard, target.row.dataset.rankDrop, target.card?.dataset.rankCard, target.after);
  });
  for (const eventName of ['pointercancel', 'lostpointercapture']) {
    element.addEventListener(eventName, event => {
      if (pointer?.id === event.pointerId) clearPointer();
    });
  }
  for (const eventName of ['dragstart', 'contextmenu']) {
    element.addEventListener(eventName, event => {
      if (event.target.closest('.ranking-grip')) event.preventDefault();
    });
  }
  element.addEventListener('click', event => {
    const grip = event.target.closest('.ranking-grip');
    const row = event.target.closest('.ranking-tier-target')?.closest('[data-rank-drop]') ??
      (!grip ? event.target.closest('.reading-boundary[data-rank-drop]') : null);
    if (!grip && !row) return;
    if (suppressClick && event.detail) { suppressClick = false; return; }
    const source = picked?.closest('[data-rank-card]');
    const card = grip?.closest('[data-rank-card]');
    if (source && (row || card !== source)) {
      const tier = row ?? card.closest('[data-rank-drop]');
      pick(null);
      if (!move(source.dataset.rankCard, tier.dataset.rankDrop, card?.dataset.rankCard)) announce('位置未变。');
    } else if (grip) {
      pick(picked === grip ? null : grip);
      announce(picked ? '已选中封面。点色带或分界线放下，或点另一张封面插到它前面。' : '已取消移动。');
    }
  });
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (pointer || picked)) {
      clearPointer();
      pick(null);
      announce('已取消移动。');
      return;
    }
    const grip = event.target.closest('.ranking-grip');
    if (!grip || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const card = grip.closest('[data-rank-card]');
    const row = card.closest('[data-rank-drop]');
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const tier = event.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
      if (tier) move(card.dataset.rankCard, tier.dataset.rankDrop);
    } else {
      const after = event.key === 'ArrowRight';
      const anchor = after ? card.nextElementSibling : card.previousElementSibling;
      if (anchor) move(card.dataset.rankCard, row.dataset.rankDrop, anchor.dataset.rankCard, after);
    }
  });
  return () => { clearPointer(); pick(null); };
}

export async function mountBookExport(element, state, { request, downloadFile, notify, currentYear, registry, scopes, statusLabels, entryScope, heading }) {
  const relations = await request('/api/library/relations?reading=1');
  if (!element.isConnected) return;
  const library = readingLibrary(state, relations, registry);
  const allScopes = [...scopes.values()].map(({ key, name }) => [key, key === ALL_SHELF ? '全部收藏' : name]);
  const stored = state.bookExportDraft ??= { scope: ALL_SHELF, drafts: new Map() };
  if (scopes.has(entryScope)) stored.scope = entryScope;
  if (!scopes.has(stored.scope)) stored.scope = ALL_SHELF;
  let session, draft, entries, years, groups, profile;
  const origin = location.origin;
  const scope = () => issueOrder(entries.filter(item => !draft.year || exportYears(item, draft.scope).includes(draft.year)), draft);
  const selected = () => scope().filter(book => !draft.excluded.has(book.id));
  const baselines=stored.baselines??=new WeakMap();
  const signature=payload=>JSON.stringify({...payload,annualPage:undefined,rankingView:undefined,annualView:undefined});
  const modeSnapshot=mode=>snapshotDraft(mode,issueOrder(itemsForExport(library,mode.scope).filter(item=>(!mode.year||exportYears(item,mode.scope).includes(mode.year))&&!mode.excluded.has(item.id)),mode),undefined);
  element.dataset.reloadGuard='';
  element.hasUnsavedChanges=()=>draftBusy||[...stored.drafts.values()].some(session=>Object.values(session.modes).some(mode=>baselines.has(mode)&&baselines.get(mode)!==signature(modeSnapshot(mode))));
  let downloading = false;
  let savedDrafts;
  let draftError = '';
  let draftBusy = false;
  let draftListOpen = false;
  let selectionOpen = false;
  let issueFormat = 'web', issueIndex = 0;
  let figureTarget = '', figureOpen = false;
  let appearanceOpen = false;
  let groupOpen = false;
  let posterOpen = false;
  let activePosterPart = 'heading';
  let posterGesture;
  const rankHistories=new WeakMap();
  function rankHistory() {
    if(!rankHistories.has(draft))rankHistories.set(draft,{past:[],future:[]});
    return rankHistories.get(draft);
  }
  const rankSnapshot=()=>({ranks:[...draft.ranks],order:[...draft.order].map(([tier,ids])=>[tier,[...ids]])});
  function updateRankHistory() {
    if(draft.template!=='ranking')return;
    const history=rankHistory();
    for(const [key,stack] of [['undo',history.past],['redo',history.future]]) {
      const button=element.querySelector('[data-rank-history="'+key+'"]');
      if(button)button.disabled=!stack.length || downloading;
    }
  }
  function changeScope(key) {
    stored.scope = key;
    entries = itemsForExport(library, key);
    if (!stored.drafts.has(key)) stored.drafts.set(key, initialDraft(entries, key, currentYear));
    session = stored.drafts.get(key);
    draft = session.modes[session.template];
    profile = exportProfile(key);
    years = [...new Set([currentYear, ...entries.flatMap(item => exportYears(item, key)),
      ...Object.values(session.modes).map(mode => mode.year)].filter(Boolean))].sort().reverse();
    const view = shelfControls(registry, key).groups.find(group => group.key === shelfSettings(state.shelfPreferences, key).group);
    groups = exportGroups(library, entries, view, statusLabels(key));
  }
  changeScope(stored.scope);
  const imageSettings = settings => ({ ...settings, links: false, image: true });
  const resizePreview = () => {
    if (!element.isConnected) { observer.disconnect(); return; }
    const preview = element.querySelector('[data-export-preview]');
    if (!preview?.classList.contains('export-phone')) return;
    preview.style.setProperty('--phone-scale', Math.min(1, preview.clientWidth / posterGeometry(draft.poster).cssWidth));
  };
  const observer = new ResizeObserver(resizePreview);
  const report = bindAnnualReport(element, notify);
  function paintDrafts() {
    if (!element.isConnected) return;
    const panel = element.querySelector('[data-export-draft-list]');
    if (!panel) return;
    const active = savedDrafts?.find(info => info.id === draft.savedId);
    const save = element.querySelector('[data-save-draft]');
    save.textContent = active ? '更新草稿' : '保存草稿';
    save.disabled = draftBusy || (!savedDrafts && !draftError);
    panel.innerHTML = `<div class="export-draft-heading"><strong>我的草稿</strong>
      ${active ? '<button class="button quiet" type="button" data-save-copy>另存新稿</button>' : ''}</div>
      ${draftError ? `<p role="status">${esc(draftError)}</p><button class="button quiet" data-reload-drafts>重试</button>` :
      !savedDrafts ? '<p role="status">正在读取草稿…</p>' : !savedDrafts.length ? '<p>保存后，可以在这里继续编辑。</p>' :
      `<ul>${savedDrafts.map(info => `<li>
        <button class="export-draft-open" type="button" data-open-draft="${esc(info.id)}"${!scopes.has(info.scope) ? ' disabled' : ''}>
          <strong>${esc(info.title)}</strong><small>${esc(scopes.get(info.scope)?.name ?? '原收藏类型不可用')} · ${info.template === 'annual' ? '刊物与报告' : '榜单'}${info.id === draft.savedId ? ' · 当前草稿' : ''}</small></button>
        <button class="button quiet" type="button" data-delete-draft="${esc(info.id)}" aria-label="删除草稿 ${esc(info.title)}">删除</button></li>`).join('')}</ul>`}`;
    if (draftBusy) for (const button of panel.querySelectorAll('button')) button.disabled = true;
  }

  async function loadDrafts() {
    draftError = '';
    try {
      ({ drafts: savedDrafts } = await request(draftPath));
    } catch (error) {
      draftError = error.message || '无法读取草稿。';
    }
    paintDrafts();
  }

  async function manageDraft(button) {
    if (draftBusy) return;
    if (button.hasAttribute('data-reload-drafts')) { await loadDrafts(); return; }
    const openId = button.dataset.openDraft;
    const deleteId = button.dataset.deleteDraft;
    const source = draft;
    const current = savedDrafts?.find(info => info.id === (openId || deleteId));
    if (openId && !window.confirm(`打开「${current.title}」并替换该模板当前的编排？`)) return;
    if (deleteId && !window.confirm(`删除草稿「${current.title}」？`)) return;
    draftBusy = true;
    paintDrafts();
    try {
      if (openId) {
        const { draft: saved } = await request(`${draftPath}/${openId}`);
        if (!element.isConnected || draft !== source) return;
        const entries = itemsForExport(library, saved.scope);
        const restored = restoreDraft(saved, initialDraft(entries, saved.scope, currentYear).modes[saved.template], entries);
        const target = stored.drafts.get(saved.scope) ?? initialDraft(entries, saved.scope, currentYear);
        target.template = restored.annualView === 'issue' ? 'issue' : saved.template;
        target.modes[target.template] = restored;
        stored.drafts.set(saved.scope, target);
        changeScope(saved.scope);
        draftListOpen = false;
        controls();
        element.querySelector('[data-save-draft]').focus();
        notify(`已打开草稿「${saved.title}」`);
      } else if (deleteId) {
        await request(`${draftPath}/${deleteId}`, 'DELETE');
        savedDrafts = savedDrafts.filter(info => info.id !== deleteId);
        for (const session of stored.drafts.values()) {
          for (const mode of Object.values(session.modes)) if (mode.savedId === deleteId) delete mode.savedId;
        }
        notify('已删除草稿');
      } else {
        const key = button.hasAttribute('data-save-copy') ? '' : source.savedId;
        const body = { title: source.title.trim() || reportTitle(source), scope: source.scope, template: source.template,
          payload: structuredClone(snapshotDraft(source, selected(), report.pageIndex())) };
        const { draft: saved } = await request(key ? `${draftPath}/${key}` : draftPath, key ? 'PUT' : 'POST', body);
        source.savedId = saved.id;
        baselines.set(source,signature(body.payload));
        savedDrafts = [saved, ...(savedDrafts ?? []).filter(info => info.id !== saved.id)];
        notify(`已保存草稿「${saved.title}」`);
      }
    } catch (error) {
      notify(error.message || '草稿操作失败，请重试。', true);
    } finally {
      draftBusy = false;
      paintDrafts();
    }
  }
  function annualContext(settings, items, assets) {
    const ids = new Map(items.map(item => [item.id, item]));
    return { items, assets, art: exportProfile(settings.scope).art, links: settings.links, origin,
      year: settings.year, title: reportTitle(settings), summary: settings.summary, palette: settings.palette,
      citations: [...library.byId.values()], writings: library.writings,
      groups: groups.map(group => ({ key: group.key, name: group.title, items: group.members.map(id => ids.get(id)).filter(Boolean) })),
    };
  }
  const resetBoard = bindRankingBoard(element, (id, tier, anchor, after) => {
    const before=rankSnapshot();
    if (!moveRankedItem(entries, draft, id, tier, anchor, after)) return false;
    const history=rankHistory();
    history.past.push(before);
    if(history.past.length>30)history.past.shift();
    history.future.length=0;
    updatePreview();
    const grip = element.querySelector(`[data-rank-card="${CSS.escape(id)}"] .ranking-grip`);
    grip?.focus({ preventScroll: true });
    grip?.scrollIntoView({ block: 'nearest' });
    const position = RANK_POSITIONS.find(({ id }) => id === tier);
    element.querySelector('[data-rank-message]').textContent = `「${library.byId.get(id).title}」已放到${position.name}${position.between ? '之间' : ''}。`;
    return true;
  });

  function observePreview() {
    observer.disconnect();
    observer.observe(element.querySelector('[data-export-preview]'));
    resizePreview();
  }

  function updatePosterPanel(phone) {
    const panel = element.querySelector('.export-poster-options');
    if (!panel) return;
    panel.hidden = !phone;
    if (!phone) return;
    const poster = draft.poster;
    panel.querySelector('[name="posterPreset"]').value = poster.preset;
    panel.querySelector('[name="posterWidth"]').value = poster.width;
    panel.querySelector('[name="posterHeight"]').value = poster.height;
    panel.querySelector('[name="posterCover"]').value = poster.coverScale;
    panel.querySelector('[data-poster-cover-size]').textContent = `${poster.coverScale}%`;
    panel.querySelector('[data-poster-pixels]').textContent = `${poster.width} × ${poster.height}`;
    panel.querySelector('[data-poster-boxes]').hidden = !poster.boxes;
    panel.querySelector('[data-poster-toggle]').textContent = poster.boxes ? '恢复自动布局' : '自定义组件';
    const regions = [...element.querySelectorAll('[data-poster-part]')];
    const status = panel.querySelector('[data-poster-status]');
    status.textContent = '';
    if (!poster.boxes) return;
    panel.querySelector('[name="posterPart"]').value = activePosterPart;
    for (const input of panel.querySelectorAll('[data-poster-field]')) input.value = poster.boxes[activePosterPart][input.dataset.posterField];
    const outline = element.querySelector('.export-poster-outline');
    const activeBox = poster.boxes[activePosterPart];
    if (outline) {
      Object.assign(outline.style, { left: `${activeBox.x}%`, top: `${activeBox.y}%`, width: `${activeBox.width}%`, height: `${activeBox.height}%` });
      outline.querySelector('[data-poster-transform="move"]').textContent = POSTER_PARTS[activePosterPart];
    }
    const boxes = Object.values(poster.boxes);
    if (boxes.some((a, i) => boxes.slice(i + 1).some(b =>
      a.x < b.x + b.width - .05 && b.x < a.x + a.width - .05 &&
      a.y < b.y + b.height - .05 && b.y < a.y + a.height - .05))) status.textContent = '组件有重叠，可调整位置或尺寸。';
    else if ([...regions, ...element.querySelectorAll('.export-phone-page :is(.reading-tier, .reading-boundary)')]
      .some(block => block.scrollHeight > block.clientHeight + 1 || block.scrollWidth > block.clientWidth + 1)) status.textContent = '有内容超出组件范围，可把相应组件调大。';
  }

  function capturePosterBoxes() {
    const article = element.querySelector('.export-phone-page .reading-export');
    const canvas = article.getBoundingClientRect();
    return Object.fromEntries([...article.querySelectorAll('[data-poster-part]')].map(part => {
      const box = part.getBoundingClientRect();
      return [part.dataset.posterPart, { x: percent(100 * (box.x - canvas.x) / canvas.width), y: percent(100 * (box.y - canvas.y) / canvas.height),
        width: percent(100 * box.width / canvas.width), height: percent(100 * box.height / canvas.height) }];
    }));
  }

  function figureEditor(books) {
    const host = element.querySelector('[data-issue-figure-editor]');
    if (!host) return;
    if (!books.some(item => item.id === figureTarget)) figureTarget = '';
    const figure = draft.issueFigures[figureTarget] || {};
    const builtin = Object.entries(ANNUAL_ART).filter(([key]) => key !== 'auto').map(([key,[label]]) => [key,label]);
    const choices = figureTarget ? [['item','使用条目封面'],['none','无配图'],...builtin] : [['auto','跟随收藏类型'],...builtin];
    if (figureTarget ? figure.data : draft.issueCover) choices.push(['upload','已上传图片']);
    host.innerHTML = `<label>编辑位置<select name="issueFigureTarget">${options([['','整刊封面'],...books.map(item => [item.id,item.title])],figureTarget)}</select></label>
      <label>图像<select name="issueFigureKind">${options(choices,figureTarget ? figure.kind || 'item' : draft.issueArt)}</select></label>
      <label>上传本地图片<input name="issuePhoto" type="file" accept="image/png,image/jpeg,image/webp"></label>
      ${figureTarget ? `<label>图注<input name="issueCaption" maxlength="120" value="${esc(figure.caption || '')}" placeholder="可填写说明或摄影署名"></label>` : ''}`;
  }

  function controls() {
    resetBoard();
    const candidates = scope();
    const available = new Set(candidates.map(item => item.id));
    const groupChoices = groups.map(group => ({ ...group, count: group.members.filter(id => available.has(id)).length })).filter(group => group.count);
    const ranking = draft.template === 'ranking';
    const annualSlides = !ranking && draft.annualView === 'slides';
    const issue = draft.annualView === 'issue';
    const templates = { issue: '专题选刊', annual: profile.title, ranking: EXPORT_TEMPLATES.ranking };
    const groupModes = { ...(draft.imported.size ? { imported: '已导入分组' } : {}), shelf: '收藏分组', month: profile.month, tag: '收藏标签' };
    const formats = `<details class="action-fold export-formats"><summary>导出作品</summary><div class="fold-content">
      <button class="button ${ranking || annualSlides ? 'secondary' : 'primary'}" type="button" data-download="html">下载阅读网页 · HTML</button>
        ${annualSlides ? '<button class="button secondary" type="button" data-download="pptx">可编辑演示文稿 · PPTX</button>' : ''}
      ${ranking ? '<button class="button primary" type="button" data-download="png">下载 PNG <span aria-hidden="true">↓</span></button>' : ''}
      ${annualSlides || issue ? '<button class="button secondary" type="button" data-download="moments">朋友圈 · 当前页 1080²</button><button class="button secondary" type="button" data-download="xhs">小红书 · 1080 × 1440</button><button class="button primary" type="button" data-download="story">手机竖版 · 1080 × 1920</button>' : ''}
      <div class="export-data-option"><button class="button quiet" type="button" data-download="json">下载 Agent 数据</button><small>含所选收藏及关联正文，可能包含私人笔记</small></div>
    </div></details>`;
    element.innerHTML = `${heading(formats)}<div class="export-toolbar">
      <div class="export-templates" role="group" aria-label="展示模板">
      ${Object.entries(templates).map(([id, name]) => `<button type="button" data-template="${id}" aria-pressed="${session.template === id}">${name}</button>`).join('')}</div>
      <div class="export-downloads">
        <button class="button secondary" type="button" data-save-draft>保存草稿</button>
        <details class="export-drafts"${draftListOpen ? ' open' : ''}><summary class="button quiet">我的草稿</summary>
          <div class="export-draft-panel" data-export-draft-list></div></details>
        <button class="button quiet export-jump" type="button" data-jump-preview>查看预览</button>
      </div>
    </div>
    <div class="export-workbench">
      <div class="export-controls">
        <div class="export-control-head"><h2>选择素材</h2><span data-export-count role="status" aria-live="polite"></span></div>
        <label>收藏类型<select name="exportScope">${options(allScopes, draft.scope)}</select></label>
        <label>年份 · 按${profile.date}<select name="exportYear">${options([['', '全部年份'], ...years.map(year => [year, `${year} 年`])], draft.year)}</select></label>
        <details class="export-item-picker export-book-picker"${selectionOpen ? ' open' : ''}><summary>${issue ? '选择条目与篇序' : '选择收录条目'}</summary>
          <label class="export-book-search"><span>筛选条目</span><input name="exportFilter" type="search" placeholder="标题或创作者"></label>
          <div class="export-book-bulk"><button class="button quiet" type="button" data-selection="all">全选</button><button class="button quiet" type="button" data-selection="none">清空</button></div>
          <div class="export-books">${bookPicker(candidates, draft)}</div>
        </details>
        <details class="export-group-picker export-book-picker"${groupOpen ? ' open' : ''}><summary>导入分组${draft.imported.size ? ` · ${draft.imported.size} 组已导入` : ''}</summary>
          ${groupChoices.length ? `<div class="export-books export-group-list">${groupChoices.map(group => `<label class="export-group-choice">
            <input type="checkbox" name="exportGroup" value="${esc(group.key)}"${draft.imported.has(group.key) ? ' checked' : ''}>
            <span>${esc(group.title)} <small>${{ saved: '收藏分组', tag: '标签', view: '收藏页分组' }[group.kind]} · ${group.count} ${profile.unit}</small></span></label>`).join('')}</div>
            <div class="export-group-actions"><button type="button" class="button secondary" data-import-group="replace">仅选这些组</button>
            <button type="button" class="button quiet" data-import-group="add">加入已选</button></div>` : '<p class="export-help export-group-list">当前范围没有可导入的分组或标签。</p>'}
        </details>
        <h2 class="export-design-heading">作品设置</h2><label>${issue ? '刊名' : '标题'}<input name="reportTitle" maxlength="70" value="${esc(draft.title)}" placeholder="${templates[session.template]}"></label>
        ${!ranking && !annualSlides && !issue ? `<label>分组编排<select name="grouping">${options(Object.entries(groupModes), draft.grouping)}</select></label>
        <label>重点推荐<select name="highlight"></select></label>` : ''}
        <label>${issue ? '卷首语' : profile.unit === '本' ? '阅读手记' : '手记'}<textarea name="reportSummary" rows="4" maxlength="4000" placeholder="记下想分享的话…">${esc(draft.summary)}</textarea></label>
        ${issue ? `<details class="export-book-picker issue-settings" data-issue-figures ${figureOpen ? 'open' : ''}><summary>封面与内页配图</summary><div data-issue-figure-editor></div></details>
        <label class="export-link-toggle"><input name="issueNotes" type="checkbox" ${draft.issueNotes ? 'checked' : ''}>收录正文与私人笔记（网页全文，图片节选）</label>` : ''}
        <details class="export-book-picker" data-export-appearance ${appearanceOpen ? 'open' : ''}><summary>${issue ? '排版、字体与配色' : '配色与链接'}</summary>
        ${issue ? `<div class="issue-type-controls">
          <label>网页正文栏数<select name="issueColumns" data-issue-style="columns">${options([['one','单栏'],['two','双栏']],draft.issueDesign.columns)}</select></label>
          ${[['heading','标题字体',ISSUE_FONTS],['body','正文字体',ISSUE_FONTS],['headingSize','标题字号',ISSUE_SIZES],['size','正文字号',ISSUE_SIZES]].map(([key,label,values]) => `<label>${label}<select data-issue-style="${key}">${options(Object.entries(values),draft.issueDesign[key])}</select></label>`).join('')}
          <label>内页文字颜色<input type="color" name="issueInk" value="${draft.issueDesign.ink || ({plum:'#4b2533',dusk:'#203a51'})[draft.palette] || '#193e38'}"></label>
          <button type="button" class="button quiet" data-issue-auto-ink>文字颜色跟随配色</button></div>` : ''}
        <label>配色<select name="palette">${options(Object.entries(EXPORT_PALETTES), draft.palette)}</select></label>
${!issue ? `<div class="export-citation"><select name="citation" aria-label="选择要引用的收藏">
          ${option('', '选择要引用的收藏', '')}
          ${[...library.byId.values()].map(item => option(item.id, `${item.title} · ${item.category}`, '')).join('')}
        </select><button class="button secondary" type="button" data-insert-link disabled>插入链接</button></div>` : ''}
        <label class="export-link-toggle"><input type="checkbox" name="exportLinks"${draft.links ? ' checked' : ''}>${issue ? '在网页保留来源链接' : '在网页保留收藏与正文链接'}</label>
        </details>
        
      </div>
      <section class="export-preview" tabindex="-1" aria-label="实时预览">
        <div class="export-preview-bar"><span>实时预览</span>
          ${issue ? `<label>版面预览 <select name="issueFormat">${options([['web','阅读网页'],['story','手机竖版 · 单栏 9∶16'],['xhs','小红书 · 单栏 3∶4'],['moments','朋友圈摘读 · 单栏方形']],issueFormat)}</select></label>` : ranking ? `<div class="export-preview-modes" role="group" aria-label="预览视图">
            <button type="button" data-preview-mode="edit" aria-pressed="${draft.rankingView === 'edit'}">编辑榜单</button>
            <button type="button" data-preview-mode="web" aria-pressed="${draft.rankingView === 'web'}">网页</button>
            <button type="button" data-preview-mode="phone" aria-pressed="${draft.rankingView === 'phone'}">手机单页</button>
          </div>` : `<div class="export-preview-modes" role="group" aria-label="年度报告版式">
            <button type="button" data-report-view="slides" aria-pressed="${annualSlides}">组件报告</button>
            <button type="button" data-report-view="almanac" aria-pressed="${!annualSlides}">自动年鉴</button>
          </div>`}${ranking ? '<div class="ranking-history"><button type="button" class="button quiet" data-rank-history="undo">撤销移动</button><button type="button" class="button quiet" data-rank-history="redo">重做</button></div>' : ''}</div>
        <p class="export-image-hint" hidden>全部入选条目会完整导出，封面随数量与画幅自动缩放。</p>
        <p class="export-ranking-hint export-image-hint" hidden>拖动封面换档、调整顺序，或放到两档间的横线上。也可以点封面，再点目标位置。</p>
        <p class="export-ranking-status" data-rank-message role="status"></p>
        ${ranking ? `<details class="export-poster-options"${posterOpen ? ' open' : ''} hidden>
          <summary>画幅与组件 <span data-poster-pixels></span></summary>
          <div class="export-poster-fields">
            <label>画幅<select name="posterPreset">${options([...Object.entries(POSTER_SIZES).map(([id, size]) => [id, size.label]), ['custom', '自定义尺寸']], draft.poster.preset)}</select></label>
            <label>宽度（像素）<input name="posterWidth" type="number" min="320" max="3840" step="1"></label>
            <label>高度（像素）<input name="posterHeight" type="number" min="320" max="3840" step="1"></label>
            <label class="export-poster-cover">封面大小 <output data-poster-cover-size></output><input name="posterCover" type="range" min="60" max="140" step="5"></label>
          </div>
          <button class="button secondary" type="button" data-poster-toggle>自定义组件</button>
          <div class="export-poster-fields export-poster-boxes" data-poster-boxes hidden>
            <label>组件<select name="posterPart">${options(Object.entries(POSTER_PARTS), activePosterPart)}</select></label>
            ${Object.entries(dimensions).map(([field, label]) => `<label>${label}（%）<input type="number" min="0" max="100" step=".01" data-poster-field="${field}"></label>`).join('')}
          </div>
          <p class="export-poster-status" data-poster-status role="status"></p>
        </details>` : ''}
        <div data-export-preview></div>
      </section>
    </div>`;
    element.querySelector('[data-issue-figures]')?.addEventListener('toggle', event => { figureOpen = event.target.open; });
    figureEditor(selected());
    element.querySelector('[data-export-appearance]').addEventListener('toggle', event => { appearanceOpen = event.target.open; });
    element.querySelector('.export-item-picker').addEventListener('toggle', event => { selectionOpen = event.target.open; });
    element.querySelector('.export-group-picker').addEventListener('toggle', event => { groupOpen = event.target.open; });
    element.querySelector('.export-poster-options')?.addEventListener('toggle', event => { posterOpen = event.target.open; });
    element.querySelector('.export-drafts').addEventListener('toggle', event => { draftListOpen = event.target.open; });
    paintDrafts();
    updateGroupButtons();
    updatePreview();
    if(!baselines.has(draft))baselines.set(draft,signature(modeSnapshot(draft)));
    observePreview();
  }

  const checkedGroups = () => new Set([...element.querySelectorAll('[name="exportGroup"]:checked')].map(input => input.value));
  function updateGroupButtons() {
    const any = checkedGroups().size;
    for (const button of element.querySelectorAll('[data-import-group]')) button.disabled = !any;
  }

  function updatePreview() {
    posterGesture = null;
    resetBoard();
    const books = selected();
    const highlight = element.querySelector('[name="highlight"]');
    if (highlight) {
      const next = options([['', '无'], ...books.map(book => [book.id, book.title])], draft.highlight);
      if (highlight.innerHTML !== next) {
        highlight.innerHTML = next;
        highlight.value = books.some(book => book.id === draft.highlight) ? draft.highlight : '';
      }
    }
    element.querySelector('[data-export-count]').textContent = `已选 ${books.length} / ${scope().length} ${profile.unit}`;
    const annualSlides = draft.template === 'annual' && draft.annualView === 'slides';
    for (const button of element.querySelectorAll('[data-download]')) button.disabled = downloading || (!books.length && !annualSlides);
    updateRankHistory();
    const phone = draft.template === 'ranking' && draft.rankingView === 'phone';
    const editing = draft.template === 'ranking' && draft.rankingView === 'edit';
    const preview = element.querySelector('[data-export-preview]');
    preview.classList.toggle('export-phone', phone);
    if (draft.annualView === 'issue') {
      issueIndex = Math.min(issueIndex, books.length);
      const art = issueCoverPath(draft, profile.art);
      preview.innerHTML = !books.length ? '<p class="issue-empty">当前没有入选条目。请调整收藏范围、年份或勾选条目。</p>' : issueFormat === 'web' ? issueWebsite(books, draft, art) :
        `<label class="issue-page-pick">预览页 <select name="issuePage">${options([['0','封面'], ...books.map((book,i) => [String(i+1), book.title])],String(issueIndex))}</select></label><div class="issue-proof">${issuePage(books,issueIndex,draft,{art,format:issueFormat})}</div>`;
      const proof = preview.querySelector('.issue-print');
      if (proof) {
        fitIssuePrint(proof);
        document.fonts.ready.then(() => { if (proof.isConnected) fitIssuePrint(proof); });
      }
      return;
    }
    if (annualSlides) {
      const assets = assetSources(books, profile.art);
      for (const [, path] of Object.values(ANNUAL_ART)) if (path) assets.set(path, path);
      preview.innerHTML = '<div data-annual-composer></div>';
      report.mount(preview.firstElementChild, draft, annualContext(draft, books, assets));
      for (const button of element.querySelectorAll('[data-annual-composer] [data-download]')) button.disabled = downloading;
      return;
    }
    const presentation = phone ? imageSettings(draft) : editing ? { ...draft, editing: true, links: false } : draft;
    const markup = renderBookExport(library, books, presentation, origin, assetSources(books, draft.template === 'annual' && profile.art));
    preview.innerHTML = phone ? `<div class="export-phone-page" style="--phone-width:${posterGeometry(draft.poster).cssWidth}px">${markup}
      ${draft.poster.boxes ? `<div class="export-poster-outline">
        <button class="export-poster-move" type="button" data-poster-transform="move" aria-label="拖动组件"></button>
        <button class="export-poster-resize" type="button" data-poster-transform="resize" aria-label="拖动调整尺寸"></button>
      </div>` : ''}</div>` : markup;
    const imageHint=element.querySelector('.export-image-hint');
    imageHint.hidden = !phone;
    if(phone) {
      const crowded=[...preview.querySelectorAll('.reading-jacket')].some(cover=>cover.getBoundingClientRect().height<22);
      imageHint.textContent=crowded ? '全部封面均已排入，部分封面较小。可选更高画幅或调节封面大小。' : '全部入选条目已排入单页，封面随数量与画幅自动缩放。';
    }
    element.querySelector('.export-ranking-hint').hidden = !editing;
    element.querySelector('[data-rank-message]').textContent = '';
    for (const button of element.querySelectorAll('[data-preview-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.previewMode === draft.rankingView));
    }
    resizePreview();
    updatePosterPanel(phone);
  }

  element.addEventListener('pointerdown', event => {
    const handle = event.target.closest('[data-poster-transform]');
    if (!handle || !event.isPrimary || event.button !== 0) return;
    const page = handle.closest('.export-phone-page').getBoundingClientRect();
    posterGesture = { id: event.pointerId, part: activePosterPart, mode: handle.dataset.posterTransform,
      width: page.width, height: page.height, x: event.clientX, y: event.clientY, start: { ...draft.poster.boxes[activePosterPart] } };
    handle.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove', event => {
    if (posterGesture?.id !== event.pointerId) return;
    const { start, width, height, part, mode } = posterGesture;
    const deltaX = (event.clientX - posterGesture.x) * 100 / width;
    const deltaY = (event.clientY - posterGesture.y) * 100 / height;
    const box = draft.poster.boxes[part];
    if (mode === 'move') {
      box.x = percent(clamp(start.x + deltaX, 0, 100 - start.width));
      box.y = percent(clamp(start.y + deltaY, 0, 100 - start.height));
    } else {
      box.width = percent(clamp(start.width + deltaX, 1, 100 - start.x));
      box.height = percent(clamp(start.height + deltaY, 1, 100 - start.y));
    }
    const region = element.querySelector(`[data-poster-part="${part}"]`);
    for (const [key, field] of Object.entries({ x: 'x', y: 'y', width: 'w', height: 'h' })) region.style.setProperty(`--poster-${field}`, `${box[key]}%`);
    updatePosterPanel(true);
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    element.addEventListener(eventName, event => {
      if (posterGesture?.id === event.pointerId) posterGesture = null;
    });
  }

  element.addEventListener('input', ({ target }) => {
    if (target.name === 'posterCover') {
      draft.poster.coverScale = Number(target.value);
      updatePreview();
      return;
    }
    if (target.name === 'issueCaption') {
      const figure = draft.issueFigures[figureTarget] ??= {kind:'item'};
      figure.caption = target.value;
    } else if (target.name === 'issueInk') draft.issueDesign.ink = target.value;
    else if (target.name === 'reportTitle') draft.title = target.value;
    else if (target.name === 'reportSummary') draft.summary = target.value;
    else if (target.name === 'exportFilter') {
      const query = target.value.trim().toLocaleLowerCase();
      for (const row of element.querySelectorAll('[data-book-filter]')) row.hidden = !row.querySelector('label').textContent.toLocaleLowerCase().includes(query);
      return;
    } else return;
    updatePreview();
  });

  element.addEventListener('error', ({ target }) => {
    if (target.matches?.('[data-export-preview] .reading-jacket img')) target.remove();
  }, true);

  element.addEventListener('change', async ({ target }) => {
    if (target.dataset.issueStyle) { draft.issueDesign[target.dataset.issueStyle] = target.value; updatePreview(); return; }
    if (target.name === 'issueFigureTarget') { figureTarget = target.value; figureEditor(selected()); element.querySelector('[name=issueFigureTarget]').focus({preventScroll:true}); return; }
    if (target.name === 'issueFigureKind') {
      if (!figureTarget) draft.issueArt = target.value;
      else (draft.issueFigures[figureTarget] ??= {}).kind = target.value;
      updatePreview(); return;
    }
    if (target.name === 'issuePhoto') {
      const file = target.files?.[0], owner = draft, key = figureTarget;
      if (!file) return;
      target.disabled = true;
      try {
        const data = await issuePhoto(file);
        if (key) Object.assign(owner.issueFigures[key] ??= {}, {kind:'upload', data});
        else { owner.issueCover = data; owner.issueArt = 'upload'; }
        if (owner === draft) { figureEditor(selected()); updatePreview(); }
      } catch (error) { notify(error.message || '图片读取失败。'); }
      finally { target.disabled = false; target.value = ''; }
      return;
    }
    if (target.name === 'issueFormat') { issueFormat = target.value; updatePreview(); return; }
    if (target.name === 'issuePage') { issueIndex = Number(target.value); updatePreview(); element.querySelector('[name="issuePage"]')?.focus({ preventScroll:true }); return; }
    if (target.name === 'issueNotes') { draft.issueNotes = target.checked; updatePreview(); return; }
    if (target.name === 'posterPreset') {
      const selectedSize = POSTER_SIZES[target.value];
      draft.poster.preset = target.value;
      if (selectedSize) Object.assign(draft.poster, { width: selectedSize.width, height: selectedSize.height });
      updatePreview();
      if (!selectedSize) element.querySelector('[name="posterWidth"]').focus();
      return;
    }
    if (target.name === 'posterWidth' || target.name === 'posterHeight') {
      const prop = target.name === 'posterWidth' ? 'width' : 'height';
      draft.poster[prop] = clamp(Math.round(target.valueAsNumber || draft.poster[prop]), 320, 3840);
      draft.poster.preset = 'custom';
      updatePreview();
      return;
    }
    if (target.name === 'posterPart') {
      activePosterPart = target.value;
      updatePosterPanel(true);
      return;
    }
    if (target.dataset.posterField) {
      const box = draft.poster.boxes[activePosterPart];
      const field = target.dataset.posterField;
      const axis = field === 'width' || field === 'x' ? 'x' : 'y';
      const size = axis === 'x' ? 'width' : 'height';
      const max = 100 - box[field === axis ? size : axis];
      const value = Number.isFinite(target.valueAsNumber) ? target.valueAsNumber : box[field];
      box[field] = percent(clamp(value, field === axis ? 0 : 1, max));
      updatePreview();
      return;
    }
    if (target.name === 'exportScope') {
      const chosen = session.template;
      changeScope(target.value);
      session.template = chosen;
      draft = session.modes[chosen];
      controls();
      element.querySelector('[name="exportScope"]').focus();
      return;
    }
    if (target.name === 'exportGroup') {
      updateGroupButtons();
      return;
    }
    if (target.name === 'exportYear') {
      draft.year = target.value;
      controls();
      element.querySelector('[name="exportYear"]').focus();
      return;
    }
    if (target.name === 'citation') {
      element.querySelector('[data-insert-link]').disabled = !target.value;
      return;
    }
    if (target.name === 'book') {
      if (target.checked) draft.excluded.delete(target.value);
      else draft.excluded.add(target.value);
      if (draft.annualView === 'issue') figureEditor(selected());
    } else if (target.name === 'exportLinks') draft.links = target.checked;
    else if (['palette', 'grouping', 'highlight'].includes(target.name)) draft[target.name] = target.value;
    else return;
    if (target.name === 'palette' && draft.annualView === 'issue' && !draft.issueDesign.ink) {
      element.querySelector('[name=issueInk]').value = ({plum:'#4b2533',dusk:'#203a51'})[draft.palette] || '#193e38';
    }
    updatePreview();
  });

  element.addEventListener('click', async event => {
    if (draft.poster?.boxes && draft.rankingView === 'phone' && element.querySelector('.export-poster-options')?.open) {
      const part = event.target.closest('[data-poster-part]');
      if (part) {
        activePosterPart = part.dataset.posterPart;
        updatePosterPanel(true);
        return;
      }
    }
    const button = event.target.closest('button');
    if (!button) return;
    if (button.matches('[data-save-draft], [data-save-copy], [data-open-draft], [data-delete-draft], [data-reload-drafts]')) {
      await manageDraft(button);
      return;
    }
    if(button.dataset.rankHistory) {
      const history=rankHistory();
      const back=button.dataset.rankHistory==='undo';
      const from=back?history.past:history.future, to=back?history.future:history.past;
      const saved=from.pop();
      if(!saved)return;
      to.push(rankSnapshot());
      draft.ranks=new Map(saved.ranks);draft.order=new Map(saved.order);
      updatePreview();
      element.querySelector('[data-rank-message]').textContent=back?'已撤销上一次移动。':'已重做移动。';
      return;
    }
    if (button.hasAttribute('data-issue-auto-ink')) {
      draft.issueDesign.ink = '';
      element.querySelector('[name=issueInk]').value = ({plum:'#4b2533',dusk:'#203a51'})[draft.palette] || '#193e38';
      updatePreview(); return;
    }
    if (button.dataset.issueMove) {
      const ids = issueOrder(entries, draft).map(item => item.id);
      const visible = scope().map(item => item.id);
      const other = visible[visible.indexOf(button.dataset.id) + Number(button.dataset.issueMove)];
      if (!other) return;
      const index = ids.indexOf(button.dataset.id), next = ids.indexOf(other);
      [ids[index], ids[next]] = [ids[next], ids[index]];
      draft.order.set('issue', ids);
      const filter = element.querySelector('[name="exportFilter"]').value;
      selectionOpen = true;
      controls();
      const search = element.querySelector('[name="exportFilter"]');
      search.value = filter; search.dispatchEvent(new Event('input',{bubbles:true}));
      element.querySelector(`[name="book"][value="${CSS.escape(button.dataset.id)}"]`)?.focus({preventScroll:true});
      return;
    }
    if (button.dataset.reportView) {
      draft.annualView = button.dataset.reportView;
      controls();
      return;
    }
    if (button.hasAttribute('data-poster-toggle')) {
      draft.poster.boxes = draft.poster.boxes ? null : capturePosterBoxes();
      updatePreview();
      return;
    }
    if (button.hasAttribute('data-jump-preview')) {
      const preview = element.querySelector('.export-preview');
      preview.focus({ preventScroll: true });
      preview.scrollIntoView({ block: 'start' });
      return;
    }
    if (button.dataset.template) {
      if (session.template === button.dataset.template) return;
      session.template = button.dataset.template;
      draft = session.modes[session.template];
      controls();
      element.querySelector(`[data-template="${session.template}"]`).focus();
      return;
    }
    if (button.dataset.previewMode) {
      draft.rankingView = button.dataset.previewMode;
      updatePreview();
      return;
    }
    if (button.dataset.importGroup) {
      const keys = checkedGroups();
      const chosen = groups.filter(group => keys.has(group.key));
      const ids = new Set(chosen.flatMap(group => group.members));
      const replace = button.dataset.importGroup === 'replace';
      if (replace) draft.imported.clear();
      chosen.forEach(group => draft.imported.set(group.key, group));
      for (const item of scope()) {
        if (ids.has(item.id)) draft.excluded.delete(item.id);
        else if (replace) draft.excluded.add(item.id);
      }
      if (draft.template === 'annual') draft.grouping = 'imported';
      controls();
      element.querySelector('.export-group-picker summary').focus();
      notify(`已导入 ${chosen.length} 组，当前已选 ${selected().length} ${profile.unit}`);
      return;
    }
    if (button.dataset.selection) {
      for (const input of element.querySelectorAll('[name="book"]')) {
        if (input.closest('[hidden]')) continue;
        input.checked = button.dataset.selection === 'all';
        if (input.checked) draft.excluded.delete(input.value);
        else draft.excluded.add(input.value);
      }
      if (draft.annualView === 'issue') figureEditor(selected());
      updatePreview();
      return;
    }
    if (button.hasAttribute('data-insert-link')) {
      const item = library.byId.get(element.querySelector('[name="citation"]').value);
      const summary = element.querySelector('[name="reportSummary"]');
      if (!item) return;
      const link = ' ' + makeDocumentLink(item.title, `/items/${item.id}`);
      const remaining = summary.maxLength - summary.value.length + summary.selectionEnd - summary.selectionStart;
      if (link.length > remaining) { notify('手记最多 4,000 字符', true); return; }
      summary.setRangeText(link, summary.selectionStart, summary.selectionEnd, 'end');
      draft.summary = summary.value;
      summary.focus();
      updatePreview();
      return;
    }
    if (!button.dataset.download || downloading) return;
    if (button.dataset.download === 'annual-spec') {
      downloadFile(ANNUAL_SPEC, '留藏-年度报告组件规范-v1.md', 'text/markdown;charset=utf-8');
      return;
    }
    if (button.dataset.download === 'annual-draft') {
      downloadFile(JSON.stringify(annualEnvelope(draft.annualDeck), null, 2), '留藏-年度报告布局.json', 'application/json');
      return;
    }
    const books = selected();
    const annualSlides = draft.template === 'annual' && draft.annualView === 'slides';
    if (!books.length && !annualSlides) return;
    const settings = { ...draft, ranks: new Map(draft.ranks), order: new Map(draft.order), imported: new Map(draft.imported),
      issueDesign: structuredClone(draft.issueDesign), issueFigures: structuredClone(draft.issueFigures), poster: structuredClone(draft.poster), annualDeck: structuredClone(draft.annualDeck) };
    const kind = button.dataset.download;
    const pageId = annualSlides ? report.pageId() : '';
    const slideFormat = annualSlides ? report.pageIndex().format : '';
    const issuePageIndex = issueIndex;
    const name = `留藏-${settings.year || '全部年份'}-${reportTitle(settings).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 70)}`;
    downloading = true;
    updatePreview();
    const label = button.textContent;
    button.textContent = '正在打包…';
    try {
      if (kind === 'json') {
        const data = bookData(library, books, settings, origin);
        const sources = assetSources(data.items, false);
        const context = annualSlides ? annualContext(settings, books, new Map()) : null;
        const art = context ? annualAssetPaths(settings.annualDeck.pages, context) : new Map();
        for (const path of art.keys()) sources.set(path, path);
        const assets = await portableAssets(sources);
        if (!element.isConnected) return;
        for (const item of data.items) {
          if (!item.cover) continue;
          item.coverUrl = new URL(item.cover, origin).href;
          item.cover = assets.get(item.cover) || item.coverUrl;
        }
        if (settings.annualView === 'issue') {
          const cover = issueCoverPath(settings, exportProfile(settings.scope).art);
          const figures = books.map(item => ({id:item.id, ...issueFigure(item,settings)}));
          const paths = new Map([cover,...figures.map(figure => figure.url)].filter(url => url && !url.startsWith('data:') && !assets.has(url)).map(url => [url,url]));
          const media = await portableAssets(paths);
          const portable = url => assets.get(url) || media.get(url) || (url ? new URL(url,origin).href : '');
          data.presentation.issue = { design:settings.issueDesign, cover:portable(cover), notes:settings.issueNotes,
            pages:figures.map(({id,url,caption,fit}) => ({id, image:portable(url), caption, fit})) };
        }
        if (context) {
          const itemCovers = new Set(books.map(item => item.cover));
          data.annualReport = { ...annualEnvelope(settings.annualDeck),
            groups: context.groups.map(group => ({ key: group.key, name: group.name, items: group.items.map(item => item.id) })),
            resources: Object.fromEntries([...art.keys()].filter(path => !itemCovers.has(path) && assets.has(path)).map(path => [path, assets.get(path)])),
          };
        }
        downloadFile(JSON.stringify(data, null, 2), `${name}-数据.json`, 'application/json');
        notify(assets.size < sources.size ? '已下载数据，部分封面保留为原链接' : '已下载 Agent 数据');
      } else if (settings.annualView === 'issue') {
        const path = issueCoverPath(settings, exportProfile(settings.scope).art);
        const sources = new Map();
        for (const url of [path, ...books.map(item => issueFigure(item, settings).url)]) {
          if (url && !url.startsWith('data:')) sources.set(url,url);
        }
        const assets = await portableAssets(sources);
        const art = path?.startsWith('data:') ? path : assets.get(path) || '';
        if (kind === 'html') {
          const response = await fetch('/book-export.css');
          if (!response.ok) throw new Error('读取选刊样式失败，请重试。');
          let css = await response.text();
          const font = await fetch(folioFont);
          if (font.ok) css += `@font-face{font-family:'Liucang Folio';font-weight:600;src:url('${await blobDataUrl(await font.blob())}') format('woff2')}`;
          downloadFile(standaloneBookExport(issueWebsite(books, settings, art, assets), reportTitle(settings), css), `${name}.html`, 'text/html;charset=utf-8');
        } else {
          const { rankingImage } = await import('./ranking-image.js');
          const pages = kind === 'moments' ? [Math.min(issuePageIndex, books.length)] : Array.from({ length: books.length + 1 }, (_, i) => i);
          const files = [];
          for (const [i,index] of pages.entries()) {
            if (!element.isConnected) return;
            button.textContent = `生成 ${i + 1} / ${pages.length}…`;
            const {blob} = await rankingImage(issuePage(books,index,settings,{art,format:kind,assets}), ANNUAL_FORMATS[kind]);
            files.push({name:`${String(index+1).padStart(2,'0')}.png`,blob});
          }
          if (kind === 'moments') downloadFile(files[0].blob, `${name}-朋友圈.png`, 'image/png');
          else downloadFile(await annualZip(files), `${name}-${kind === 'story' ? '手机竖版' : '小红书'}.zip`, 'application/zip');
        }
        notify('专题选刊已导出');
      } else if (annualSlides) {
        const deck = settings.annualDeck;
        const context = annualContext(settings, books, new Map());
        const pages = kind === 'moments' ? [deck.pages.find(page => page.id === pageId) ?? deck.pages[0]] : deck.pages;
        const paths = annualAssetPaths(pages, context);
        const format = ANNUAL_FORMATS[kind];
        const assets = await portableAssets(paths);
        if (!element.isConnected) return;
        context.assets = assets;
        const missing=[...paths.keys()].filter(path=>!assets.has(path)).length;
        const assetNotice=missing ? '，'+missing+' 张图片无法读取，已保留文字信息' : '';
        if (kind === 'pptx') {
          const { annualPowerPoint } = await import('./annual-pptx.js');
          const result = await annualPowerPoint(deck, context, slideFormat, (page, total) => {
            button.textContent = `生成幻灯片 ${page} / ${total}…`;
          });
          if (!element.isConnected) return;
          downloadFile(result.blob, `${name}.pptx`, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
          notify('已下载可编辑演示文稿'+(missing || result.missing ? '，部分图片无法读取' : ''));
        } else if (format) {
          const { rankingImage } = await import('./ranking-image.js');
          const files = [];
          for (const [index, page] of pages.entries()) {
            button.textContent='生成 '+(index+1)+' / '+pages.length+' 页…';
            const { blob } = await rankingImage(renderAnnualPage(page, deck, context, { mode: 'image', format: kind }), format);
            if (!element.isConnected) return;
            files.push({ name: `${String(index + 1).padStart(2, '0')}.png`, blob });
          }
          if (kind === 'moments') {
            downloadFile(files[0].blob, `${name}-朋友圈.png`, 'image/png');
            notify('已下载朋友圈单页'+assetNotice);
          } else {
            const channel = kind === 'story' ? '手机竖版' : '小红书';
            downloadFile(await annualZip(files), `${name}-${channel}.zip`, 'application/zip');
            notify(`已打包 ${files.length} 张${channel}图片`+assetNotice);
          }
        } else {
          const css = await Promise.all(['/book-export.css', '/annual-report.css'].map(async url => {
            const response = await fetch(url);
            if (!response.ok) throw new Error('无法读取报告样式，请重试。');
            return response.text();
          }));
          let stylesheet = css.join('\n');
          if (deck.pages.some(page => page.style.startsWith('folio'))) {
            const font = await fetch(folioFont);
            if (font.ok) stylesheet = stylesheet.replace(folioFont, await blobDataUrl(await font.blob()));
          }
          if (!element.isConnected) return;
          let markup=renderAnnualWebsite(deck, { ...context, portable: true });
          if(deck.pages.some(page=>page.blocks.some(block=>block.type==='reading'))) {
            const stage=document.createElement('div');
            stage.className='export-image-stage';
            stage.style.width='390px';
            stage.innerHTML=markup;
            document.body.append(stage);
            try {
              await document.fonts.ready;
              fitAnnualNotes(stage);
              markup=stage.innerHTML;
            } finally { stage.remove(); }
          }
          downloadFile(standaloneBookExport(markup, reportTitle(settings), stylesheet), `${name}.html`, 'text/html;charset=utf-8');
          notify('已下载组件报告网页'+assetNotice);
        }
      } else if (kind === 'png') {
        const sources = assetSources(rankingPosterBooks(books, settings), false);
        const [{ rankingImage }, assets] = await Promise.all([import('./ranking-image.js'), portableAssets(sources)]);
        if (!element.isConnected) return;
        const markup = renderBookExport(library, books, imageSettings(settings), origin, assets);
        const { blob, missing } = await rankingImage(markup, settings.poster);
        if (!element.isConnected) return;
        downloadFile(blob, `${name}.png`, 'image/png');
        notify(missing || assets.size < sources.size ? '已下载 PNG，缺失封面以标题代替' : '已下载高清榜单');
      } else {
        const sources = assetSources(books, settings.template === 'annual' && exportProfile(settings.scope).art);
        const [style, assets] = await Promise.all([fetch('/book-export.css').then(response => {
          if (!response.ok) throw new Error('无法读取报告样式，请重试');
          return response.text();
        }), portableAssets(sources)]);
        if (!element.isConnected) return;
        const markup = renderBookExport(library, books, settings, origin, assets);
        downloadFile(standaloneBookExport(markup, reportTitle(settings), style), `${name}.html`, 'text/html;charset=utf-8');
        notify(assets.size < sources.size ? '已下载 HTML，缺失图片以文字封面或底色代替' : '已下载 HTML');
      }
    } catch (error) {
      notify(error.message || '无法完成下载，请重试', true);
    } finally {
      downloading = false;
      button.textContent = label;
      if (element.isConnected) updatePreview();
    }
  });
  controls();
  void loadDrafts();
}
