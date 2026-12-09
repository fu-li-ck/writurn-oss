import { CATALOG_REGIONS, CATALOG_SOURCES, catalogFill, catalogForType, isbn13, normalizeIsbn } from './catalog-contract.js';
import { escapeHtml as escape } from './document-format.js';
import { doubanSubject } from './import-files.js';

const button = (label, action, value = '', secondary = false) =>
  `<button type="button" class="button ${secondary ? 'secondary' : 'quiet'}" data-catalog="${action}" value="${escape(value)}">${label}</button>`;
const entryKey = entry => `${entry.provider}/${entry.id}`;

function catalogArt(entry, detailed = false) {
  if (!entry.coverUrl && !detailed) return '';
  const image = entry.coverUrl ? `<img src="/api/catalog/cover?url=${escape(encodeURIComponent(entry.coverUrl))}" alt="${detailed ? `《${escape(entry.title)}》封面` : ''}" ${detailed ? '' : 'loading="lazy"'} decoding="async">` : '';
  const status = detailed ? `<span class="catalog-art-status">${image ? '正在读取封面…' : '暂无封面'}</span>` : '';
  return `<span class="catalog-art${detailed ? ' catalog-art-large' : ''}" data-cover-state="${image ? 'loading' : 'missing'}">${image}${status}</span>`;
}

function catalogHeading(entry) {
  return `<div class="catalog-confirm-heading">${catalogArt(entry, true)}<span><strong>${escape(entry.title)}</strong><small>${escape(entry.subtitle)}</small></span></div>`;
}

