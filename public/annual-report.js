import { documentDestination, documentExcerpt, escapeHtml as esc, MARKDOWN, renderDocument } from './document-format.js';

export const ANNUAL_COMPONENTS = { text: '文本框', cover: '封面', group: '分组框', summary: '摘要与全文', link: '阅读入口', audio: '配乐', metrics: '统计', reading: '封面与手记' };
export const ANNUAL_PAGE_STYLES = { paper: '纸本年鉴', gallery: '主题展册', folio: '阅读刊物 · 纸白', 'folio-ink': '阅读刊物 · 墨黑', 'folio-notes': '封面与手记 · 纯白' };
export const ANNUAL_TEXT_STYLES = { heading: '标题', body: '正文', quote: '引文', caption: '题注' };
export const ANNUAL_ART = {
  auto: ['跟随收藏类型', ''], almanac: ['纸本山水', '/assets/almanac.webp'], editorial: ['留藏拼贴', '/assets/editorial.webp'],
  forest: ['森林', '/assets/forest.webp'], coast: ['海岸', '/assets/coast.webp'], journal: ['手记', '/assets/journal.webp'],
  folio: ['时祷书 · 大都会艺术博物馆', '/assets/folio.webp'],
};
export const ANNUAL_FORMATS = {
  story: { width: 1080, height: 1920 },
  xhs: { width: 1080, height: 1440 },
  moments: { width: 1080, height: 1080 },
};
let serial = 0;
const id = prefix => `${prefix}-${Date.now().toString(36)}-${++serial}`;
const within = (value, min, max) => Math.max(min, Math.min(max, value));
const valueText = value => typeof value === 'string' ? value : '';
const cut = (value, length) => valueText(value).slice(0, length);
const imageData = /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i;
const audioData = /^data:audio\/(?:mpeg|mp4|ogg|wav|webm|aac|x-wav);base64,[a-z0-9+/=]+$/i;

export function annualBlock(type, fields = {}) {
  return { id: id('block'), type, x: 9, y: 9, w: 82, h: type === 'audio' ? 15 : 32, ...fields };
}

export function annualPage(template = 'blank', { group = '' } = {}) {
  const at = (type, x, y, w, h, fields = {}) => annualBlock(type, { x, y, w, h, ...fields });
  const title = at('text', 8, 8, 84, 26, { bind: 'title', style: 'heading' });
  const cover = at('cover', 8, 36, 84, 47, { source: 'auto' });
  const stats = at('metrics', 8, 85, 84, 10);
  const configs = {
    paper: () => [title, cover, stats],
    gallery: () => [
      at('cover', 0, 0, 100, 54, { source: 'auto' }),
      at('text', 8, 56, 84, 19, { bind: 'title', style: 'heading' }),
      at('summary', 8, 76, 84, 20, { bind: 'summary' }),
    ],
    topics: () => [at('group', 7, 8, 86, 84, { source: group || 'all', limit: 6 })],
    'folio-cover': () => [
      at('text', 8, 7, 84, 8, { text: '留藏  /  年度收藏刊物', style: 'caption' }),
      at('text', 8, 16, 84, 18, { bind: 'title', style: 'heading' }),
      at('cover', 8, 37, 84, 42, { source: 'folio', fit: 'contain', title: '大都会艺术博物馆馆藏《时祷书》' }),
      at('metrics', 8, 85, 84, 10),
    ],
    'folio-topics': () => [
      at('text', 8, 8, 84, 8, { text: '留藏  /  年度收藏刊物', style: 'caption' }),
      at('group', 6, 17, 88, 77, { source: group || 'all', limit: 8 }),
    ],
    'folio-end': () => [
      at('text', 8, 8, 84, 8, { text: '留藏  /  年度收藏刊物', style: 'caption' }),
      at('text', 8, 20, 84, 15, { text: '年度手记', style: 'heading' }),
      at('summary', 8, 38, 84, 35, { bind: 'summary' }),
      at('link', 8, 77, 84, 19),
    ],
    letter: () => [
      at('text', 8, 8, 84, 20, { text: '年度手记', style: 'heading' }),
      at('summary', 8, 32, 84, 44, { bind: 'summary' }),
      at('audio', 8, 81, 84, 13),
    ],
    blank: () => [],
  };
  return { id: id('page'), name: ({ paper: '年鉴封面', gallery: '展册封面', topics: '主题书单',
    'folio-cover': '刊物封面', 'folio-topics': '刊物书目', 'folio-end': '刊物手记', letter: '年度手记', blank: '空白页' })[template],
    style: ({ gallery: 'gallery', 'folio-cover': 'folio-notes', 'folio-topics': 'folio-notes', 'folio-end': 'folio-notes' })[template] || 'paper', blocks: configs[template]() };
}

