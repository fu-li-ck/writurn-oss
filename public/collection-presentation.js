import { escapeHtml as escape } from './document-format.js';
import { ALL_SHELF, DEFAULT_SHELF, SHELF_DESIGN, SHELF_LAYOUTS, SHELF_SORTS } from './preferences.js';

// Pure presentation adapters: the same layouts accept official and third-party types.
// Keep source groups and edition identities intact; never infer subjects from titles.
export function presentationBatches(items, { batches, groups = [], editions = [], labels = item => item.category } = {}) {
  if (batches) return batches.filter(batch => batch.rows.length).map(batch => ({ ...batch, name: batch.name || '收藏' }));
  const visible = new Map(items.map(item => [item.id, item]));
  for (const edition of editions) {
    const representative = edition.members.map(id => visible.get(id)).find(Boolean);
    if (representative) for (const id of edition.members) visible.set(id, representative);
  }
  const used = new Set();
  const result = groups.flatMap(group => {
    const rows = [...new Set(group.members.map(id => visible.get(id)).filter(Boolean))];
    rows.forEach(item => used.add(item.id));
    return rows.length ? [{ id: group.id, name: group.name, rows }] : [];
  });
  const remaining = items.filter(item => !used.has(item.id));
  if (result.length) {
    if (remaining.length) result.push({ name: '未分组', rows: remaining });
    return result;
  }
  const buckets = new Map();
  for (const item of remaining) {
    const label = labels(item) || '收藏';
    if (!buckets.has(label)) buckets.set(label, []);
    buckets.get(label).push(item);
  }
  return [...buckets].map(([name, rows]) => ({ name, rows }));
}

export function readingTab(writing) {
  if (writing.writingKind === 'review') return 'info';
  if (writing.writingKind === 'underline') return 'underlines';
  return 'excerpts';
}

const presets = [
  { name: '收藏刊物', layout: 'editorial', density: 'standard', columns: 'auto', frame: 'auto', titleSize: 'regular' },
  { name: '封面陈列', layout: 'poster', density: 'spacious', columns: '4', frame: 'portrait', titleSize: 'large' },
  { name: '紧凑目录', layout: 'list', density: 'compact', columns: 'auto', frame: 'square', titleSize: 'small' },
];
const labels = { density: '卡片间距', columns: '每行列数', frame: '封面底板', titleSize: '卡片标题' };
const designKeys = ['layout', ...Object.keys(SHELF_DESIGN)];

export function designAttributes(settings) {
  return Object.entries(SHELF_DESIGN).map(([key, allowed]) => {
    const value = Object.hasOwn(allowed, settings[key]) ? settings[key] : DEFAULT_SHELF[key];
    return `data-${key.toLowerCase()}="${value}"`;
  }).join(' ');
}

export function readShelfDesign(form) {
  return Object.fromEntries(designKeys.map(key => [key, form.elements[key].value]));
}