export function mountCatalogLookup(form, type, request, providers = CATALOG_SOURCES, { repair = false, quick = false } = {}) {
  const container = form.querySelector('#catalog-lookup');
  const config = catalogForType(type);
  form.catalogRefs = [];
  form.catalogCover = '';
  if (!config) { container.replaceChildren(); return; }

  const sources = providers[config.kind];
  const book = config.kind === 'book';
  const film = config.kind === 'film';
  const music = config.kind === 'music';
  const doubanOnly = book || film;
  const labels = new Map([['douban', '豆瓣'], ['netease', '网易云音乐'], ...sources]);
  container.innerHTML = `${quick ? '<section class="catalog-lookup book-catalog quick-book-catalog">' : `<details class="extra catalog-lookup${doubanOnly ? ' book-catalog' : ''}" ${doubanOnly && !form.dataset.id ? 'open' : ''}>
    <summary>${book ? '搜豆瓣选版本' : film ? '搜索豆瓣电影' : '从资料库查找作品'} <span aria-hidden="true">⌄</span></summary>`}
    <div class="extra-fields">
      ${doubanOnly ? '<input type="hidden" value="douban" data-catalog-source>' : `
      <div class="form-grid"><label>资料库<select data-catalog-source><option value="all">同时搜索常用来源</option>${sources.map(([key, label]) => `<option value="${escape(key)}">${escape(label)}</option>`).join('')}</select></label>
      ${music ? '<label>音乐条目<select data-catalog-mode><option value="release">发行版／专辑</option><option value="recording">单曲录音</option></select></label>' : ''}</div>`}
      ${music ? `<label data-catalog-region-label hidden>Apple 目录地区<select data-catalog-region>${Object.entries(CATALOG_REGIONS).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
      <label data-catalog-artist-label>艺人（可选）<input data-catalog-artist maxlength="100" placeholder="用艺人区分同名作品"></label>` : ''}
      <div class="catalog-query"><label>${book ? '书名或 ISBN' : film ? '电影名称' : '作品关键词'}<input type="search" data-catalog-query maxlength="130" placeholder="${book ? '例如 会饮篇' : film ? '例如 无间道' : '作品名称'}"></label>${button('搜索', 'search', '', true)}</div>
      <details class="surface-section catalog-link-lookup"><summary>通过原站链接识别</summary><div class="catalog-query"><label>${doubanOnly ? '豆瓣详情链接' : '原站详情链接'}<input type="text" inputmode="url" data-catalog-link maxlength="2048" placeholder="${music ? '豆瓣或网易云专辑地址' : '豆瓣条目地址'}"></label>${button('识别链接', 'resolve-link')}</div></details>
      <div data-catalog-selection hidden></div>
      <p class="muted" data-catalog-status role="status"></p>
      <label data-catalog-filter-label hidden>筛选当前结果<input type="search" data-catalog-filter placeholder="${film ? '片名、年份或类型' : '版本、年份、艺人或来源名称'}"></label>
      <div class="catalog-output"></div>
    </div>${quick ? '</section>' : '</details>'}`;
  const panel = container.firstElementChild;
  const source = panel.querySelector('[data-catalog-source]');
  const mode = panel.querySelector('[data-catalog-mode]');
  const artist = panel.querySelector('[data-catalog-artist]');
  const region = panel.querySelector('[data-catalog-region]');
  const query = panel.querySelector('[data-catalog-query]');
  const reference = panel.querySelector('[data-catalog-link]');
  const filter = panel.querySelector('[data-catalog-filter]');
  const status = panel.querySelector('[data-catalog-status]');
  const output = panel.querySelector('.catalog-output');
  const selection = panel.querySelector('[data-catalog-selection]');
  const groups = new Map();
  const applied = new Map();
  let preview;
  let showing = 'results';
  let version = 0;

  const stillHere = turn => panel.isConnected && turn === version;
  const fill = entry => catalogFill(type, entry, key => form.elements.namedItem(key)?.value).filter(field => !repair || field.name.startsWith('ext-'));
  const context = provider => ({ type: type.key, provider, query: query.value.trim(), mode: mode?.value, creator: artist?.value, region: region?.value });
  const run = body => request('/api/catalog/search', 'POST', body);
  const entries = () => [...groups.values()].flatMap(group => group.data?.entries ?? []);

  function showOptions() {
    if (!mode) return;
    panel.querySelector('[data-catalog-region-label]').hidden = !['all', 'applemusic'].includes(source.value);
    mode.disabled = !['all', 'musicbrainz', 'applemusic'].includes(source.value);
    panel.querySelector('[data-catalog-artist-label]').hidden = mode.disabled;
  }

  function showResults() {
    showing = 'results';
    const all = entries();
    const tokens = filter.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = all.filter(entry => tokens.every(token => `${entry.title} ${entry.subtitle} ${labels.get(entry.provider)}`.toLowerCase().includes(token)));
    panel.querySelector('[data-catalog-filter-label]').hidden = !all.length;
    const douban = groups.get('douban');
    const more = douban?.data?.more ? `<div class="catalog-actions">${douban.loading ? '<span class="muted">正在读取豆瓣结果…</span>' : button('更多豆瓣结果', 'more-douban')}</div>` : '';
    const already = entry => applied.has(entryKey(entry));
    output.innerHTML = `${matches.length ? `<div class="catalog-results">${matches.map(entry => `<div class="catalog-result">${catalogArt(entry)}<span class="catalog-result-title"><strong>${escape(entry.title)}</strong>
      <small>${escape([book ? '' : labels.get(entry.provider), entry.subtitle].filter(Boolean).join(' · '))}</small></span>${already(entry) ? '<span class="muted">已选</span>' : button(book ? '查看版本' : '选择这条', 'choose', entryKey(entry), true)}</div>`).join('')}</div>` :
      all.length ? '<p class="muted">当前结果中没有符合筛选条件的版本。</p>' : ''}${more}`;
  }

  function showGroupStatus() {
    const summary = [...groups].map(([provider, group]) => `${labels.get(provider)} ${group.data ? `${group.data.entries.length} 条${group.data.suggestionsOnly ? '联想结果' : ''}${group.error ? ` · ${group.error}` : ''}` : group.error || '查询中'}`);
    status.textContent = summary.join(' · ');
  }

  async function search() {
    if (!query.value.trim()) { status.textContent = '请输入要搜索的作品或编号。'; query.focus(); return; }
    const turn = ++version;
    const term = query.value.trim();
    preview = null;
    filter.value = '';
    groups.clear();
    const selected = source.value === 'all' ? sources.map(([id]) => id).filter(id => !(id === 'congress' && music && mode?.value === 'recording')) : [source.value];
    for (const provider of selected) groups.set(provider, {});
    showResults(); showGroupStatus();
    await Promise.all(selected.map(async provider => {
      try {
        const data = await run(context(provider));
        if (stillHere(turn)) groups.set(provider, { data, term, page: 0 });
      } catch (error) {
        if (stillHere(turn)) groups.set(provider, { error: error.message });
      }
      if (stillHere(turn)) {
        showGroupStatus();
        if (showing === 'results') showResults();
      }
    }));
  }

  async function moreDouban() {
    const group = groups.get('douban');
    if (!group?.data?.more || group.loading) return;
    const turn = version;
    group.loading = true;
    showResults();
    try {
      const page = group.page + 1;
      const data = await run({ ...context('douban'), query: group.term, page });
      if (!stillHere(turn)) return;
      group.data = { ...data, entries: [...new Map([...group.data.entries, ...data.entries].map(entry => [entryKey(entry), entry])).values()] };
      group.page = page;
      group.error = '';
    } catch (error) {
      if (stillHere(turn)) group.error = error.message;
    } finally {
      if (stillHere(turn)) {
        group.loading = false;
        showGroupStatus();
        if (showing === 'results') showResults();
      }
    }
  }

  function showPreview(entry) {
    showing = 'preview';
    preview = entry;
    panel.querySelector('[data-catalog-filter-label]').hidden = true;
    const plan = fill(entry);
    const knownIsbn = normalizeIsbn(form.initialCatalogIsbn || '');
    const foundIsbn = normalizeIsbn(String(entry.facts?.isbn || ''));
    if (repair && knownIsbn && foundIsbn && isbn13(knownIsbn) !== isbn13(foundIsbn)) {
      output.innerHTML = `<div class="catalog-confirm">${catalogHeading(entry)}
        <p class="form-error">该版本 ISBN 为 ${escape(foundIsbn)}，与你收藏的 ${escape(knownIsbn)} 不同。请选择对应版本。</p>${button('返回结果', 'results')}</div>`;
      return;
    }
    output.innerHTML = `<div class="catalog-confirm">${catalogHeading(entry)}
      ${entry.facts?.summary ? `<p class="source-card-summary">${escape(entry.facts.summary)}</p>` : ''}
      <div class="catalog-fields">${quick ? plan.filter(field => field.name.startsWith('ext-')).map(field => `<p class="muted">${escape(field.label)} · ${escape(field.value)}</p>`).join('') :
        `${form.allowCatalogCover && entry.coverUrl && (!repair || !knownIsbn || foundIsbn) ? `<label class="checkbox"><input type="checkbox" name="useCatalogCover" ${repair ? '' : 'checked'}>${repair ? '使用此版本的封面' : '填入封面'}</label>` : ''}${plan.map(field => field.keep
        ? `<p class="muted">${escape(field.label)}已有内容，予以保留</p>`
        : `<label class="checkbox"><input type="checkbox" name="catalogFill" value="${escape(field.name)}" checked><span>${escape(field.label)} · ${escape(field.value)}</span></label>`).join('')}`}</div>
      <div class="catalog-actions"><a class="source" href="${escape(entry.url)}" target="_blank" rel="noopener noreferrer">核对原站</a>${button('返回结果', 'results')}${button(quick ? (film ? '加入片单' : '加入书架') : repair ? '选用此版本' : '填入并保留来源', 'apply', '', true)}</div></div>`;
  }

  async function choose(entry) {
    if (applied.size >= (repair ? 1 : 12)) { status.textContent = repair ? '已选一个版本。可撤回后重新选择。' : '一次最多选择 12 个来源，请先保存或移除一项。'; return; }
    if (!entry.detail) return showPreview(entry);
    const keyed = entryKey(entry);
    const turn = version;
    showing = keyed;
    output.innerHTML = `<p class="muted">正在读取作品详情…</p>${button('返回结果', 'results')}`;
    try {
      const { entries } = await run({ ...context(entry.provider), detail: entry.id });
      const detail = entries[0];
      if (stillHere(turn) && showing === keyed) showPreview(detail ? { ...detail, facts: { ...entry.facts, ...detail.facts },
        coverUrl: detail.coverUrl || entry.coverUrl } : entry);
    } catch {
      if (stillHere(turn) && showing === keyed) showPreview(entry);
    }
  }

  function showSelection() {
    form.catalogRefs = [...applied.values()].map(({ entry: { provider, id, title, url, facts } }) => ({ provider, id, title, url, facts }));
    form.catalogCover = [...applied.values()].find(({ cover }) => cover)?.cover || '';
    selection.hidden = !applied.size;
    if (repair) form.querySelector('[type="submit"]').disabled = !applied.size;
    selection.innerHTML = [...applied].map(([key, { entry }]) => `<div class="catalog-selected"><p class="muted">${escape(entry.title)} · ${escape(labels.get(entry.provider))}</p>${button('撤回此来源', 'undo', key)}</div>`).join('');
  }

  function apply() {
    if (!preview) return;
    if (quick) {
      const { provider, id, title, url, facts, coverUrl } = preview;
      form.catalogChoice = { reference: { provider, id, title, url, facts }, cover: coverUrl };
      form.requestSubmit();
      return;
    }
    const selected = new Set([...output.querySelectorAll('[name="catalogFill"]:checked')].map(field => field.value));
    const filled = new Map();
    for (const field of fill(preview)) {
      const input = form.elements.namedItem(field.name);
      if (input && !field.keep && selected.has(field.name)) {
        input.value = String(field.value);
        filled.set(field.name, input.value);
      }
    }
    const cover = output.querySelector('[name="useCatalogCover"]:checked') ? preview.coverUrl : '';
    applied.set(entryKey(preview), { entry: preview, filled, cover });
    preview = null;
    showSelection(); showResults();
  }

  panel.addEventListener('toggle', () => {
    if (panel.open && !query.value) query.value = form.elements.namedItem('ext-isbn')?.value || form.elements.title.value;
  });
  panel.addEventListener('change', event => {
    if (![source, mode, region].includes(event.target)) return;
    version++;
    groups.clear(); preview = null;
    status.textContent = ''; showResults(); showOptions();
  });
  panel.addEventListener('keydown', event => {
    if (![query, filter, artist, reference].includes(event.target) || event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (event.target === reference) resolveLink();
    else if (event.target !== filter) search();
  });
  filter.addEventListener('input', showResults);
  for (const eventName of ['load', 'error']) panel.addEventListener(eventName, event => {
    const art = event.target.closest?.('.catalog-art');
    if (!art) return;
    art.dataset.coverState = eventName === 'load' ? 'ready' : 'missing';
    if (eventName === 'error') {
      const label = art.querySelector('.catalog-art-status');
      if (label) label.textContent = '封面暂不可用';
    }
  }, true);
  panel.addEventListener('click', event => {
    const control = event.target.closest('[data-catalog]');
    const action = control?.dataset.catalog;
    if (action === 'search') search();
    if (action === 'resolve-link') resolveLink();
    if (action === 'undo') {
      const selected = applied.get(control.value);
      if (!selected) return;
      for (const [name, value] of selected.filled) {
        const input = form.elements.namedItem(name);
        if (input?.value === value) input.value = '';
      }
      applied.delete(control.value);
      showSelection(); showResults();
    }
    if (action === 'results') showResults();
    if (action === 'more-douban') moreDouban();
    if (action === 'choose') {
      const entry = entries().find(item => entryKey(item) === control.value);
      if (entry) choose(entry);
    }
    if (action === 'apply') apply();
    if (action === 'film-title') {
      const title = output.querySelector('[data-film-title]').value.trim();
      const subject = doubanSubject(reference.value.trim());
      if (!title || subject?.kind !== 'film') { status.textContent = '请填写片名并核对电影详情链接。'; return; }
      preview = { ...subject, provider: 'douban', title, facts: {} };
      apply();
    }
  });
  showOptions();
  if (quick) query.focus();
  if (repair) {
    source.value = 'douban';
    panel.open = true;
    query.value = form.initialCatalogIsbn || form.elements.title.value;
    search();
  }

  async function resolveLink() {
    if (!reference.value.trim()) { status.textContent = '请粘贴原站详情链接。'; reference.focus(); return; }
    const turn = ++version;
    status.textContent = '正在读取原站条目…';
    try {
      const entry = await request('/api/catalog/resolve-link', 'POST', { type: type.key, url: reference.value.trim() });
      if (!stillHere(turn)) return;
      status.textContent = `${entry.name} · 已识别`;
      await choose(entry);
    } catch (error) {
      if (!stillHere(turn)) return;
      const subject = doubanSubject(reference.value.trim());
      if (repair && subject?.kind === 'book' && !applied.size) {
        status.textContent = '暂时读不到版本资料。核对后仍可保留这条链接。';
        showPreview({ ...subject, provider: 'douban', title: form.elements.title.value, facts: {} });
      } else if (quick && film && subject?.kind === 'film') {
        status.textContent = '暂时读不到电影资料。可以填写片名并保留豆瓣链接。';
        preview = null;
        output.innerHTML = `<div class="catalog-confirm"><label>片名<input data-film-title maxlength="150"></label>
          <div class="catalog-actions">${button('返回结果', 'results')}${button('加入片单', 'film-title', '', true)}</div></div>`;
        output.querySelector('[data-film-title]').focus();
      } else status.textContent = error.message;
    }
  }
}