export function newAnnualDeck(context) {
  if(context) return annualPresetDeck('gallery',context,6,{bookends:true});
  return { pages: [annualPage('folio-cover'), annualPage('folio-topics'), annualPage('folio-end')], media: {} };
}

export function readingNotesDeck(context, count = 6) {
  const capacity = [3,4,5,6].includes(Number(count)) ? Number(count) : 6;
  const pages = [];
  for (let start=0; start<context.items.length; start+=capacity) {
    const items=context.items.slice(start,start+capacity);
    // Keep the final page useful by balancing short remainders across the last two pages.
    pages.push(items);
  }
  const minimum=capacity>=5 ? 5 : 3;
  if (pages.length>1 && pages.at(-1).length<minimum) {
    while(pages.at(-1).length<minimum && pages.at(-2).length>minimum) pages.at(-1).unshift(pages.at(-2).pop());
    const last=pages.at(-1),previous=pages.at(-2);
    if(last.length<minimum && last.length+previous.length<=capacity) {
      pages.pop();previous.push(...last);
    }
  }
  return { media:{}, pages:pages.map((items,index) => ({
    id:id('page'), name:'封面与手记 · '+(index+1), style:'folio-notes',
    blocks:[
      annualBlock('text',{x:7,y:4,w:86,h:5,text:context.year ? context.year+' · 阅读手记' : context.title || '我的阅读手记',style:'caption'}),
      ...items.map((item,row)=>{
        const candidates=context.writings?.get(item.id) || [];
        const first=candidates.find(entry=>entry.kind!=='linked' && entry.kind!=='review') || candidates[0];
        const writing=first && context.citations.find(entry=>entry.id===first.id);
        return annualBlock('reading',{x:6,y:10+row*(83/items.length),w:88,h:83/items.length-1.5,
          source:item.id,style:first && !['review','linked','thought'].includes(first.kind) ? 'quote':'body',
          text:writing ? documentExcerpt(writing.body,writing.bodyFormat) : '',
          tags:(item.tags || []).join('、')});
      }),
      annualBlock('text',{x:7,y:95,w:86,h:3,text:String(index+1).padStart(2,'0')+' / '+String(pages.length).padStart(2,'0')+'　留藏 · 年度阅读',style:'caption'})
    ]
  }))};
}

export function annualPresetDeck(preset, context, count=6, {bookends=false}={}) {
  const deck=readingNotesDeck(context,count);
  if(preset==='gallery') deck.pages=deck.pages.map((page,index)=>{
    const members=page.blocks.filter(block=>block.type==='reading').map(block=>block.source);
    return {...page,name:'封面画廊 · '+(index+1),blocks:[
      annualBlock('text',{x:7,y:5,w:86,h:5,text:context.year ? context.year+' · 收藏年鉴' : context.title || '收藏年鉴',style:'caption'}),
      annualBlock('group',{x:7,y:14,w:86,h:76,source:'manual',members,layout:'gallery',limit:members.length,title:'入选收藏'}),
      annualBlock('text',{x:7,y:95,w:86,h:3,text:'',style:'caption'}),
    ]};
  });
  if(bookends) {
    const at=(type,x,y,w,h,fields)=>annualBlock(type,{x,y,w,h,...fields});
    const covers=context.items.filter(item=>item.cover).slice(0,3);
    const cover={id:id('page'),name:'年鉴封面',style:'folio-notes',blocks:[
      at('text',8,6,84,5,{text:context.year ? context.year+' / 阅读记录' : '我的收藏年鉴',style:'caption'}),
      at('text',8,17,84,22,{bind:'title',style:'heading'}),
      ...covers.map((item,i)=>at('cover',8+i*29,47,26,34,{source:'item:'+item.id,fit:'contain',title:item.title})),
      at('metrics',8,85,84,9,{}),
      at('text',8,96,84,2,{text:'',style:'caption'}),
    ]};
    deck.pages.unshift(cover);
    if(context.summary?.trim())deck.pages.push({
      id:id('page'),name:'年度手记',style:'folio-notes',blocks:[
        at('text',8,6,84,5,{text:'留藏 / 年度手记',style:'caption'}),
        at('text',8,20,84,13,{text:'写在书页之后',style:'heading'}),
        at('summary',8,39,84,43,{text:shortCopy(documentExcerpt(context.summary,MARKDOWN),90),full:context.summary,title:'年度手记'}),
        at('text',8,95,84,3,{text:'',style:'caption'}),
      ]
    });
  }
  deck.pages.forEach((page,index)=>{
    const footer=page.blocks.at(-1);
    if(footer?.type==='text' && footer.style==='caption') footer.text=String(index+1).padStart(2,'0')+' / '+String(deck.pages.length).padStart(2,'0')+'　留藏';
  });
  return deck;
}

