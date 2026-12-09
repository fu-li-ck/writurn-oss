import { COLLECTION_TYPE, THEME } from './plugin-platform.js';

export const PALETTES = Object.freeze({
  '': { name: '朱砂', colors: { accent: '#a34332', background: '#f6f5f0', surface: '#fffefa', text: '#292b27' } },
  pine: { name: '松绿', colors: { accent: '#314c3d', background: '#f7f7f1', surface: '#fffefa', text: '#232a23' } },
  paper: { name: '暖纸', colors: { accent: '#795038', background: '#f7f3eb', surface: '#fffcf6', text: '#332a22' } },
  night: { name: '夜读', colors: { accent: '#b6d8ad', background: '#181e1b', surface: '#242c27', text: '#ecf1e9' } },
});

export const THEME_COLORS = ['accent', 'background', 'surface', 'text', 'muted', 'line', 'tint', 'sidebar', 'mat', 'danger', 'on-accent'];
export const THEME_FONTS = {
  sans: "'Inter', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Noto Sans SC', system-ui, sans-serif",
  serif: "'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif",
  mono: "'IBM Plex Mono', 'Cascadia Mono', monospace",
};
export const DEFAULT_THEME_STYLE = { radius: 5, controlHeight: 42, font: 'sans', heading: 'sans' };
export function themeStyle(registry, key) {
  return { ...DEFAULT_THEME_STYLE, ...registry.get(THEME, key)?.style };
}

export const READING_OPTIONS = Object.freeze({
  size: { small: '较小', standard: '标准', large: '较大' },
  spacing: { compact: '紧凑', standard: '标准', loose: '舒展' },
  measure: { narrow: '较窄', standard: '标准', wide: '较宽' },
});
export const DEFAULT_READING = Object.freeze({ size: 'standard', spacing: 'standard', measure: 'standard' });

export function themeColors(registry, key) {
  if (Object.hasOwn(PALETTES, key)) return PALETTES[key].colors;
  return { ...PALETTES[''].colors, ...registry.get(THEME, key)?.colors };
}

export const ALL_SHELF = 'all';
export const SHELF_LAYOUTS = Object.freeze({ editorial: '刊物', grid: '网格', list: '列表', poster: '海报网格' });
export const SHELF_SORTS = Object.freeze({ recent: '最近添加', old: '最早添加', title: '标题排序' });
export const SHELF_DESIGN = {
  density: { standard: '标准', compact: '紧凑', spacious: '宽松' },
  columns: { auto: '自动', 2: '最多两列', 3: '最多三列', 4: '最多四列', 5: '最多五列', 6: '最多六列' },
  frame: { auto: '随版式', portrait: '竖幅 3∶4', square: '方形 1∶1', landscape: '横幅 4∶3' },
  titleSize: { regular: '标准', small: '小标题', large: '大标题' },
};
export const CARD_FIELDS = Object.freeze({ cover: '封面', creator: '作者／创作者', excerpt: '正文开头', recorded: '记录日期', status: '进度', tags: '标签' });
export const DEFAULT_CARD_FIELDS = Object.freeze(['cover', 'creator', 'excerpt', 'recorded', 'status']);
export const DEFAULT_SHELF = Object.freeze({ layout: 'editorial', sort: 'recent', group: '', fields: DEFAULT_CARD_FIELDS,
  density: 'standard', columns: 'auto', frame: 'auto', titleSize: 'regular' });

export function itemShelf(item) {
  return item.type ? `type:${item.type}` : `category:${item.category}`;
}

export function shelfSettings(preferences, scope) {
  const settings = { ...DEFAULT_SHELF, layout: preferences[ALL_SHELF]?.layout ?? DEFAULT_SHELF.layout, ...preferences[scope] };
  if (!Object.hasOwn(SHELF_LAYOUTS, settings.layout)) settings.layout = DEFAULT_SHELF.layout;
  for (const [key, values] of Object.entries(SHELF_DESIGN)) {
    const value = preferences[scope]?.[key] ?? preferences[ALL_SHELF]?.[key];
    settings[key] = Object.hasOwn(values, value) ? value : DEFAULT_SHELF[key];
  }
  return settings;
}

export function shelfControls(registry, scope) {
  const type = scope.startsWith('type:') ? registry.get(COLLECTION_TYPE, scope.slice(5)) : undefined;
  const fields = Object.entries(CARD_FIELDS).map(([key, label]) => ({ key, label }));
  const groups = [{ key: '', label: '不分组' }, { key: 'status', label: '进度' }];
  if (scope === ALL_SHELF) groups.push({ key: 'category', label: '收藏类型' });
  for (const field of type?.fields ?? []) {
    const key = `field:${field.id}`;
    fields.push({ key, label: field.name });
    if (field.kind === 'select') groups.push({ key, label: field.name, field });
  }
  for (const view of registry.groupedViews) {
    if (scope === ALL_SHELF || type?.key === view.type) {
      groups.push({ key: `plugin:${view.key}`, label: view.name, field: view.field, type: view.type });
    }
  }
  return { fields, groups };
}
