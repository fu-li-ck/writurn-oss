import { documentExcerpt, escapeHtml as esc } from './document-format.js';
import {
  ANNUAL_ART, ANNUAL_COMPONENTS, ANNUAL_FORMATS, ANNUAL_PAGE_STYLES, ANNUAL_TEXT_STYLES, readingNotesDeck, annualPresetDeck, addAnnualMedia, annualBlock, annualPage, copyAnnualPage, newAnnualDeck, readAnnualDeck,
  renderAnnualPage, renderAnnualWebsite, fitAnnualNotes,
} from './annual-report.js';

const choices = (entries, selected) => entries.map(([id, label]) =>
  `<option value="${esc(id)}"${id === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
const frames = { x: '左侧', y: '顶部', w: '宽度', h: '高度' };
const pageTemplates = { 'folio-cover': '刊物封面', 'folio-topics': '刊物书目', 'folio-end': '刊物手记', paper: '纸本年鉴封面', gallery: '主题展册封面',
  topics: '主题书单', letter: '年度手记', blank: '空白页' };
const previewFormats = [['web', '网页 3∶4'], ['story', '手机竖版 9∶16'], ['xhs', '小红书 3∶4'], ['moments', '朋友圈 1∶1']];
const constrain = (value, min, max) => Math.max(min, Math.min(max, Math.round(value * 100) / 100));

export function bindAnnualReport(element, notify) {
  const undo=[], redo=[];
  const selected = new Set();
  let clipboard = [], clipboardMedia = {}, draggedPage = '', suppressClick = false;
  const picked = () => currentPage()?.blocks.filter(block => selected.has(block.id)) || [];
  const bounds = blocks => {
    const x=Math.min(...blocks.map(b=>b.x)), y=Math.min(...blocks.map(b=>b.y));
    return {x,y,w:Math.max(...blocks.map(b=>b.x+b.w))-x,h:Math.max(...blocks.map(b=>b.y+b.h))-y};
  };
  let host, draft, deck, context, pageId, selectedId, page, view = 'edit', format = 'web', gesture, readingCount = 6, preset = 'notes', bookends = false;
  const currentPage = () => deck?.pages.find(entry => entry.id === pageId) ?? deck?.pages[0];
  const current = () => currentPage()?.blocks.find(block => block.id === selectedId);
  const canvas = () => host?.querySelector('[data-annual-canvas]');
  const position = block => `left:${block.x}%;top:${block.y}%;width:${block.w}%;height:${block.h}%;`;
  const resizeCanvas = () => {
    if (!host?.isConnected) { observer.disconnect(); return; }
    const node = canvas();
    // Scale the editing proof, keeping the document's logical size and export unchanged.
    if (node) node.style.setProperty('--annual-zoom', Math.max(.1, Math.min(2.4, (node.parentElement.clientWidth - 16) / 390)));
  };
  const observer = new ResizeObserver(resizeCanvas);

  function historyButtons() {
    if(!host) return;
    for(const [key,stack] of [['undo',undo],['redo',redo]]) {
      const button=host.querySelector('[data-annual-action="'+key+'"]');
      if(button) button.disabled=!stack.length;
    }
  }
  function remember() {
    const saved=historyState();
    if(undo.at(-1)?.signature!==saved.signature) {undo.push(saved); if(undo.length>15)undo.shift();}
    redo.length=0;
    historyButtons();
  }
  function historyState() {
    return {
      signature:JSON.stringify([deck.pages,Object.keys(deck.media)]),
      state:{pages:structuredClone(deck.pages),media:{...deck.media}},
    };
  }
  function restoreHistory(back) {
    const from=back?undo:redo, to=back?redo:undo;
    const current=historyState();
    let previous=from.pop();
    while(previous?.signature===current.signature) previous=from.pop();
    if(previous) {
      to.push(current); deck=previous.state;draft.annualDeck=deck;
      gesture=null;render();
    } else historyButtons();
  }

  function refreshFrame() {
    for(const block of picked()) {
      const region=canvas()?.querySelector(`[data-annual-block="${CSS.escape(block.id)}"]`);
      if(region) region.style.cssText=position(block);
    }
    const box = current();
    const frame = host.querySelector('.annual-frame');
    if (!box || !frame) return;
    frame.style.cssText = position(picked().length > 1 ? bounds(picked()) : box);
    for(const marker of canvas().querySelectorAll('[data-selection-outline]')) {
      const block=page.blocks.find(b=>b.id===marker.dataset.selectionOutline);
      if(block) marker.style.cssText=position(block);
    }
    for (const input of host.querySelectorAll('[data-annual-coordinate]')) input.value = box[input.dataset.annualCoordinate];
    const region = canvas()?.querySelector(`[data-annual-block="${CSS.escape(box.id)}"]`);
    if (region) region.style.cssText = position(box);
    fitAnnualNotes(canvas());
    showOverflow();
  }

  function showOverflow() {
    const note = host.querySelector('[data-annual-overflow]');
    if (!note || !canvas()) return;
    const scrolls = [...canvas().querySelectorAll('[data-annual-block]')].some(block =>
      block.scrollHeight > block.clientHeight + 2 || block.scrollWidth > block.clientWidth + 2);
    const shortened=page.blocks.filter(block=>block.type==='reading' && block.text &&
      canvas().querySelector('[data-annual-block="'+block.id+'"] .annual-note-copy p')?.textContent !== block.text).length;
    note.textContent = scrolls ? '有组件超出边框，请扩大组件或减少内容。' : shortened ? shortened+' 段文字按当前画幅节选，草稿保留完整文字。' : '';
  }

  function paintSlide() {
    const block = current();
    const multi=picked().length>1;
    canvas().innerHTML = renderAnnualPage(page, deck, context, { format, mode: format === 'web' ? 'web' : 'image' }) +
      (block && view==='edit' ? `${multi ? picked().map(b=>`<div class="annual-selection-outline" data-selection-outline="${b.id}" style="${position(b)}"></div>`).join('') : ''}<div class="annual-frame" style="${position(multi ? bounds(picked()) : block)}">
        <button type="button" data-annual-handle="move" aria-label="移动选中组件">${multi ? picked().length+' 个组件' : ANNUAL_COMPONENTS[block.type]}</button>
        ${multi ? '' : Object.entries({nw:'左上',n:'上',ne:'右上',e:'右',se:'右下',s:'下',sw:'左下',w:'左'}).map(([key,label])=>`<button type="button" class="annual-resize-handle" data-annual-handle="${key}" aria-label="从${label}调整尺寸"></button>`).join('')}</div>` : '');
    canvas().dataset.editing=String(view==='edit');
    fitAnnualNotes(canvas());
    document.fonts.ready.then(()=>{ if(host?.isConnected) {fitAnnualNotes(canvas() || host); showOverflow();} });
    showOverflow();
  }

  function field(label, key, value, { area = false, placeholder = '' } = {}) {
    const attributes = `data-annual-input="${key}" placeholder="${esc(placeholder)}"`;
    return `<label>${label}${area ? `<textarea ${attributes} rows="${key === 'full' ? 8 : 3}" maxlength="${key === 'full' ? 60000 : 4000}">${esc(value)}</textarea>` :
      `<input ${attributes} value="${esc(value)}" maxlength="${key === 'href' ? 2048 : 100}">`}</label>`;
  }
  const select = (label, key, entries, value) => `<label>${label}<select data-annual-input="${key}">${choices(entries, value)}</select></label>`;

  function blockFields(block) {
    if (block.type==='reading') {
      const related=context.writings?.get(block.source) || [];
      return select('书籍','source',context.items.map(item=>[item.id,item.title]),block.source || '')+
        select('文字类型','style',[['quote','摘录 · 宋体'],['body','评论 · 微软雅黑']],block.style || 'body')+
        `<label>取用关联记录<select data-reading-import><option value="">选择摘录或评论…</option>${choices(related.map(entry=>[entry.id,(entry.kind==='review'||entry.kind==='linked'?'评论':'记录')+' · '+(context.citations.find(item=>item.id===entry.id)?.title || '阅读笔记')]),'')}</select></label>`+
        field('文字','text',block.text,{area:true})+field('标签','tags',block.tags,{placeholder:'文学、重读、年度推荐'})+
        `<details class="surface-section annual-reading-type" data-annual-section="reading-style"${host.querySelector('[data-annual-section="reading-style"][open]')?' open':''}><summary>文字样式</summary>`+
        select('字号','readingScale',[['0.85','小字'],['1','标准'],['1.15','大字']],String(block.readingScale || 1))+
        select('行距','readingLeading',[['','跟随版式'],['1.55','紧凑'],['1.7','标准'],['1.9','宽松']],String(block.readingLeading || ''))+
        select('字体','readingFont',[['','跟随文字类型'],['yahei','微软雅黑'],['serif','宋体'],['system','跟随主题']],block.readingFont || '')+
        '<button type="button" class="button secondary" data-annual-action="apply-reading-style">应用到本页书目</button></details>';
    }
    const asset = deck.media[block.asset];
    const resource = type => `<label>${type === 'audio' ? '上传配乐' : '上传图片'}<input type="file" data-annual-media accept="${type === 'audio' ? 'audio/*,.m4a,.mp3,.wav,.ogg' : 'image/png,image/jpeg,image/webp,image/gif'}"></label>
      ${asset ? `<div class="annual-file"><span>${esc(asset.name)}</span><button class="button quiet" type="button" data-annual-action="clear-media">移除</button></div>` : ''}`;
    if (block.type === 'text') return select('文字来源', 'bind', [['', '自己写'], ['title', '报告标题']], block.bind || '') +
      select('样式', 'style', Object.entries(ANNUAL_TEXT_STYLES), block.style || 'body') +
      field('文字', 'text', block.text, { area: true });
    if (block.type === 'link') return field('入口标题', 'title', block.title) +
      field('说明', 'text', block.text, { area: true }) +
      field('打开地址', 'href', block.href, { placeholder: 'https://…、/items/收藏 ID 或 ./文件名.html' });
    if (block.type === 'cover') return select('图像来源', 'source', [
      ...Object.entries(ANNUAL_ART).map(([key, [label]]) => [key, label]),
      ...context.items.filter(item => item.cover).map(item => [`item:${item.id}`, item.title]),
    ], block.source || 'auto') + select('裁切', 'fit', [['cover', '填满'], ['contain', '完整显示']], block.fit || 'cover') +
      field('替代文字', 'title', block.title) + resource('cover');
    if (block.type === 'audio') return field('配乐名称', 'title', block.title) + resource('audio');
    if (block.type === 'summary') return select('摘要来源', 'bind', [['', '自己写'], ['summary', '工作室手记']], block.bind || '') +
      field('短摘要', 'text', block.text, { area: true }) + field('全文标题', 'title', block.title) +
      field('完整版 · Markdown', 'full', block.full, { area: true, placeholder: '长文将放在网页末尾，摘要链接到这里。' }) +
      field('已有全文链接', 'href', block.href, { placeholder: 'https://… 或 /items/收藏 ID' }) +
      select('链接到收藏', 'href', [['', '选择已有收藏…'], ...context.citations.map(item => [`/items/${item.id}`, item.title])], block.href || '');
    if (block.type === 'group') return select('封面排布','layout',[['','跟随版式'],['gallery','两列画廊']],block.layout || '')+field('主题名', 'title', block.title, { placeholder: '例如 哲学、文学、性别研究' }) +
      select('分组来源', 'source', [['all', '全部入选收藏'], ['manual', '自行选条目'], ...context.groups.map(group => [group.key, group.name])], block.source || 'all') +
      select('显示条数', 'limit', Array.from({ length: 12 }, (_, index) => [String(index + 1), `${index + 1} 条`]), String(block.limit || 6)) +
      (block.source === 'manual' ? `<label>筛选收藏<input type="search" data-annual-filter></label><div class="annual-members">
        ${context.items.map(item => `<label><input type="checkbox" data-annual-member value="${esc(item.id)}"${block.members?.includes(item.id) ? ' checked' : ''}>${esc(item.title)}</label>`).join('') || '<p>请先从左侧选入收藏。</p>'}</div>` : '');
    return '';
  }

  function render() {
    host.classList.toggle('annual-proof-mode',view==='proof');
    page = currentPage();
    pageId = page.id;
    if(!selectedId) selected.clear();
    for(const id of selected) if(!page.blocks.some(b=>b.id===id)) selected.delete(id);
    if(selectedId && page.blocks.some(b=>b.id===selectedId)) selected.add(selectedId);
    else selectedId=[...selected][0] || '';
    const block = current();
    const opened = new Set([...host.querySelectorAll('[data-annual-section][open]')].map(el => el.dataset.annualSection));
    const section = (key, title) => `<details class="surface-section" data-annual-section="${key}"${opened.has(key) ? ' open' : ''}><summary>${title}</summary>`;
    const presetCopy={notes:'书封配摘录或评论，书名居中，标签留在封面上。',gallery:'完整封面网格，适合书目回顾、片单和收藏选辑。'};
    host.innerHTML = `<div class="annual-preset-bar">
      <div class="annual-preset-intro"><strong>版式预设</strong><small>${presetCopy[preset]}</small></div>
      <label>模板<select data-annual-preset>${choices([['notes','封面与手记'],['gallery','封面画廊']],preset)}</select></label>
      <label>每页<select data-reading-count>${choices([['5','5 项'],['6','6 项']],String(readingCount))}</select></label>
      <label class="annual-bookends"><input type="checkbox" data-annual-bookends${bookends?' checked':''}>添加封面及卷尾<small>填写手记后生成卷尾</small></label>
      <button class="button secondary" data-annual-action="reading-preset"${context.items.length ? '' : ' disabled'}>套用预设</button></div>
    <div class="annual-composer-bar">
      <div class="annual-actions"><button class="button ${view === 'edit' ? 'secondary' : 'quiet'}" data-annual-view="edit">编辑画布</button>
      <button class="button ${view === 'proof' ? 'secondary' : 'quiet'}" data-annual-view="proof">单页预览</button>
      <button class="button ${view === 'web' ? 'secondary' : 'quiet'}" data-annual-view="web">完整网页预览</button></div>
      <div class="annual-actions annual-history"><button type="button" class="button quiet" data-annual-action="undo">撤销</button><button type="button" class="button quiet" data-annual-action="redo">重做</button></div>
      ${section('files', '布局文件')}<div class="annual-actions"><button class="button quiet" data-download="annual-draft">下载布局</button>
      <button class="button quiet" data-download="annual-spec">组件规范</button>
      <label class="button secondary annual-upload">导入布局<input type="file" accept=".json,application/json" data-annual-import></label></div></details>
    </div>${view === 'web' ? `<div class="annual-web-preview">${renderAnnualWebsite(deck, context)}</div>` : `
    <div class="annual-pages" role="group" aria-label="报告页面">${deck.pages.map((entry, index) =>
      `<button type="button" class="annual-page-choice" draggable="true" title="拖动调整页面顺序" data-annual-page="${entry.id}" aria-pressed="${entry.id === pageId}"><span>${index + 1}</span>${esc(entry.name)}</button>`).join('')}</div>
    ${section('pages', '页面管理')}<div class="annual-actions annual-page-tools">
      <select aria-label="添加页面的模板" data-annual-template>${choices(Object.entries(pageTemplates), 'folio-topics')}</select>
      <button class="button secondary" data-annual-action="add-page">添加页</button>
      <button class="button quiet" data-annual-action="group-pages"${context.groups.some(group => group.items.length) ? '' : ' disabled'}>按分组建页</button>
      <button class="button quiet" data-annual-action="copy-page">复制页</button>
      <button class="button quiet" data-annual-action="page-up" aria-label="页面前移"${page === deck.pages[0] ? ' disabled' : ''}>↑</button>
      <button class="button quiet" data-annual-action="page-down" aria-label="页面后移"${page === deck.pages.at(-1) ? ' disabled' : ''}>↓</button>
      <button class="button quiet" data-annual-action="delete-page"${deck.pages.length === 1 ? ' disabled' : ''}>删页</button>
    </div></details>
    <div class="annual-compose-grid">
      <div class="annual-stage">
        <div class="annual-stage-tools"><div class="annual-page-step"><button type="button" class="button quiet" aria-label="上一页" data-annual-action="previous-page"${page===deck.pages[0]?' disabled':''}>←</button><span>${deck.pages.indexOf(page)+1} / ${deck.pages.length}</span><button type="button" class="button quiet" aria-label="下一页" data-annual-action="next-page"${page===deck.pages.at(-1)?' disabled':''}>→</button></div><label>画布预览<select data-annual-format>${choices(previewFormats, format)}</select></label></div>
        ${view==='edit' ? `<div class="annual-object-tools" aria-label="组件操作"><span>${selected.size ? '已选 '+selected.size+' 项' : '拖动组件 · 空白处框选'}</span><button class="button quiet" data-annual-command="duplicate"${selected.size?'':' disabled'}>复制</button><button class="button quiet" data-annual-command="delete"${selected.size?'':' disabled'}>删除</button><details class="surface-section"><summary>排列与快捷键</summary><div class="annual-arrange-tools">${Object.entries({left:'左对齐',center:'水平居中',right:'右对齐',top:'顶对齐',middle:'垂直居中',bottom:'底对齐',horizontal:'横向等间距',vertical:'纵向等间距'}).map(([key,label])=>`<button class="button secondary" data-annual-command="${key}"${selected.size && (!['horizontal','vertical'].includes(key) || selected.size>=3)?'':' disabled'}>${label}</button>`).join('')}</div><p>单选对齐页面，多选对齐选区。Shift 点击多选；方向键微调，Shift 加速；Ctrl/⌘ C、V、D 复制粘贴；Z 撤销，Shift Z 重做；Delete 删除，Esc 取消选择。拖动时吸附边缘与中心，Alt 暂停吸附。</p></details></div>` : ''}
        <div class="annual-canvas" data-annual-canvas tabindex="0" role="group" aria-label="报告编辑画布"></div>
        <p class="annual-overflow" role="status" data-annual-overflow></p>
      </div>
      <aside class="annual-inspector" aria-label="组件设置">
        <label>页面名称<input data-annual-page-name value="${esc(page.name)}" maxlength="60"></label>
        <label>页面样式<select data-annual-style>${choices(Object.entries(ANNUAL_PAGE_STYLES), page.style)}</select></label>
        ${section('components', '添加组件')}<div class="annual-actions annual-component-palette" aria-label="添加组件">${Object.entries(ANNUAL_COMPONENTS).map(([type, label]) =>
          `<button type="button" class="button secondary" data-annual-add="${type}">＋${label}</button>`).join('')}</div>
        </details>${section('layers', '图层与位置')}<div class="annual-layer-list">${page.blocks.map((entry, index) =>
          `<button class="button quiet" type="button" data-annual-select="${entry.id}" aria-pressed="${entry.id === selectedId}">${index + 1}. ${ANNUAL_COMPONENTS[entry.type]}${entry.title ? ` · ${esc(entry.title)}` : ''}</button>`).join('')}</div>
        ${block ? `<div class="annual-actions">
          <button class="button quiet" data-annual-action="layer-up"${selected.has(page.blocks.at(-1)?.id) ? ' disabled' : ''}>上移图层</button>
          <button class="button quiet" data-annual-action="layer-down"${selected.has(page.blocks[0]?.id) ? ' disabled' : ''}>下移图层</button>
          <button class="button quiet" data-annual-action="delete-block">删除组件</button>
        </div>
        <div class="annual-coordinates">${Object.entries(frames).map(([key, label]) =>
          `<label>${label}%<input type="number" min="0" max="100" step=".01" data-annual-coordinate="${key}" value="${block[key]}"></label>`).join('')}</div>
        ` : ''}</details>
        ${selected.size>1 ? '<p class="annual-selection-hint">已选择多个组件，可一起拖动、对齐、复制或删除。单独选择一个组件编辑内容。</p>' : block ? blockFields(block) : '<p class="annual-selection-hint">点击画布中的书封或文字，修改该组件的内容与样式。</p>'}
      </aside>
    </div>`}`;
    fitAnnualNotes(host);
    historyButtons();
    observer.disconnect();
    if (view !== 'web') {
      paintSlide();
      resizeCanvas();
      observer.observe(canvas().parentElement);
    }
  }

  const active = target => Boolean(host?.isConnected && target.closest('[data-annual-composer]') === host);
  function selectBlock(id) {
    selected.clear();
    if(id) selected.add(id);
    selectedId = id;
    render();
  }
  function swap(list, item, delta) {
    const at = list.indexOf(item);
    const target = at + delta;
    if (target >= 0 && target < list.length) [list[at], list[target]] = [list[target], list[at]];
  }

  element.addEventListener('click', event => {
    const { target } = event;
    if (!active(target)) return;
    if(suppressClick && target.closest('[data-annual-canvas]')) {suppressClick=false;event.preventDefault();return;}
    const fullLink = target.closest('.annual-canvas a[href^="#annual-"]');
    if (fullLink) {
      event.preventDefault();
      const destination = fullLink.getAttribute('href').slice(1);
      view = 'web'; render();
      document.getElementById(destination)?.scrollIntoView({ block: 'start' });
      return;
    }
    const button = target.closest('button');
    const action = button?.dataset.annualAction;
    if(button?.dataset.annualCommand) {command(button.dataset.annualCommand);return;}
    if(action==='undo' || action==='redo') {restoreHistory(action==='undo');return;}
    if(action==='previous-page' || action==='next-page') {
      const next=deck.pages[deck.pages.indexOf(page)+(action==='next-page'?1:-1)];
      if(next) {pageId=next.id;selectedId='';render();}
      return;
    }
    if(action==='apply-reading-style') {
      remember();
      const {readingScale,readingLeading,readingFont}=current();
      page.blocks.filter(block=>block.type==='reading').forEach(block=>Object.assign(block,{readingScale,readingLeading,readingFont}));
      render();return;
    }
    if(button?.dataset.annualAdd || action) remember();
    if (button?.dataset.annualView) { view = button.dataset.annualView; render(); return; }
    if (button?.dataset.annualPage) { pageId = button.dataset.annualPage; selectBlock(''); return; }
    if (button?.dataset.annualAdd) {
      const type = button.dataset.annualAdd;
      const block = annualBlock(type, type === 'text' ? { text: '输入文字', style: 'body' } : {});
      page.blocks.push(block);
      selectBlock(block.id);
      return;
    }
    if (button?.dataset.annualSelect) {
      const id=button.dataset.annualSelect;
      if(event.shiftKey) {selected.has(id)?selected.delete(id):selected.add(id);selectedId=[...selected].at(-1)||'';render();}
      else selectBlock(id);
      return;
    }
    if (action==='reading-preset') {
      if(!window.confirm('按所选预设重新编排当前入选收藏？可先保存草稿，套用后也可撤销。')) return;
      deck=annualPresetDeck(preset,context,readingCount,{bookends});
      draft.annualDeck=deck;
      pageId='';selectedId='';view='edit';render();
    } else if (action === 'add-page' || action === 'copy-page') {
      const next = action === 'copy-page' ? copyAnnualPage(page) : annualPage(host.querySelector('[data-annual-template]').value);
      deck.pages.splice(deck.pages.indexOf(page) + 1, 0, next);
      pageId = next.id;
      selectBlock('');
    } else if (action === 'group-pages') {
      const pages = context.groups.filter(group => group.items.length).map(group => ({ ...annualPage('folio-topics', { group: group.key }), name: group.name }));
      deck.pages.push(...pages);
      if (pages.length) pageId = pages[0].id;
      selectBlock('');
    } else if (action === 'delete-page' && deck.pages.length > 1) {
      const at = deck.pages.indexOf(page);
      deck.pages.splice(at, 1);
      pageId = deck.pages[Math.min(at, deck.pages.length - 1)].id;
      selectBlock('');
    } else if (action === 'page-up' || action === 'page-down') {
      swap(deck.pages, page, action === 'page-up' ? -1 : 1);
      render();
    } else if (action === 'layer-up' || action === 'layer-down') {
      const moving=picked(), up=action==='layer-up';
      for(const block of up ? moving.reverse() : moving) swap(page.blocks, block, up ? 1 : -1);
      render();
    } else if (action === 'delete-block') {
      page.blocks = page.blocks.filter(block => !selected.has(block.id));
      selectBlock('');
    } else if (action === 'clear-media') {
      current().asset = '';
      render();
    } else {
      const box = target.closest('[data-annual-block]');
      if (view === 'edit' && box && !target.closest('a, audio')) selectBlock(box.dataset.annualBlock);
    }
  });

  element.addEventListener('focusin', ({target})=>{
    if(active(target) && target.matches('[data-annual-input],[data-annual-coordinate],[data-annual-page-name]')) remember();
  });
  element.addEventListener('input', ({ target }) => {
    if (!active(target)) return;
    if (target.hasAttribute('data-annual-filter')) {
      const term = target.value.trim().toLocaleLowerCase();
      for (const label of host.querySelectorAll('.annual-members label')) label.hidden = !label.textContent.toLocaleLowerCase().includes(term);
      return;
    }
    const key = target.dataset.annualInput;
    if (key && target.matches('input[type="text"], input:not([type]), textarea')) {
      current()[key] = target.value;
      paintSlide();
    }
  });

  element.addEventListener('change', async ({ target }) => {
    if (!active(target)) return;
    try {
      const block = current();
      if(target.hasAttribute('data-annual-preset')) {preset=target.value;render();return;}
      if(target.hasAttribute('data-annual-bookends')) {bookends=target.checked;return;}
      if(target.hasAttribute('data-reading-count')) {readingCount=Number(target.value);return;}
      if(target.matches('[data-annual-style],[data-annual-member],[data-annual-input]')) remember();
      if(target.hasAttribute('data-reading-import')) {
        const writing=context.citations.find(item=>item.id===target.value);
        if(writing) {
          remember();block.text=documentExcerpt(writing.body,writing.bodyFormat);
          const entry=context.writings?.get(block.source)?.find(entry=>entry.id===writing.id);
          block.style=entry?.kind==='underline'?'quote':'body';render();
        }
      } else if (target.hasAttribute('data-annual-page-name')) { page.name = target.value.trim() || '报告页'; render(); }
      else if (target.hasAttribute('data-annual-style')) { page.style = target.value; paintSlide(); }
      else if (target.hasAttribute('data-annual-format')) { format = target.value; paintSlide(); }
      else if (target.hasAttribute('data-annual-coordinate')) {
        const { annualCoordinate: key } = target.dataset;
        const max = { x: 100 - block.w, y: 100 - block.h, w: 100 - block.x, h: 100 - block.y };
        block[key] = constrain(Number.isFinite(target.valueAsNumber) ? target.valueAsNumber : block[key], key === 'w' || key === 'h' ? 1 : 0, max[key]);
        refreshFrame();
      } else if (target.hasAttribute('data-annual-member')) {
        const members = new Set(block.members);
        if (target.checked) members.add(target.value);
        else members.delete(target.value);
        block.members = [...members];
        paintSlide();
      } else if (target.dataset.annualInput && target.matches('select')) {
        const key = target.dataset.annualInput;
        block[key] = ['limit','readingScale','readingLeading'].includes(key) ? Number(target.value) || undefined : target.value;
        if (key === 'source' && block.type === 'cover') block.asset = '';
        render();
        host.querySelector('[data-annual-input="'+key+'"]')?.focus({preventScroll:true});
      } else if (target.hasAttribute('data-annual-media') && target.files[0]) {
        remember();
        const targetDeck = deck;
        const asset = await addAnnualMedia(targetDeck, target.files[0], block.type);
        block.asset = asset;
        if (targetDeck === deck && host.isConnected) render();
      } else if (target.hasAttribute('data-annual-import') && target.files[0]) {
        const file = target.files[0];
        target.value = '';
        if (file.size > 64 * 1024 * 1024) throw new Error('布局文件需小于 64 MB。');
        if (!window.confirm('用导入的布局替换当前年报草稿？')) return;
        remember();
        const targetDraft = draft;
        const imported = readAnnualDeck(JSON.parse(await file.text()));
        targetDraft.annualDeck = imported;
        if (targetDraft === draft && host.isConnected) {
          deck = imported; pageId = ''; selectedId = ''; view = 'edit'; render();
        }
      }
    } catch (error) { notify(error.message, true); }
  });


  element.addEventListener('dragstart',event=>{
    const tab=event.target.closest('[data-annual-page]');if(!active(event.target)||!tab)return;
    draggedPage=tab.dataset.annualPage;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',draggedPage);
  });
  element.addEventListener('dragover',event=>{if(active(event.target)&&draggedPage&&event.target.closest('[data-annual-page]')){event.preventDefault();event.dataTransfer.dropEffect='move';}});
  element.addEventListener('drop',event=>{
    const tab=event.target.closest('[data-annual-page]');if(!active(event.target)||!tab||!draggedPage)return;
    event.preventDefault();const from=deck.pages.findIndex(p=>p.id===draggedPage),to=deck.pages.findIndex(p=>p.id===tab.dataset.annualPage);draggedPage='';
    if(from<0||to<0||from===to)return;remember();const [moved]=deck.pages.splice(from,1);deck.pages.splice(to,0,moved);render();
  });
  element.addEventListener('dragend',()=>{draggedPage='';});
  function moveBlocks(blocks, dx, dy) {
    const area=bounds(blocks);
    dx=constrain(dx,-area.x,100-area.x-area.w);dy=constrain(dy,-area.y,100-area.y-area.h);
    blocks.forEach(b=>{const live=page.blocks.find(item=>item.id===b.id);Object.assign(live,{x:b.x+dx,y:b.y+dy});});
  }
  function command(action) {
    const blocks=picked();
    if(action==='copy') {clipboard=structuredClone(blocks);clipboardMedia=Object.fromEntries(blocks.filter(b=>b.asset&&deck.media[b.asset]).map(b=>[b.asset,deck.media[b.asset]]));return;}
    if(action==='duplicate') {clipboard=structuredClone(blocks);clipboardMedia=Object.fromEntries(blocks.filter(b=>b.asset&&deck.media[b.asset]).map(b=>[b.asset,deck.media[b.asset]]));}
    if(['paste','duplicate'].includes(action)) {
      if(!clipboard.length)return;
      remember();Object.assign(deck.media,clipboardMedia);const copies=clipboard.map(b=>({...structuredClone(b),id:annualBlock(b.type).id}));
      const area=bounds(copies);copies.forEach(b=>{b.x+=Math.min(2,100-area.x-area.w);b.y+=Math.min(2,100-area.y-area.h);});
      page.blocks.push(...copies);selected.clear();copies.forEach(b=>selected.add(b.id));selectedId=copies.at(-1).id;
    } else {
      if(!blocks.length)return;
      if(['horizontal','vertical'].includes(action)&&blocks.length<3)return;
      remember();
      if(action==='delete') {page.blocks=page.blocks.filter(b=>!selected.has(b.id));selected.clear();selectedId='';}
      else if(['horizontal','vertical'].includes(action)) {
        const axis=action==='horizontal'?'x':'y',size=axis==='x'?'w':'h';
        const sorted=[...blocks].sort((a,b)=>a[axis]-b[axis]);
        const first=sorted[0][axis],end=Math.max(...sorted.map(b=>b[axis]+b[size]));
        const gap=(end-first-sorted.reduce((sum,b)=>sum+b[size],0))/(sorted.length-1);
        if(gap<0){notify('选区空间不足，请先拉开组件间距。',true);return;}
        let at=first;sorted.forEach(b=>{b[axis]=at;at+=b[size]+gap;});
      } else {
        const area=blocks.length===1?{x:0,y:0,w:100,h:100}:bounds(blocks);
        blocks.forEach(b=>{
          if(action==='left')b.x=area.x;if(action==='right')b.x=area.x+area.w-b.w;
          if(action==='center')b.x=area.x+(area.w-b.w)/2;
          if(action==='top')b.y=area.y;if(action==='bottom')b.y=area.y+area.h-b.h;
          if(action==='middle')b.y=area.y+(area.h-b.h)/2;
        });
      }
    }
    render();canvas()?.focus({preventScroll:true});
  }
  element.addEventListener('keydown',event=>{
    if(!active(event.target)||view!=='edit'||event.target.closest('input,textarea,select,[contenteditable=true]'))return;
    if(!event.target.closest('[data-annual-canvas],.annual-object-tools,.annual-layer-list'))return;
    const key=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
    if(mod&&['z','y'].includes(key)){event.preventDefault();restoreHistory(key==='z'&&!event.shiftKey);canvas()?.focus({preventScroll:true});return;}
    if(mod&&['c','v','d','a'].includes(key)) {
      event.preventDefault();if(key==='a'){selected.clear();page.blocks.forEach(b=>selected.add(b.id));selectedId=page.blocks[0]?.id||'';render();canvas()?.focus({preventScroll:true});}
      else command({c:'copy',v:'paste',d:'duplicate'}[key]);return;
    }
    if(key==='escape'){event.preventDefault();selectedId='';render();canvas()?.focus({preventScroll:true});return;}
    if(['delete','backspace'].includes(key)){event.preventDefault();command('delete');return;}
    if(['arrowleft','arrowright','arrowup','arrowdown'].includes(key)&&picked().length){
      event.preventDefault();if(!event.repeat)remember();const rect=canvas().getBoundingClientRect(),step=event.shiftKey?10:1;
      moveBlocks(structuredClone(picked()),(key==='arrowleft'?-step:key==='arrowright'?step:0)*100/rect.width,(key==='arrowup'?-step:key==='arrowdown'?step:0)*100/rect.height);refreshFrame();
    }
  });
  element.addEventListener('pointerdown',event=>{
    if(!active(event.target)||view!=='edit'||!event.isPrimary||event.button!==0||!event.target.closest('[data-annual-canvas]'))return;
    if(event.target.closest('audio'))return;
    event.preventDefault();suppressClick=true;
    const handle=event.target.closest('[data-annual-handle]'),region=event.target.closest('[data-annual-block]');
    const node=canvas(),rect=node.getBoundingClientRect();
    if(region&&!handle){
      const id=region.dataset.annualBlock;
      if(event.shiftKey){selected.has(id)?selected.delete(id):selected.add(id);selectedId=[...selected].at(-1)||'';render();canvas()?.focus({preventScroll:true});return;}
      if(!selected.has(id)){selected.clear();selected.add(id);}selectedId=id;
    }
    const mode=handle?.dataset.annualHandle || (region?'move':'marquee');
    if(mode==='marquee'&&!event.shiftKey){selected.clear();selectedId='';}
    gesture={id:event.pointerId,mode,start:structuredClone(picked()),x:event.clientX,y:event.clientY,rect,moved:false,before:historyState(),base:new Set(selected)};
    paintSlide();node.focus({preventScroll:true});node.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove',event=>{
    if(gesture?.id!==event.pointerId||!host?.isConnected)return;
    const g=gesture,rect=g.rect;let dx=(event.clientX-g.x)*100/rect.width,dy=(event.clientY-g.y)*100/rect.height;
    if(!g.moved&&Math.hypot(event.clientX-g.x,event.clientY-g.y)<3)return;
    if(!g.moved&&g.mode!=='marquee')remember();g.moved=true;
    canvas().querySelectorAll('.annual-snap-guide,.annual-marquee').forEach(el=>el.remove());
    if(g.mode==='marquee'){
      const x=(Math.min(g.x,event.clientX)-rect.x)*100/rect.width,y=(Math.min(g.y,event.clientY)-rect.y)*100/rect.height;
      const box={x,y,w:Math.abs(dx),h:Math.abs(dy)};selected.clear();g.base.forEach(id=>selected.add(id));
      page.blocks.filter(b=>b.x<box.x+box.w&&b.x+b.w>box.x&&b.y<box.y+box.h&&b.y+b.h>box.y).forEach(b=>selected.add(b.id));
      selectedId=[...selected].at(-1)||'';paintSlide();const marker=document.createElement('div');marker.className='annual-marquee';marker.style.cssText=position(box);canvas().append(marker);return;
    }
    if(!g.start.length)return;
    if(g.mode==='move'){
      const area=bounds(g.start),others=page.blocks.filter(b=>!selected.has(b.id));
      const guides=[];
      if(!event.altKey)for(const [axis,size,delta,pixels] of [['x','w',dx,rect.width],['y','h',dy,rect.height]]){
        const targets=[0,50,100,...others.flatMap(b=>[b[axis],b[axis]+b[size]/2,b[axis]+b[size]])];let best=6*100/pixels,adjust=0,line;
        for(const anchor of [area[axis],area[axis]+area[size]/2,area[axis]+area[size]])for(const value of targets){const gap=value-anchor-delta;if(Math.abs(gap)<best){best=Math.abs(gap);adjust=gap;line=value;}}
        if(line!==undefined){if(axis==='x')dx+=adjust;else dy+=adjust;guides.push([axis,line]);}
      }
      moveBlocks(g.start,dx,dy);refreshFrame();
      for(const [axis,line] of guides){const guide=document.createElement('div');guide.className='annual-snap-guide '+axis;guide.style[axis==='x'?'left':'top']=line+'%';canvas().append(guide);}
    }else{
      const b=g.start[0],live=page.blocks.find(v=>v.id===b.id),mode=g.mode;
      let left=b.x,right=b.x+b.w,top=b.y,bottom=b.y+b.h;
      if(mode.includes('w'))left=constrain(left+dx,0,right-1);if(mode.includes('e'))right=constrain(right+dx,left+1,100);
      if(mode.includes('n'))top=constrain(top+dy,0,bottom-1);if(mode.includes('s'))bottom=constrain(bottom+dy,top+1,100);
      Object.assign(live,{x:left,y:top,w:right-left,h:bottom-top});refreshFrame();
    }
  });
  function endGesture(event){
    if(gesture?.id!==event.pointerId)return;
    const g=gesture;gesture=null;
    if(event.type==='pointercancel'&&g.moved&&g.mode!=='marquee'){deck=g.before.state;draft.annualDeck=deck;}
    render();canvas()?.focus({preventScroll:true});
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])element.addEventListener(type,endGesture);

  return {
    mount(wrapper, settings, values) {
      const changed=draft!==settings;
      gesture = null;
      host = wrapper;
      context = values;
      if (changed) {
        undo.length=0;redo.length=0;selected.clear();clipboard=[];clipboardMedia={};
        pageId = settings.annualDeck?.pages[settings.annualPage?.index]?.id ?? '';
        selectedId = '';
        view = 'edit';
        format = Object.hasOwn(ANNUAL_FORMATS, settings.annualPage?.format) ? settings.annualPage.format : 'web';
      }
      draft = settings;
      deck = settings.annualDeck ??= newAnnualDeck(context);
      if(changed) {
        preset=deck.pages.some(page=>page.blocks.some(block=>block.type==='reading'))?'notes':'gallery';
        bookends=deck.pages.some(page=>page.name==='年鉴封面');
      }
      render();
    },
    pageId: () => currentPage()?.id,
    pageIndex: () => ({ index: deck?.pages.indexOf(currentPage()) ?? 0, format }),
  };
}