export function shelfDesigner({ scope, current, fields, groupOptions, layoutName, options, errorMessage }) {
  const select = (name, label, choices) => `<label>${label}<select name="${name}">${options(choices, current[name])}</select></label>`;
  return `<form data-form="shelf" data-scope="${escape(scope)}" class="shelf-designer">
    <div class="shelf-presets" role="group" aria-label="排版预设">${presets.map((preset, i) =>
      `<button type="button" data-shelf-preset="${i}" aria-pressed="false"><span class="preset-diagram diagram-${preset.layout}" aria-hidden="true"><i></i><i></i><i></i></span>${preset.name}</button>`).join('')}</div>
    <div class="shelf-design-body"><div class="shelf-design-inputs">
      <div class="shelf-design-grid">${select('layout', '基础版式', SHELF_LAYOUTS)}
      ${Object.entries(SHELF_DESIGN).map(([key, choices]) => select(key, labels[key], choices)).join('')}</div>
      <details class="surface-section"><summary>排序、分组与卡片字段</summary>
        <div class="form-grid">${select('sort', '排序', SHELF_SORTS)}${select('group', '分组', groupOptions)}</div>
        <fieldset class="view-fields"><legend>卡片显示字段</legend>${fields.map(({ key, label }) =>
          `<label class="checkbox"><input type="checkbox" name="field" value="${escape(key)}" ${current.fields.includes(key) ? 'checked' : ''}>${escape(label)}</label>`).join('')}</fieldset>
      </details></div>
      <section class="shelf-design-preview" aria-label="内置卡片预览"><header><h3>卡片预览</h3><span data-shelf-sample></span></header><div class="shelf-sample-window" tabindex="0" aria-label="卡片样本"><div data-shelf-preview inert></div></div></section>
    </div>
    <p class="shelf-design-note">${layoutName ? `当前页面布局由「${escape(layoutName)}」提供，以下设置用于其中的标准收藏列表及内置备用布局。` : ''}
      ${scope === ALL_SHELF ? '各分类默认沿用这里的版式、间距、列数、封面底板和标题大小。' : '此分类可以单独设置。恢复默认可重新跟随全部收藏的排版。'}封面完整显示，窄屏会自动减少列数。</p>
    ${errorMessage}<div class="dialog-footer"><button type="button" class="button quiet" data-shelf-reset>恢复默认</button>
      <button type="button" class="button secondary" data-action="close">取消</button><button type="submit" class="button primary">保存视图</button></div>
  </form>`;
}

export function bindShelfDesigner(form, items, grid) {
  const sample = [];
  const types = new Set();
  for (const item of items) {
    if (item.cover && !types.has(item.category)) { sample.push(item); types.add(item.category); }
    if (sample.length === 3) break;
  }
  const text = items.find(item => !item.cover && item.body);
  if (text) sample.push(text);
  const rows = [...new Set([...sample, ...items.slice(0, 6)])].slice(0, 6);
  if (!rows.length) {
    for (const [title, category, cover] of [['林间笔记', '书籍', 'forest'], ['海岸来信', '电影', 'coast'], ['夜的唱片', '音乐', 'record']]) {
      rows.push({ title, category, cover: `/assets/${cover}.webp`, id: '', status: 'none', tags: [], fields: {}, recorded: '2026-01-01' });
    }
  }
  form.querySelector('[data-shelf-sample]').textContent = items.length ? `取自当前收藏 · ${rows.length} 件` : '示例收藏';
  function refresh() {
    const design = readShelfDesign(form);
    const fields = [...form.querySelectorAll('[name=field]:checked')].map(input => input.value);
    form.elements.columns.disabled = design.layout === 'list';
    form.elements.frame.disabled = !fields.includes('cover');
    for (const button of form.querySelectorAll('[data-shelf-preset]')) {
      button.setAttribute('aria-pressed', designKeys.every(key => design[key] === presets[button.dataset.shelfPreset][key]));
    }
    form.querySelector('[data-shelf-preview]').innerHTML = grid(rows, { ...design, fields, showCategory: form.dataset.scope === ALL_SHELF,
      layout: design.layout === 'editorial' ? 'editorial-cards' : design.layout });
  }
  form.addEventListener('change', refresh);
  form.addEventListener('click', event => {
    const button = event.target.closest('[data-shelf-preset],[data-shelf-reset]');
    if (!button) return;
    const reset = button.hasAttribute('data-shelf-reset');
    const settings = reset ? form.shelfDefaults : presets[button.dataset.shelfPreset];
    for (const key of designKeys) form.elements[key].value = settings[key];
    if (reset) {
      form.shelfReset = true;
      form.unavailableFields = [];
      for (const key of ['sort', 'group']) form.elements[key].value = settings[key];
      for (const input of form.querySelectorAll('[name=field]')) input.checked = settings.fields.includes(input.value);
    }
    refresh();
  });
  refresh();
}