export const copyAnnualPage = page => ({ ...structuredClone(page), id: id('page'), name: `${page.name}副本`,
  blocks: page.blocks.map(block => ({ ...structuredClone(block), id: id('block') })) });

export function annualEnvelope(deck) {
  const assets = new Set(deck.pages.flatMap(page => page.blocks.map(block => block.asset).filter(Boolean)));
  return { format: 'liucang-annual-layout', version: 1, pages: deck.pages, media: Object.fromEntries(Object.entries(deck.media).filter(([key]) => assets.has(key))) };
}

export function readAnnualDeck(input) {
  if (input?.format !== 'liucang-annual-layout' || input.version !== 1 || !Array.isArray(input.pages) || !input.pages.length)
    throw new Error('请选择留藏年报布局 v1 的 JSON 文件。');
  const media = Object.fromEntries(Object.entries(input.media ?? {}).filter(([key, asset]) =>
    /^[a-z0-9-]+$/i.test(key) && (imageData.test(asset?.data) || audioData.test(asset?.data)))
    .map(([key, asset]) => [key, { name: cut(asset.name, 160), data: asset.data }]));
  const pages = input.pages.map(page => {
    if (!Array.isArray(page?.blocks)) throw new Error('每一页都需要组件列表。');
    return { id: id('page'), name: cut(page.name, 60) || '报告页', style: Object.hasOwn(ANNUAL_PAGE_STYLES, page.style) ? page.style : 'paper', blocks: page.blocks.map(block => {
      if (!Object.hasOwn(ANNUAL_COMPONENTS, block?.type)) throw new Error('布局包含未知的组件类型。');
      const x = within(Number(block.x) || 0, 0, 99);
      const y = within(Number(block.y) || 0, 0, 99);
      return annualBlock(block.type, {
        x, y, w: within(Number(block.w) || 50, 1, 100 - x), h: within(Number(block.h) || 20, 1, 100 - y),
        readingScale: within(Number(block.readingScale) || 1, .8, 1.25),
        readingLeading: [1.55,1.7,1.9].includes(block.readingLeading) ? block.readingLeading : undefined,
        readingFont: ['yahei','serif','system'].includes(block.readingFont) ? block.readingFont : '',
        layout:block.layout==='gallery' ? 'gallery' : '', tags: cut(block.tags, 180), text: cut(block.text, 4000), title: cut(block.title, 100), full: cut(block.full, 60000), href: cut(block.href, 2048),
        bind: ['title', 'summary'].includes(block.bind) ? block.bind : '',
        source: cut(block.source, 200), asset: Object.hasOwn(media, block.asset) ? block.asset : '',
        style: Object.hasOwn(ANNUAL_TEXT_STYLES, block.style) ? block.style : 'body', fit: block.fit === 'contain' ? 'contain' : 'cover',
        limit: within(Math.floor(Number(block.limit) || 6), 1, 12),
        members: Array.isArray(block.members) ? [...new Set(block.members.filter(item => typeof item === 'string'))] : [],
      });
    }) };
  });
  return { pages, media };
}

export function addAnnualMedia(deck, file, type) {
  const sound = type === 'audio';
  const limit = (sound ? 16 : 8) * 1024 * 1024;
  if (file.size > limit) throw new Error(sound ? '配乐文件需小于 16 MB。' : '图片文件需小于 8 MB。');
  const audioTypes = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', webm: 'audio/webm' };
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取文件。'));
    reader.onload = () => {
      const mime = sound ? audioTypes[file.name.split('.').at(-1).toLowerCase()] : '';
      const data = mime ? reader.result.replace(/^data:[^;,]+/, `data:${mime}`) : reader.result;
      if (!(sound ? audioData : imageData).test(data)) { reject(new Error(sound ? '请选择 MP3、M4A、WAV、OGG、AAC 或 WebM 音频。' : '请选择 PNG、JPEG、WebP 或 GIF。')); return; }
      const key = id('media');
      deck.media[key] = { name: file.name, data };
      resolve(key);
    };
    reader.readAsDataURL(file);
  });
}

export function annualGroup(block, context) {
  const { items, groups } = context;
  if (block.source === 'manual') {
    const ids = new Set(block.members);
    return { name: block.title || '主题分组', items: items.filter(item => ids.has(item.id)) };
  }
  const group = groups.find(entry => entry.key === block.source);
  return { name: block.title || group?.name || (block.source && block.source !== 'all' ? '主题分组' : '入选收藏'),
    items: group?.items ?? (!block.source || block.source === 'all' ? items : []) };
}

