import { THEME_COLORS, THEME_FONTS } from '../public/preferences.js';
import { BOOK_EXPORT, COLLECTION_EXPORT, COLLECTION_TYPE, DOCUMENT_EDITOR, GROUPED_VIEW, PAGE_LAYOUT, SHARE_CARD, THEME } from '../public/plugin-platform.js';
import { DOCUMENT_FORMATS } from '../public/document-format.js';
import { ROOM_CONTRACT, PRESENTATION_EXTENSION } from '../public/plugin-contracts.js';
import { CAPABILITIES, HOST_CAPABILITY, SCRIPT_TOOL } from '../public/capabilities.js';
import { CATALOG_FACTS, CATALOG_KINDS } from '../public/catalog-contract.js';
import { LAYOUT_COLORS, LAYOUT_SOURCES, LAYOUT_TEXT } from '../public/page-layout.js';

const key = /^[a-z][a-z0-9-]{0,39}$/;
const hex = /^#[0-9a-f]{6}$/i;
const themeTokens = THEME_COLORS;

export function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

export function string(value, max, label, required = false) {
  check(value === undefined || typeof value === 'string', `${label}必须是文本`);
  const result = value?.trim() ?? '';
  check(result.length <= max && (!required || result.length > 0), `${label}长度不符合要求`);
  return result;
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function entries(value, label, limit) {
  if (value === undefined) return [];
  check(Array.isArray(value) && value.length <= limit && value.every(object), `${label}格式不正确`);
  return value;
}

function unique(items, label) {
  check(new Set(items.map(item => item.id)).size === items.length, `${label}的 ID 不能重复`);
  return items;
}

function identity(input) {
  at('/id', () => check(typeof input.id === 'string' && key.test(input.id), 'ID 需以小写字母开头，由小写字母、数字或连字符组成'));
  return { id: input.id, name: at('/name', () => string(input.name, 48, '名称', true)) };
}

function shape(input, allowed, label) {
  check(object(input), `${label}应为对象`);
  const unknown = Object.keys(input).find(name => !allowed.includes(name));
  if (unknown !== undefined) at(`/${unknown.replaceAll('~', '~0').replaceAll('/', '~1')}`, () => check(false, `${label}包含未知属性 ${unknown}`));
}

function at(path, validate) {
  try { return validate(); }
  catch (error) {
    if (error.status === 400) error.path = path + (error.path || '');
    throw error;
  }
}

function typeDefinition(type, versioned = false) {
  const fields = at('/fields', () => unique(entries(type.fields, '字段', 20).map((field, index) => at(`/${index}`, () => {
    if (versioned) shape(field, ['id', 'name', 'kind', 'required', 'options', 'role'], '字段');
    at('/kind', () => check(['text', 'number', 'select', 'date', 'url'].includes(field.kind), '字段类型不受支持'));
    if (versioned && field.required !== undefined) at('/required', () => check(typeof field.required === 'boolean', 'required 应为布尔值'));
    const result = { ...identity(field), kind: field.kind, required: field.required === true };
    if (field.kind === 'select') {
      result.options = at('/options', () => unique(entries(field.options, '选项', 30).map((option, index) => at(`/${index}`, () => {
        if (versioned) shape(option, ['id', 'name'], '选项');
        return identity(option);
      })), '选项'));
      at('/options', () => check(result.options.length > 0, '选择字段至少需要一个选项'));
    } else if (versioned) check(field.options === undefined, '只有选择字段可以声明 options');
    if (versioned && field.role !== undefined) {
      at('/role', () => check(field.kind === 'select' && typeof field.role === 'string' && key.test(field.role), '字段角色需声明在选择字段上，使用小写 ID'));
      result.role = field.role;
    }
    return result;
  })), '字段'));
  const roles = fields.flatMap(field => field.role ? [field.role] : []);
  at('/fields', () => check(new Set(roles).size === roles.length, '同一个收藏类型中的字段角色不能重复'));
  return { ...identity(type), fields };
}

function themeDefinition(theme) {
  check(object(theme.colors) && Object.keys(theme.colors).every(token => themeTokens.includes(token)), '主题包含未知颜色属性');
  for (const color of Object.values(theme.colors)) check(typeof color === 'string' && hex.test(color), '主题颜色应使用六位十六进制值');
  const style = theme.style ?? {};
  check(object(style) && Object.keys(style).every(key => ['radius', 'controlHeight', 'font', 'heading'].includes(key)), '主题包含未知样式属性');
  for (const [key, min, max] of [['radius', 0, 24], ['controlHeight', 36, 52]]) {
    if (style[key] !== undefined) check(Number.isFinite(style[key]) && style[key] >= min && style[key] <= max, '主题尺寸超出范围');
  }
  for (const key of ['font', 'heading']) {
    if (style[key] !== undefined) check(Object.hasOwn(THEME_FONTS, style[key]), '主题字体应选 sans、serif 或 mono');
  }
  return { ...identity(theme), colors: theme.colors, ...(theme.style ? { style } : {}) };
}

function layoutNumber(value, min, max, label) {
  check(Number.isFinite(value) && value >= min && value <= max, `${label}需为 ${min}–${max} 的数值`);
  return value;
}

function layoutStyle(style) {
  shape(style, ['background', 'color', 'border', 'padding', 'radius', 'align'], '布局样式');
  for (const [name, value] of Object.entries(style)) at(`/${name}`, () => {
    if (name === 'padding' || name === 'radius') layoutNumber(value, 0, 48, name);
    else if (name === 'align') check(['left', 'center', 'right'].includes(value), '请选择 left、center 或 right');
    else check(typeof value === 'string' && (hex.test(value) || LAYOUT_COLORS.includes(value)), '请使用颜色令牌或六位十六进制颜色');
  });
  return style;
}

function layoutColumns(node) {
  const { columns = 3 } = node;
  at('/columns', () => check(Number.isInteger(columns) && columns >= 1 && columns <= 12, '宽屏列数需为 1–12'));
  const { narrowColumns = Math.min(2, columns) } = node;
  at('/narrowColumns', () => check(Number.isInteger(narrowColumns) && narrowColumns >= 1 && narrowColumns <= Math.min(4, columns), '窄屏列数需为 1–4，且不超过宽屏列数'));
  return { columns, narrowColumns };
}

function layoutDefinition(input) {
  const target = at('/target', () => {
    shape(input.target, ['surface', 'type'], '布局目标');
    const { surface, type } = input.target;
    at('/surface', () => check(typeof surface === 'string' && Object.hasOwn(LAYOUT_SOURCES, surface), '请选择 home、library 或 people'));
    if (type !== undefined) at('/type', () => check(surface === 'library' && typeof type === 'string' && type.split('/').length === 2 && type.split('/').every(part => key.test(part)), '仅 library 支持指定 插件ID/类型ID'));
    return { surface, ...(type === undefined ? {} : { type }) };
  });
  const assets = at('/assets', () => {
    const assets = input.assets ?? {};
    check(object(assets) && Object.keys(assets).length <= 8, '每个布局最多包含 8 张内嵌图片');
    for (const [id, value] of Object.entries(assets)) {
      check(key.test(id), '图片 ID 应使用小写标识');
      at(`/${id}`, () => check(typeof value === 'string' && value.length <= 64000 && /^data:image\/(?:png|jpeg|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value) && !value.endsWith(','), '图片需为 PNG、JPEG 或 WebP 的 Base64 数据，每张最多 64 KB'));
    }
    return assets;
  });
  const sources = LAYOUT_SOURCES[target.surface];
  const mounted = new Set();
  let count = 0;
  let rowCount = 0;
  const read = (node, depth, scope) => {
    check(object(node), '布局节点必须是对象');
    check(++count <= 72 && depth <= 8 && (!scope || ++rowCount <= 48), '布局树最多 72 个节点、8 层，数据模板合计最多 48 个节点');
    const { kind } = node;
    const common = ['kind', 'style'];
    const style = node.style === undefined ? {} : { style: at('/style', () => layoutStyle(node.style)) };
    if (kind === 'slot' || kind === 'repeat') {
      const repeat = kind === 'repeat';
      shape(node, repeat ? [...common, 'source', 'columns', 'narrowColumns', 'gap', 'item'] : ['kind', 'source'], '数据节点');
      const { source } = node;
      at('/source', () => {
        check(!scope && sources.includes(source), '此处不支持该数据来源');
        check(!mounted.has(source), '同一数据来源只能挂载一次');
        mounted.add(source);
      });
      if (!repeat) return { kind, source };
      return { kind, source, ...style, ...layoutColumns(node), gap: at('/gap', () => layoutNumber(node.gap ?? 12, 0, 48, '间距')),
        item: at('/item', () => read(node.item, depth + 1, source)) };
    }
    if (kind === 'stack' || kind === 'grid') {
      const grid = kind === 'grid';
      shape(node, [...common, 'gap', 'children', ...(grid ? ['columns', 'narrowColumns'] : [])], '布局容器');
      const children = at('/children', () => {
        check(Array.isArray(node.children) && node.children.length > 0 && node.children.length <= 16, '容器需有 1–16 个子节点');
        return node.children.map((child, index) => at(`/${index}`, () => read(child, depth + 1, scope)));
      });
      return { kind, ...style, ...(grid ? layoutColumns(node) : {}), gap: at('/gap', () => layoutNumber(node.gap ?? 12, 0, 48, '间距')), children };
    }
    if (kind === 'canvas') {
      shape(node, [...common, 'ratio', 'boxes'], '画布');
      const boxes = at('/boxes', () => {
        check(Array.isArray(node.boxes) && node.boxes.length > 0 && node.boxes.length <= 12, '画布需有 1–12 个区域');
        return node.boxes.map((box, index) => at(`/${index}`, () => {
          shape(box, ['x', 'y', 'width', 'height', 'node'], '画布区域');
          const x = at('/x', () => layoutNumber(box.x, 0, 95, '横坐标'));
          const y = at('/y', () => layoutNumber(box.y, 0, 95, '纵坐标'));
          const width = at('/width', () => layoutNumber(box.width, 5, 100 - x, '宽度'));
          const height = at('/height', () => layoutNumber(box.height, 5, 100 - y, '高度'));
          return { x, y, width, height, node: at('/node', () => read(box.node, depth + 1, scope)) };
        }));
      });
      return { kind, ...style, ratio: at('/ratio', () => layoutNumber(node.ratio ?? 1.6, .5, 4, '宽高比')), boxes };
    }
    if (kind === 'text') {
      shape(node, [...common, 'text', 'bind', 'variant', 'fallback'], '布局文字');
      const { bind, variant = 'body' } = node;
      at('/variant', () => check(['title', 'body', 'caption'].includes(variant), '请选择 title、body 或 caption'));
      if (bind === undefined) {
        check(node.fallback === undefined, '只有绑定数据的文字可以声明 fallback');
        return { kind, ...style, variant, text: at('/text', () => string(node.text, 240, '布局文字', true)) };
      }
      at('/bind', () => check(node.text === undefined && typeof bind === 'string' && (LAYOUT_TEXT[scope]?.includes(bind) ||
        (scope === 'items' && target.type && bind.startsWith('field:') && key.test(bind.slice(6)))), '此处无法绑定该文本字段，自定义字段需要指定收藏类型'));
      return { kind, ...style, variant, bind, fallback: at('/fallback', () => string(node.fallback, 120, '缺值文字')) };
    }
    if (kind === 'image') {
      shape(node, [...common, 'asset', 'bind', 'alt', 'ratio', 'fit'], '布局图片');
      const { asset, bind, fit = 'cover', ratio } = node;
      at('/asset', () => check(asset === undefined ? bind !== undefined : typeof asset === 'string' && Object.hasOwn(assets, asset), '请指定已声明的图片或绑定封面'));
      if (bind !== undefined) at('/bind', () => check(scope === 'items' && bind === 'cover', '仅收藏记录可以绑定封面'));
      at('/fit', () => check(['cover', 'contain'].includes(fit), '请选择 cover 或 contain'));
      return { kind, ...style, alt: at('/alt', () => string(node.alt, 120, '图片描述')), fit,
        ...(asset === undefined ? {} : { asset }), ...(bind === undefined ? {} : { bind }),
        ...(ratio === undefined ? {} : { ratio: at('/ratio', () => layoutNumber(ratio, .3, 4, '图片宽高比')) }) };
    }
    at('/kind', () => check(false, '布局节点类型不受支持'));
  };
  const tree = at('/tree', () => {
    const tree = read(input.tree, 1);
    const absent = sources.filter(source => !mounted.has(source));
    check(!absent.length, `请保留这些数据区域：${absent.join('、')}`);
    return tree;
  });
  return { ...identity(input), target, assets, tree };
}

function writingSlot(input) {
  shape(input, ['contract', 'label', 'placeholder'], '正文槽位');
  at('/contract', () => check(input.contract === DOCUMENT_EDITOR, `正文槽位需要 ${DOCUMENT_EDITOR}`));
  return { contract: DOCUMENT_EDITOR, label: string(input.label, 48, '正文名称', true), placeholder: string(input.placeholder, 120, '正文提示') };
}

function catalogBinding(input, type) {
  shape(input, ['kind', 'fields'], '资料库绑定');
  const { kind, fields = {} } = input;
  at('/kind', () => check(CATALOG_KINDS.includes(kind), '请选择 book、film 或 music 资料库类型'));
  at('/fields', () => {
    shape(fields, Object.keys(CATALOG_FACTS), '资料库事实映射');
    for (const [fact, id] of Object.entries(fields)) at(`/${fact}`, () => {
      check(type.fields.some(field => field.id === id && field.kind === CATALOG_FACTS[fact] && !field.role), '请映射到具有相同种类的资料字段');
    });
    check(new Set(Object.values(fields)).size === Object.keys(fields).length, '一项收藏字段只接受一种资料库事实');
  });
  return { kind, fields };
}

function editorDefinition(input) {
  const { formats, defaultFormat, rows = 6, monospace = false } = input;
  at('/formats', () => check(Array.isArray(formats) && formats.length > 0 && formats.length === new Set(formats).size &&
    formats.every(format => typeof format === 'string' && Object.hasOwn(DOCUMENT_FORMATS, format)), '编辑器需要声明宿主支持的正文格式，且每种格式只能出现一次'));
  at('/defaultFormat', () => check(formats.includes(defaultFormat), '默认格式需要属于编辑器声明的 formats'));
  at('/rows', () => check(Number.isInteger(rows) && rows >= 3 && rows <= 16, '编辑区域高度应为 3–16 行'));
  at('/monospace', () => check(typeof monospace === 'boolean', 'monospace 应为布尔值'));
  const snippets = at('/snippets', () => unique(entries(input.snippets, '写作工具', 8).map((snippet, index) => at(`/${index}`, () => {
    shape(snippet, ['id', 'name', 'before', 'after'], '写作工具');
    const { before = '', after = '' } = snippet;
    check(typeof before === 'string' && typeof after === 'string' && before.length <= 500 && after.length <= 500 &&
      (before.length + after.length > 0), '写作工具需要声明要插入的文本，每部分最多 500 字');
    return { ...identity(snippet), before, after };
  })), '写作工具'));
  return { ...identity(input), formats, defaultFormat, rows, monospace, snippets };
}

function legacyManifest(input) {
  const types = unique(entries(input.types, '收藏类型', 12).map(type => typeDefinition(type)), '收藏类型');
  const themes = unique(entries(input.themes, '主题', 8).map(themeDefinition), '主题');
  const views = unique(entries(input.views, '视图', 8).map(view => {
    const field = types.find(type => type.id === view.type)?.fields.find(item => item.id === view.groupBy);
    check(view.kind === 'grouped' && field?.kind === 'select', '分组视图需要引用本插件类型的选择字段');
    return { ...identity(view), kind: 'grouped', type: view.type, groupBy: view.groupBy };
  }), '视图');
  check(types.length + themes.length + views.length > 0, '请至少提供一个类型、主题或视图');
  return { types, themes, views };
}

function versionedManifest(input) {
  shape(input, ['manifestVersion', 'id', 'name', 'version', 'description', 'contributes', 'derivedFrom', 'requires'], '插件清单');
  const requires = input.requires === undefined ? undefined : at('/requires', () => entries(input.requires, '插件依赖', 12).map((entry, index) => at(`/${index}`, () => {
    shape(entry, ['contract', 'plugin', 'contribution', 'capability', 'optional'], '插件依赖');
    check(typeof entry.contract === 'string' && /^[a-z][a-z0-9.-]{0,70}@[1-9][0-9]{0,3}$/.test(entry.contract), '依赖需声明带版本的能力契约');
    check(entry.plugin === undefined || (typeof entry.plugin === 'string' && key.test(entry.plugin) && entry.plugin !== input.id), '依赖的插件 ID 无效或指向自身');
    at('/contribution',()=>check(entry.contribution===undefined||(typeof entry.contribution==='string'&&key.test(entry.contribution)),'依赖的贡献 ID 无效'));
    at('/capability',()=>check(entry.capability===undefined||(entry.contract===HOST_CAPABILITY&&Object.hasOwn(CAPABILITIES,entry.capability)),'capability 只适用于已知宿主能力'));
    at('/optional',()=>check(entry.optional===undefined||typeof entry.optional==='boolean','optional 应为布尔值'));
    return { contract: entry.contract, ...(entry.plugin ? { plugin: entry.plugin } : {}),
      ...(entry.contribution?{contribution:entry.contribution}:{}),...(entry.capability?{capability:entry.capability}:{}),
      ...(entry.optional===undefined?{}:{optional:entry.optional}) };
  })));
  const identityKeys = ['contract', 'id', 'name'];
  const contributes = at('/contributes', () => entries(input.contributes, '能力声明', 28).map((entry, index) => at(`/${index}`, () => {
    const { contract } = entry;
    if (contract === PRESENTATION_EXTENSION) {
      shape(entry, [...identityKeys, 'apiVersion', 'target', 'permissions', 'code', 'fps', 'fallback'], '交互展示扩展');
      at('/apiVersion', () => check(entry.apiVersion === 1, '交互展示 API 版本不受支持，目前为 1'));
      at('/target', () => check(['home','reader'].includes(entry.target), '展示目标应为 home 或 reader'));
      const permission = entry.target === 'home' ? 'items.summary' : 'document.text';
      at('/permissions', () => check(Array.isArray(entry.permissions) && entry.permissions.length === 1 && entry.permissions[0] === permission, `此展示目标仅支持只读权限 ${permission}`));
      at('/fallback', () => check(entry.fallback === 'builtin', '必须保留 builtin 内置回退'));
      const fps = entry.fps ?? 20;
      at('/fps', () => check(Number.isInteger(fps) && fps >= 1 && fps <= 24, '帧率应为 1–24'));
      return { contract, ...identity(entry), apiVersion: 1, target: entry.target, permissions: [permission], fallback: 'builtin', fps,
        code: at('/code', () => string(entry.code, 24000, '交互展示脚本', true)) };
    }
    if (contract === HOST_CAPABILITY) {
      shape(entry, [...identityKeys, 'capability'], '宿主工具');
      check(Object.hasOwn(CAPABILITIES, entry.capability) && CAPABILITIES[entry.capability].id === input.id, '宿主工具由官方包提供；自定义插件可声明依赖或使用隔离脚本');
      return { contract, ...identity(entry), capability: entry.capability };
    }
    if (contract === SCRIPT_TOOL) {
      shape(entry, [...identityKeys, 'code', 'inputHint'], '离线脚本工具');
      return { contract, ...identity(entry), code: at('/code', () => string(entry.code, 24000, '脚本', true)), inputHint: string(entry.inputHint, 300, '输入提示') };
    }
    if (contract === COLLECTION_TYPE) {
      shape(entry, [...identityKeys, 'fields', 'writing', 'catalog'], '收藏类型');
      const writing = entry.writing === undefined ? {} : { writing: at('/writing', () => writingSlot(entry.writing)) };
      const type = typeDefinition(entry, true);
      const catalog = entry.catalog === undefined ? {} : { catalog: at('/catalog', () => catalogBinding(entry.catalog, type)) };
      return { contract, ...type, ...writing, ...catalog };
    }
    if (contract === DOCUMENT_EDITOR) {
      shape(entry, [...identityKeys, 'formats', 'defaultFormat', 'rows', 'monospace', 'snippets'], '正文编辑器');
      at('/id', () => check(input.id !== 'core', 'core 保留给宿主内置编辑器'));
      return { contract, ...editorDefinition(entry) };
    }
    if ([SHARE_CARD, BOOK_EXPORT, COLLECTION_EXPORT, ROOM_CONTRACT].includes(contract)) {
      shape(entry, identityKeys, contract === SHARE_CARD ? '分享卡片' : '收藏导出');
      return { contract, ...identity(entry) };
    }
    if (contract === THEME) {
      shape(entry, [...identityKeys, 'colors', 'style'], '主题');
      return { contract, ...themeDefinition(entry) };
    }
    if (contract === PAGE_LAYOUT) {
      shape(entry, [...identityKeys, 'target', 'assets', 'tree'], '页面布局');
      return { contract, ...layoutDefinition(entry) };
    }
    if (contract === GROUPED_VIEW) {
      shape(entry, [...identityKeys, 'requires'], '分组视图');
      const role = at('/requires', () => {
        shape(entry.requires, ['contract', 'role'], '分组视图的能力需求');
        const { role } = entry.requires;
        at('/contract', () => check(entry.requires.contract === COLLECTION_TYPE, '需要声明 collection.type@1'));
        at('/role', () => check(typeof role === 'string' && key.test(role), '需要声明有效的选择字段角色'));
        return role;
      });
      return { contract, ...identity(entry), requires: { contract: COLLECTION_TYPE, role } };
    }
    at('/contract', () => check(false, `此版本留藏不支持该能力契约：${typeof contract === 'string' ? contract.slice(0, 80) : '缺少 contract'}`));
  })));
  at('/contributes', () => {
    check(contributes.length > 0, '请至少声明一项插件能力');
    check(new Set(contributes.map(entry => `${entry.contract}:${entry.id}`)).size === contributes.length, '同一种能力的 ID 不能重复');
    const layoutBytes = contributes.filter(entry => entry.contract === PAGE_LAYOUT)
      .flatMap(entry => Object.values(entry.assets)).reduce((size, asset) => size + asset.length, 0);
    check(layoutBytes <= 76000, '每份插件清单的布局图片合计最多 76 KB');
  });
  return { contributes, ...(requires ? { requires } : {}) };
}

export function manifest(input) {
  at('/manifestVersion', () => check(object(input) && [1, 2].includes(input.manifestVersion), '请输入 manifestVersion 为 1 或 2 的插件清单'));
  const { id, name } = identity(input);
  at('/version', () => check(typeof input.version === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(input.version), '版本号应形如 1.0.0'));
  const derivedFrom = input.derivedFrom === undefined ? {} : at('/derivedFrom', () => {
    const source = input.derivedFrom;
    shape(source, ['id', 'version'], '变体来源');
    at('/id', () => check(typeof source.id === 'string' && key.test(source.id) && source.id !== id, '变体必须使用不同于来源插件的 ID'));
    at('/version', () => check(typeof source.version === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(source.version), '请注明所依据的插件版本，例如 1.0.0'));
    return { derivedFrom: { id: source.id, version: source.version } };
  });
  const contributions = input.manifestVersion === 1 ? legacyManifest(input) : versionedManifest(input);
  return { manifestVersion: input.manifestVersion, id, name, version: input.version, description: string(input.description, 300, '说明'), ...derivedFrom, ...contributions };
}

export function url(value) {
  const source = string(value, 2048, '链接');
  if (!source) return '';
  let parsed;
  try { parsed = new URL(source); } catch { check(false, '请输入完整的网页链接'); }
  check(['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password, '仅支持 HTTP 或 HTTPS 网页链接');
  return source;
}

export function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

export function fieldValues(input, fields) {
  check(object(input), '自定义字段格式不正确');
  const values = Object.create(null);
  for (const field of fields) {
    const value = Object.hasOwn(input, field.id) ? input[field.id] : undefined;
    if (value === undefined || value === '' || value === null) {
      check(!field.required, `请填写${field.name}`);
      continue;
    }
    if (field.kind === 'text') values[field.id] = string(value, 2000, field.name);
    if (field.kind === 'url') values[field.id] = url(value);
    if (field.kind === 'number') {
      check(typeof value === 'number' && Number.isFinite(value), `${field.name}必须是数字`);
      values[field.id] = value;
    }
    if (field.kind === 'date') {
      check(date(value), `${field.name}格式不正确`);
      values[field.id] = value;
    }
    if (field.kind === 'select') {
      check(field.options.some(option => option.id === value), `${field.name}选项无效`);
      values[field.id] = value;
    }
    check(!field.required || values[field.id] !== '', `请填写${field.name}`);
  }
  return values;
}
