import { PRESENTATION_EXTENSION } from './plugin-contracts.js';
import { escapeHtml as escape } from './document-format.js';

export function pageTitle(title, summary = '', actions = '', { className = '', titleId = '' } = {}) {
  return `<header class="page-heading${className ? ' ' + className : ''}">
    <div class="page-heading-copy">
      <h1${titleId ? ` id="${titleId}"` : ''}>${title}</h1>
      ${summary ? `<p>${summary}</p>` : ''}
    </div>
    ${actions ? `<div class="page-heading-actions">${actions}</div>` : ''}
  </header>`;
}

export function extensionShell(target, registry, preference, fallback, { editing = false, toolbar = '' } = {}) {
  const entries=registry.list(PRESENTATION_EXTENSION).filter(entry=>entry.target===target);
  const unavailable=preference&&!entries.some(entry=>entry.key===preference);
  const home = target === 'home';
  const controls = entries.length || preference ? `<div class="presentation-controls">
    <label>${home ? '首页展示' : '阅读展示'}<select data-extension-select><option value="">内置显示</option>${entries.map(entry => `<option value="${escape(entry.key)}" ${preference === entry.key ? 'selected' : ''}>${escape(entry.name)}</option>`).join('')}${unavailable ? `<option value="${escape(preference)}" selected>原扩展暂不可用</option>` : ''}</select></label>
    <button type="button" class="button secondary" data-action="apply-presentation" data-target="${target}">应用选择</button>
    <button type="button" class="button quiet" data-action="reset-presentation" data-target="${target}">恢复内置</button>
    <button type="button" class="button quiet" data-extension-pause hidden>暂停动效</button>
    <small>${home ? '选择后授权读取最多 60 件收藏的标题、分类与封面；不读取笔记。' : '选择后授权读取当前这篇正文的前 8 万字符；不读取其他条目。'}</small>
  </div>` : '';
  const navigation = home ? `<header class="home-utility">
    ${toolbar}
    <details class="home-settings">
      <summary>首页设置 <span aria-hidden="true">⌄</span></summary>
      <div class="home-settings-content">
        <div class="home-settings-actions">
          <button type="button" class="button quiet" data-action="home-inscription" aria-label="编辑首页题句">编辑题句</button>
          <button type="button" class="button quiet" data-action="toggle-home-editing">${editing ? '完成首页编辑' : '管理首页精选'}</button>
        </div>
        ${controls}
      </div>
    </details>
  </header>` : controls;
  return `<section class="presentation-host ${home && editing ? 'home-is-editing' : ''}" data-extension-target="${target}">
    ${navigation}
    ${home && editing ? '<p class="home-edit-notice">正在管理首页精选。展开分类挑选作品，完成后可在「首页设置」结束编辑。</p>' : ''}
    <p class="presentation-status" data-extension-status role="status">${unavailable?'扩展未启用或依赖未就绪，已使用内置显示。':''}</p>
    <div class="presentation-canvas" data-extension-canvas hidden></div><div data-extension-fallback>${fallback}</div></section>`;
}