export function annualCoverPath(block, context) {
  if (block.source?.startsWith('item:')) return context.items.find(item => item.id === block.source.slice(5))?.cover || '';
  return ANNUAL_ART[block.source]?.[1] || context.art;
}

export function annualAssetPaths(pages, context) {
  const paths = new Set();
  for (const { blocks } of pages) for (const block of blocks) {
    if (block.type === 'cover' && !block.asset) paths.add(annualCoverPath(block, context));
    if (block.type === 'reading') {
      const cover=context.items.find(item=>item.id===block.source)?.cover;
      if(cover) paths.add(cover);
    }
    if (block.type === 'group') annualGroup(block, context).items.slice(0, block.limit || 6).forEach(item => { if (item.cover) paths.add(item.cover); });
  }
  paths.delete('');
  return new Map([...paths].map(path => [path, path]));
}

function imageFor(block, context, deck) {
  const local = deck.media[block.asset]?.data;
  return local?.startsWith('data:image/') ? local : context.assets.get(annualCoverPath(block, context)) || '';
}

function safeHref(value, origin) {
  const target = documentDestination(value);
  return target?.id ? new URL(target.url, origin).href : target?.url || '';
}

function fullText(text, origin) {
  const fragment = document.createElement('template');
  fragment.innerHTML = renderDocument(text, MARKDOWN);
  for (const anchor of fragment.content.querySelectorAll('a')) {
    anchor.href = safeHref(anchor.getAttribute('href'), origin);
    if (anchor.hasAttribute('data-body-item')) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.removeAttribute('data-body-item');
    }
  }
  return fragment.innerHTML;
}

