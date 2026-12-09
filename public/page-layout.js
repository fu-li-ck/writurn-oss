import { COLLECTION_TYPE, PAGE_LAYOUT } from './plugin-platform.js';
import { escapeHtml as escape } from './document-format.js';

export const LAYOUT_SOURCES = Object.freeze({ home: ['items'], library: ['items'], people: ['friends', 'shares'] });
export const LAYOUT_TEXT = Object.freeze({
  items: ['title', 'category', 'excerpt', 'recorded', 'status', 'tags'],
  friends: ['name', 'handle', 'state'],
  shares: ['title', 'sender', 'date', 'message'],
});
export const LAYOUT_COLORS = Object.freeze(['background', 'surface', 'text', 'accent', 'muted', 'line', 'tint', 'on-accent']);

export function layoutScope(shelf) {
  return shelf.startsWith('type:') ? `library:${shelf.slice(5)}` : 'library';
}

export function layoutTargetMatches(layout, scope) {
  const [surface, type] = scope.split(':');
  return layout.target.surface === surface && (!layout.target.type || layout.target.type === type);
}

export function layoutDependencies(registry, layout) {
  const target = layout.target.type;
  if (!target) return [];
  const type = registry.get(COLLECTION_TYPE, target);
  if (!type) return [{ path: '/target/type', code: 'layout-type-unavailable', message: `页面布局「${layout.name}」等待启用收藏类型 ${target}。` }];
  const missing = [];
  const visit = (node, path) => {
    if (node.kind === 'text' && node.bind?.startsWith('field:') && !type.fields.some(field => field.id === node.bind.slice(6))) {
      missing.push({ path: `${path}/bind`, code: 'layout-field-unavailable', message: `${target} 未提供布局「${layout.name}」需要的字段 ${node.bind.slice(6)}。` });
    }
    if (node.kind === 'repeat') visit(node.item, `${path}/item`);
    if (node.kind === 'canvas') node.boxes.forEach((box, i) => visit(box.node, `${path}/boxes/${i}/node`));
    node.children?.forEach((child, i) => visit(child, `${path}/children/${i}`));
  };
  visit(layout.tree, '/tree');
  return missing;
}

export function resolvePageLayout(registry, preferences, scope) {
  const inherited = scope.startsWith('library:') ? ['library'] : [];
  let unavailable = '';
  for (const candidate of [scope, ...inherited]) {
    const key = preferences[candidate];
    if (key === '') return { unavailable };
    if (key === undefined) continue;
    const layout = registry.get(PAGE_LAYOUT, key);
    if (layout && layoutTargetMatches(layout, scope) && !layoutDependencies(registry, layout).length) return { layout, unavailable };
    unavailable ||= key;
  }
  return { unavailable };
}

function color(value) {
  return value.startsWith('#') ? value : `var(--${value})`;
}

function styleAttributes(node, extra = {}) {
  const style = node.style || {};
  const properties = { ...extra };
  if (style.background !== undefined) properties.background = color(style.background);
  if (style.color !== undefined) properties.color = color(style.color);
  if (style.border !== undefined) properties.border = `1px solid ${color(style.border)}`;
  if (style.padding !== undefined) properties.padding = `${style.padding}px`;
  if (style.radius !== undefined) properties['border-radius'] = `${style.radius}px`;
  if (style.align !== undefined) properties['text-align'] = style.align;
  const value = Object.entries(properties).map(([key, value]) => `${key}:${value}`).join(';');
  return value ? ` style="${escape(value)}"` : '';
}

function gridVariables(node) {
  return { '--layout-columns': node.columns, '--layout-narrow-columns': node.narrowColumns, gap: `${node.gap}px` };
}

export function renderPageLayout(layout, sources) {
  const render = (node, values) => {
    const { kind } = node;
    const block = values ? 'span' : 'div';
    if (kind === 'slot') return sources[node.source].slot();
    if (kind === 'repeat') {
      const source = sources[node.source];
      if (!source.batches.length) return source.empty;
      const style = styleAttributes(node, gridVariables(node));
      const batches = source.batches.map(batch => {
        const cards = batch.rows.map(row => source.wrap(row, render(node.item, source.values(row)))).join('');
        return `${batch.name ? `<h3 class="layout-group-heading">${escape(batch.name)}</h3>` : ''}<div class="layout-grid"${style}>${cards}</div>`;
      });
      return `<div class="layout-batches">${batches.join('')}</div>`;
    }
    if (kind === 'text') {
      const value = node.bind ? values?.[node.bind] || node.fallback : node.text;
      return value ? `<span class="layout-text layout-text-${node.variant}"${styleAttributes(node)}>${escape(value)}</span>` : '';
    }
    if (kind === 'image') {
      const source = (node.bind && values?.[node.bind]) || (node.asset && layout.assets[node.asset]);
      const style = styleAttributes(node, { '--layout-ratio': node.ratio ?? 'auto', 'object-fit': node.fit });
      return source ? `<img class="layout-image"${style} src="${escape(source)}" alt="${escape(node.alt)}" loading="lazy">`
        : `<span class="layout-image layout-image-placeholder"${style}></span>`;
    }
    if (kind === 'canvas') {
      const boxes = node.boxes.map(box => `<${block} class="layout-box" style="left:${box.x}%;top:${box.y}%;width:${box.width}%;height:${box.height}%">${render(box.node, values)}</${block}>`);
      return `<${block} class="layout-canvas"${styleAttributes(node, { 'aspect-ratio': node.ratio })}>${boxes.join('')}</${block}>`;
    }
    const grid = kind === 'grid';
    const style = styleAttributes(node, grid ? gridVariables(node) : { gap: `${node.gap}px` });
    return `<${block} class="layout-${kind}"${style}>${node.children.map(child => render(child, values)).join('')}</${block}>`;
  };
  return `<div class="custom-page-layout" data-layout="${escape(layout.key)}">${render(layout.tree)}</div>`;
}