function renderComponent(block, page, deck, context, mode) {
  const picture = mode === 'image';
  if (block.type === 'reading') {
    const item=context.items.find(item=>item.id===block.source);
    if (!item) return '<p class="annual-reading-empty">请在组件设置中选择一本入选书籍</p>';
    const src=context.assets.get(item.cover);
    const tags=(block.tags || '').split(/[、,，\n]/).map(tag=>tag.trim()).filter(Boolean).slice(0,4);
    const quote=block.style==='quote';
    const fonts={yahei:"'Microsoft YaHei','微软雅黑',sans-serif",serif:'var(--face)',system:'var(--label)'};
    const typeStyle='--note-type-scale:'+within(Number(block.readingScale)||1,.8,1.25)+
      (block.readingLeading ? ';--note-leading:'+([1.55,1.7,1.9].includes(block.readingLeading)?block.readingLeading:1.7):'')+
      (fonts[block.readingFont] ? ';--note-font:'+fonts[block.readingFont]:'');
    const titleLength=Math.max(1,Array.from(item.title).length);
    const titleSize=Math.min(2.5,(titleLength<=9 ? 18.5 : 37)/titleLength);
    const text=block.text || '';
    return `<div class="annual-note-row">
      <div class="annual-note-book"><div class="annual-note-cover">${src ? `<img src="${esc(src)}" alt="${esc(item.title)}">` : `<span>${esc(item.title)}</span>`}
      ${tags.length ? `<div class="annual-note-cover-tags">${tags.map(tag=>`<span>${esc(tag)}</span>`).join('')}</div>` : ''}</div>
      <h3 style="--annual-title-size:${titleSize.toFixed(3)}cqw" title="${esc(item.title)}">${esc(item.title)}</h3></div>
      <div class="annual-note-copy" style="${esc(typeStyle)}"><div class="annual-note-heading">
      ${item.exportCreator ? `<small title="${esc(item.exportCreator)}">${esc(item.exportCreator)}</small>` : ''}
      ${quote ? '<span class="annual-note-kind">摘录</span>' : ''}</div>
      <p class="${quote ? 'annual-note-quote':'annual-note-comment'}">${esc(text)}</p></div></div>`;
  }
  if (block.type === 'text') {
    let text = (block.bind === 'title' ? context.title : block.text) || '';
    if(block.bind==='title' && page.style==='folio-notes') text=text.replace(/^(\d{4})\s*[·｜|/-]\s*/, '$1\n');
    return `<div class="annual-text annual-text--${block.style || 'body'}" style="--annual-heading-scale:${Math.min(1,Math.sqrt(18/Math.max(1,Array.from(text).length)))}">${esc(text)}</div>`;
  }
  if (block.type === 'cover') {
    const src = imageFor(block, context, deck);
    return src ? `<img class="annual-cover-image" data-fit="${block.fit === 'contain' ? 'contain' : 'cover'}" src="${esc(src)}" alt="${esc(block.title || '报告封面')}">` : '';
  }
  if (block.type === 'metrics') return `<div class="annual-stats">${[[context.year || '历年', '收录年份'], [context.items.length, '入选收藏'], [context.groups.filter(group => group.items.length).length, '可用分组']]
    .map(([value, label]) => `<div><strong>${esc(value)}</strong><span>${label}</span></div>`).join('')}</div>`;
  if (block.type === 'link') {
    if (!block.href && !block.title && !block.text) return '';
    const sibling = /^\.\/[\p{L}\p{N}._ -]+\.html$/u.test(block.href || '');
    const href = sibling ? (context.portable ? block.href : '') : safeHref(block.href, context.origin);
    const tag = !picture && href ? 'a' : 'div';
    return `<${tag} class="annual-entry"${tag === 'a' ? ` href="${esc(href)}"` : ''}>
      <strong>${esc(block.title || '继续阅读')}</strong>
      ${block.text ? `<p>${esc(block.text)}</p>` : ''}
      ${picture && block.href ? '<span>从报告网页版打开</span>' : ''}
    </${tag}>`;
  }
  if (block.type === 'summary') {
    const summary = block.bind === 'summary' ? documentExcerpt(context.summary, MARKDOWN) : block.text || '';
    const href = block.full?.trim() ? `#annual-${page.id}-${block.id}` : safeHref(block.href, context.origin);
    return `<div class="annual-summary"><p>${esc(summary)}</p>${!picture && href ? `<a href="${esc(href)}"${href.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"'}>阅读全文 ↗</a>` : ''}</div>`;
  }
  if (block.type === 'audio') {
    const asset = deck.media[block.asset];
    const src = asset?.data;
    return !picture && src?.startsWith('data:audio/') ? `<div class="annual-audio"><span>${esc(block.title || asset.name)}</span><audio controls preload="none" aria-label="报告配乐" src="${esc(src)}"></audio></div>` : '';
  }
  const { name, items } = annualGroup(block, context);
  const itemsShown = items.slice(0, block.limit || 6);
  const folio = page.style.startsWith('folio');
  const count = itemsShown.length;
  const columns = block.layout==='gallery' ? Math.min(2,Math.max(1,count)) : count <= 4 ? Math.max(count, 1) : count <= 6 ? 3 : 4;
  const shelf = folio ? `class="annual-shelf${block.layout==='gallery' ? ' annual-shelf--gallery' : ''}" style="--columns:${columns};--rows:${Math.max(1, Math.ceil(count / columns))}"` : 'class="annual-group"';
  return `<section ${shelf}><header><h3>${esc(name)}</h3><span>${items.length} 条</span></header>
    <ul>${itemsShown.map(item => {
      const src = context.assets.get(item.cover);
      const href = `${context.origin}/items/${item.id}`;
      const creator = folio && item.exportCreator?.replace(/^\[[^\]]+\]\s*/, '');
      return `<li><span class="annual-item-cover">${src ? `<img src="${esc(src)}" alt="">` : `<span>${esc([...item.title].slice(0, 8).join(''))}</span>`}</span>
        <strong>${!picture && context.links ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a>` : esc(item.title)}</strong>
        ${creator ? `<span class="annual-item-author">${esc(creator)}</span>` : ''}</li>`;
    }).join('')}</ul>${items.length > itemsShown.length ? `<small>另有 ${items.length - itemsShown.length} 条</small>` : ''}</section>`;
}

export function renderAnnualPage(page, deck, context, { mode = 'web', format = 'xhs' } = {}) {
  return `<article class="reading-export annual-slide annual-slide--${page.style} annual-slide--${format}" data-palette="${esc(context.palette)}" aria-label="${esc(page.name)}">
    ${page.blocks.map(block => `<section class="annual-block annual-block--${block.type}" data-annual-block="${esc(block.id)}"
      style="left:${block.x}%;top:${block.y}%;width:${block.w}%;height:${block.h}%;" aria-label="${ANNUAL_COMPONENTS[block.type]}">
      ${renderComponent(block, page, deck, context, mode)}</section>`).join('')}
    </article>`;
}

export function fitAnnualNotes(root) {
  for (const block of root.querySelectorAll('.annual-block--reading')) {
    const text=block.querySelector('.annual-note-copy p');
    if (!text) continue;
    const original=text.dataset.copy || text.textContent;
    text.dataset.copy=original;
    const chars=Array.from(original);
    const fits=()=>text.getBoundingClientRect().bottom<=block.getBoundingClientRect().bottom-1;
    text.textContent=original;
    if(fits()) continue;
    let low=0,high=chars.length;
    while(low<high) {
      const mid=Math.ceil((low+high)/2);
      text.textContent=shortCopy(original,mid);
      if(fits()) low=mid; else high=mid-1;
    }
    text.textContent=shortCopy(original,low);
  }
}

export function renderAnnualWebsite(deck, context) {
  const folio = deck.pages.some(page => page.style.startsWith('folio'));
  const full = deck.pages.flatMap(page => page.blocks.filter(block => block.type === 'summary' && block.full?.trim()).map(block =>
    `<section class="annual-full" id="annual-${page.id}-${block.id}"><h2>${esc(block.title || '年度总结')}</h2><div class="reading-prose">${fullText(block.full, context.origin)}</div></section>`)).join('');
  return `<div class="annual-website${folio ? ' annual-website--folio' : ''}">${deck.pages.map(page => renderAnnualPage(page, deck, context)).join('')}
    ${full ? `<article class="reading-export annual-reading" data-palette="${esc(context.palette)}">${full}</article>` : ''}</div>`;
}

const issueNumber = value => String(value).padStart(2, '0');
function shortCopy(text, limit) {
  const chars = Array.from((text || '').trim());
  return chars.length <= limit ? chars.join('') : chars.slice(0, limit - 1).join('') + '…';
}

export const ISSUE_FONTS = { editorial: '刊物宋体', serif: '经典衬线', sans: '现代黑体' };
export const ISSUE_SIZES = { small: '紧凑', normal: '标准', large: '大字' };
const typeScale = { small: 0.9, normal: 1, large: 1.15 };
const fontStacks = { editorial: "'Liucang Folio',var(--face)", serif: 'var(--face)', sans: 'var(--label)' };

export function issueDesign(input = {}) {
  const pick = (choices, key, fallback) => Object.hasOwn(choices, input?.[key]) ? input[key] : fallback;
  return {
    columns: input?.columns === 'two' ? 'two' : 'one',
    heading: pick(ISSUE_FONTS, 'heading', 'editorial'), body: pick(ISSUE_FONTS, 'body', 'serif'),
    size: pick(ISSUE_SIZES, 'size', 'normal'), headingSize: pick(ISSUE_SIZES, 'headingSize', 'normal'),
    ink: /^#[a-f0-9]{6}$/i.test(input?.ink) ? input.ink : '',
  };
}

export function issueFigure(item, settings) {
  const figure = settings.issueFigures?.[item.id];
  const kind = figure?.kind || 'item';
  const url = kind === 'item' ? item.cover : kind === 'upload' && imageData.test(figure.data) ? figure.data : ANNUAL_ART[kind]?.[1];
  return { url: url || '', caption: cut(figure?.caption, 120), fit: kind === 'item' ? 'contain' : 'cover' };
}

export function issuePage(items, index, settings, { art, format = 'web', assets }) {
  const print = format !== 'web';
  const compact = format === 'moments';
  const item = items[index - 1];
  const title = settings.title.trim() || '专题选刊';
  const source = documentDestination(item?.source);
  const meta = item ? [item.fields?.author || item.exportCreator, item.fields?.venue, item.fields?.year].filter(Boolean).join('　·　') : '';
  const note = settings.issueNotes && item?.body ? documentExcerpt(item.body, item.bodyFormat) : '';
  const summary = item ? item.fields?.abstract || '' : documentExcerpt(settings.summary, MARKDOWN);
  const design = issueDesign(settings.issueDesign);
  const figure = item && issueFigure(item, settings);
  const picture = figure?.url && (assets && !figure.url.startsWith('data:') ? assets.get(figure.url) : figure.url);
  const styles = `--issue-body:${fontStacks[design.body]};--issue-display:${fontStacks[design.heading]};--issue-scale:${typeScale[design.size]};--issue-heading-scale:${typeScale[design.headingSize]}${design.ink ? ';--issue-ink:' + design.ink : ''}`;

  const pageTitle = item?.title || title;
  const headline = print ? shortCopy(pageTitle, compact ? 36 : 54) : pageTitle;
  const masthead = `<header class="issue-running"><b>留藏选刊</b><span>${item ? '阅读' : '专题'}　/　${issueNumber(index + 1)}</span></header>`;
  const footer = `<footer class="issue-folio"><span>${item ? esc(shortCopy(title, 32)) : '收录 ' + items.length + ' 项'}</span><span>${issueNumber(index + 1)} ／ ${issueNumber(items.length + 1)}</span></footer>`;
  let body;
  if (!item) {
    body = `<div class="issue-hero"><h1>${esc(headline)}</h1>${art ? `<img src="${esc(art)}" alt="">` : ''}</div>
      ${summary ? `<p class="issue-letter">${esc(print ? shortCopy(summary, compact ? 54 : 110) : summary)}</p>` : ''}`;
  } else {
    const budget = (compact ? 90 : format === 'story' ? 165 : 128) * (picture ? (format === 'story' ? .57 : .50) : 1) / typeScale[design.size];
    const text = print ? shortCopy(summary || note, Math.floor(budget)) : summary;
    const noteLimit = picture ? Math.floor((format === 'story' ? 82 : 44) / typeScale[design.size])
      : format === 'story' ? 160 - Math.ceil((text.length + headline.length) / 2) : 65 - Math.ceil((text.length + headline.length) / 3);
    const shownNote = !print ? note : summary && !compact && noteLimit > 22 ? shortCopy(note.replace(/\s+/g,' '), noteLimit) : '';
    body = `<div class="issue-byline">${esc(print ? shortCopy(meta || item.category, 48) : meta || item.category)}</div>
      <h2>${esc(headline)}</h2>
      ${picture ? `<figure class="issue-figure" data-fit="${figure.fit}"><img alt="" src="${esc(picture)}">${figure.caption ? `<figcaption>${esc(print ? shortCopy(figure.caption, compact ? 22 : 42) : figure.caption)}</figcaption>` : ''}</figure>` : ''}
      ${text ? `<p class="issue-abstract issue-copy">${esc(text)}</p>` : ''}
      ${shownNote ? `<section class="issue-note"><h3>阅读笔记</h3><p class="issue-copy">${esc(shownNote)}</p></section>` : ''}
      ${source && !source.id && settings.links ? (print ? `<small class="issue-source">来源原文见网页版</small>` : `<a class="issue-source" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">阅读来源原文 ↗</a>`) : ''}`;
  }
  return `<article id="issue-${index}" style="${esc(styles)}" data-columns="${print ? 'one' : design.columns}" class="reading-export issue-sheet ${item ? 'issue-article' : 'issue-cover'} ${print ? 'issue-print issue-' + format : ''}" data-palette="${esc(settings.palette)}"><div class="issue-inner">${masthead}${body}${footer}</div></article>`;
}

// Fixed-size editions trim their excerpts against the measured font and remaining page height.
export function fitIssuePrint(page) {
  if (!page?.matches('.issue-print.issue-article')) return;
  const footer = page.querySelector('.issue-folio');
  const fits = () => footer.getBoundingClientRect().bottom <= page.getBoundingClientRect().bottom - page.clientWidth * .025;
  if (fits()) return;
  for (const selector of ['.issue-note p','.issue-abstract','.issue-byline','h2']) {
    const element = page.querySelector(selector);
    if (!element) continue;
    const copy = element.textContent.trim();
    let low = 0, high = Array.from(copy).length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      element.textContent = shortCopy(copy, mid);
      if (fits()) low = mid; else high = mid - 1;
    }
    if (low >= 8) element.textContent = shortCopy(copy,low);
    else if (element.matches('h2')) element.textContent = shortCopy(copy,8);
    else (element.closest('.issue-note') || element).remove();
    if (fits()) return;
  }
}

export function issueWebsite(items, settings, art, assets) {
  const contents = `<nav class="issue-contents" aria-label="本期目录"><h2>本期目录</h2>${items.map((item, i) => `<a href="#issue-${i + 1}"><small>${issueNumber(i + 1)}</small>${esc(item.title)}</a>`).join('')}</nav>`;
  return `<div class="issue-publication" data-columns="${issueDesign(settings.issueDesign).columns}">${issuePage(items, 0, settings, {art})}${contents}${items.map((_, i) => issuePage(items, i + 1, settings, {assets})).join('')}</div>`;
}

// The read-only sample and the end-to-end export exercise use identical, attributed copy.
export function sampleIssue() {
  const records = [
    {title:'哲学只是第二志愿，我的首选是电影', author:'斯拉沃热·齐泽克、格林·戴利　／　胡顺 译', venue:'雅众文化', year:2025, source:'https://m.thepaper.cn/newsDetail_forward_32220173',
     abstract:'“我的首选是电影。”齐泽克回忆少年时反复观看《惊魂记》和《去年在马里昂巴德》，也拿起过超八摄影机。读这段对谈，很容易想象一个年轻人在两种座位之间犹豫：留在银幕前，还是走到摄影机后面。',
     note:'读到超八摄影机，我想到家中那些迟迟没有整理的影像。拍摄时舍不得关机，重看时却总想快进。两种心情之间，隔着我们已经知道的结局。这样的重看经验，也许就是电影能把一个人领进哲学的地方。\n\n译文出处　《要求不可能：对话齐泽克》，胡顺译。引号内为译文短引，其余为本期编者文字。'},
    {title:'《象征界、崇高之物与齐泽克电影理论》导言', author:'Matthew Flisfeder　／　款冬 译', venue:'屋顶现视研', source:'https://labonroof.top/books/symbolic-sublime-zizek-film-theory/chapters/introduction',
     abstract:'编者导读　一本讨论齐泽克电影理论的书，从一个朴素的疑问开场：我们去影院，究竟把什么带进了放映厅，又把什么带了出来？Flisfeder 的导言把电影形式、观看的快感和意识形态放到同一张桌面上。',
     note:'本篇导读对应《象征界、崇高之物与齐泽克电影理论》导言。作者 Matthew Flisfeder，款冬译，snoper卓尔校编。\n\n重看一场熟悉的戏时，可以试着只记声音：第一次响起的脚步、戛然而止的音乐、角色还没有开口时那一点呼吸。只要其中一样挪了位置，我们原先以为属于人物的紧张感，也会跟着移动。这是我想带回这篇导言的问题。'},
  ];
  const items = records.map(({ title, source, note, ...fields }, index) => ({
    id:'cinema-' + index, title, source, fields: { ...fields, kind:'essay' }, body:note, bodyFormat:'text', type:'liucang-articles/article', category:'论文博客',
  }));
  return { items, settings: { title:'镜头之后', summary:'重读齐泽克的电影对谈，从一台超八摄影机走进放映厅。两篇中文译文，一组关于观看的笔记。', issueNotes:true, palette:'ink', links:true,
    issueDesign:{columns:'two',body:'serif',heading:'sans',size:'large',ink:'#34433e'},
    issueFigures:{ 'cinema-0':{kind:'forest',caption:'林间的明暗，把目光引向画面深处。'}, 'cinema-1':{kind:'journal',caption:'观影手记，从银幕之外开始。'} } }, art:ANNUAL_ART.coast[1] };
}

export const ANNUAL_SPEC = `# 留藏年度报告组件规范 v1

年度报告布局文件使用 JSON，顶层字段 format 为 liucang-annual-layout，version 为 1。
pages 按展示顺序排列。每页含 id、name、style 和 blocks。style 选 paper、gallery、folio 或 folio-ink。
组件按 blocks 顺序从底到顶绘制。每个组件含 id、type、x、y、w、h，位置及尺寸使用从画布左上角起算的百分比。

## 组件

- text：text 是显示文字，style 选 heading、body、quote 或 caption。bind 为 title 时继承报告标题。
- link：title 是入口文字，text 是补充说明，href 支持网页地址、收藏引用与同目录的 ./文件名.html。PNG 显示入口文字，HTML 支持跳转。
- cover：source 可选 auto、almanac、editorial、forest、coast、journal、folio 或 item:收藏ID。asset 指向 media 中的上传图片。fit 选 cover 或 contain。
- group：source 可选 all、manual 或导出数据提供的分组 key。manual 时用 members 指定收藏 ID。title 可自定义组名，limit 决定可见条数。 layout 设为 gallery 时使用两列画廊，奇数尾项居中。
- reading 使用 source 指定收藏 ID，text 保存摘录或评论，style 为 quote 时显示摘录标记并使用宋体，否则使用评论样式。tags 用顿号分隔。readingScale 支持 0.8–1.25，readingLeading 支持 1.55、1.7、1.9，readingFont 支持 yahei、serif、system。folio-notes 页面使用纯白纸面。
- summary：text 是短摘要，full 是完整版 Markdown，href 可指向外部网页或 /items/收藏ID。填写 full 时，网页的全文链接跳到附录。bind 为 summary 时继承工作室手记。
- audio：asset 指向 media 中的音频，title 为显示名称。网页由读者手动播放。
- metrics：从入选收藏计算年份、数量和分组数。

media 以资源 ID 为键，值为含 name 和 data 的对象。data 使用 Base64 data URL。图片支持 PNG、JPEG、WebP、GIF，音频支持 MP3、M4A、WAV、OGG、AAC 和 WebM。

## 交给 Agent

先下载 Agent 数据，再下载一份布局模板。数据中的 annualReport 提供当前布局、可引用分组和内嵌的素材。用稳定的收藏 ID 连接数据与组件，确保框的坐标及尺寸位于画布内。
可以把布局 JSON 导回工作室，也可以让 Agent 用这些数据生成自己的 HTML、动画或更复杂的报告。布局文件只执行内置组件。

## 导出

网页按页序展示，保留可点击链接和完整总结，可读取的配乐、封面与样式嵌入 HTML。
手机竖版和小红书组图分别按 1080 × 1920、1080 × 1440 导出编号 PNG 并打包为 ZIP。朋友圈按当前页导出 1080 × 1080 PNG。图片适合摘要，音频与可点击链接由网页承载。
`;

export { imageArchive as annualZip } from './document-codecs.js';
