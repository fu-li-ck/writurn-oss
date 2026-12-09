import { documentMathRanges, renderDocumentMath } from './document-math.js';

export const PLAIN_TEXT = 'plain@1';
export const MARKDOWN = 'markdown@1';
export const DOCUMENT_FORMATS = Object.freeze({ [PLAIN_TEXT]: '纯文本', [MARKDOWN]: 'Markdown' });
export const MAX_BODY_LENGTH = 120_000;

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const internalPath = /^\/items\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const linkToken = /\[(?<label>(?:\\[\\\[\]]|[^\[\]\\\r\n])+)\]\((?<destination>(?:[^()\s<>]|\([^()\s<>]*\))+)\)/;
const codeToken = /`(?<code>[^`\n]+)`/;
const mathToken = /(?<![\\$])\$(?![\s$])(?<mathDollar>(?:\\.|[^$\\\n])+?)(?<!\s)\$(?![\d$])|\\\((?<mathParen>[^\n]*?)\\\)/;
const emphasisToken = /\*\*(?<strong>[^*\n]+)\*\*|\*(?<emphasis>[^*\n]+)\*/;
const highlightToken = /==(?<highlight>(?:[^=\n]|=(?!=))+)==/;
const unavailableLink = '#unavailable';
export const documentImagePath = /^\/api\/writing-images\/([0-9a-f-]{36})$/;
export function imageDestination(value) {
  if (typeof value !== 'string') return null;
  if (value === '/assets/folio.webp') return value;
  if (documentImagePath.test(value) || /^\/api\/(?:items|shared)\/[0-9a-f-]{36}\/images\/[0-9a-f-]{36}$/.test(value)) return value;
  const target=documentDestination(value); return target && !target.id ? target.url : null;
}
export function makeDocumentImage(label, destination, width='100', align='center', flow='block', span) {
  const src=imageDestination(destination); if (!src) return '';
  const caption=String(label || '').replace(/[\r\n]+/g,' ').replace(/[\\\[\]]/g,'\\$&');
  flow=['wrap-left','wrap-right'].includes(flow) ? flow : 'block';
  if (flow !== 'block') { width=String(width)==='25' ? '25' : '50'; align=flow.slice(5); }
  return `![${caption}](${src.replace(/\(/g,'%28').replace(/\)/g,'%29')} "width=${['25','50','75','100'].includes(String(width)) ? width : '100'} align=${['left','center','right'].includes(align) ? align : 'center'}${flow !== 'block' ? ' flow='+flow : ''}${['column','all'].includes(span) ? ' span='+span : ''}")`;
}
const imageLine = /^!\[((?:\\.|[^\]\\])*)\]\((\S+?)(?: "width=(25|50|75|100) align=(left|center|right)(?: flow=(wrap-left|wrap-right))?(?: span=(column|all))?")?\)$/;
const columnMarker='<!-- liucang:columns=2 -->';
export const documentColumns = source => String(source).startsWith(columnMarker) ? 2 : 1;
export function setDocumentColumns(source, columns) {
  const body=source.replace(/^<!-- liucang:columns=2 -->\r?\n?/,'');
  return Number(columns)===2 ? columnMarker+'\n'+body : body;
}
export function parseDocumentImage(source) {
  const match=imageLine.exec(source.trim());
  return match && imageDestination(match[2]) ? {caption:linkLabel(match[1]),url:match[2],width:match[3] || '100',align:match[4] || 'center',flow:match[5] || 'block',span:match[6] || 'column'} : null;
}

export function documentDestination(value) {
  const target = internalPath.exec(value);
  if (target) return { id: target[1], url: value };
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || value.length > 2048) return null;
  try {
    const address = new URL(value);
    if (address.username || address.password) return null;
    return { url: address.href };
  } catch { return null; }
}

export function makeDocumentLink(label, destination) {
  const target = documentDestination(destination);
  if (!target) return '';
  const text = label.replace(/[\r\n]+/g, ' ').trim().replace(/[\\\[\]]/g, '\\$&');
  const url = target.url.replace(/\(/g, '%28').replace(/\)/g, '%29');
  return text ? `[${text}](${url})` : '';
}

const linkLabel = label => label.replace(/\\([\\\[\]])/g, '$1');
const tokens = (markdown, emphasis = false) => new RegExp([
  ...(markdown ? [codeToken.source,mathToken.source] : []), linkToken.source, ...(emphasis ? [emphasisToken.source, highlightToken.source] : []),
].join('|'), 'g');

export function documentLinks(source, format) {
  if (![PLAIN_TEXT, MARKDOWN].includes(format)) return [];
  return [...source.matchAll(tokens(format === MARKDOWN))].flatMap(({ groups: { label, destination } }) => {
    const target = destination && documentDestination(destination);
    return target ? [{ ...target, label: linkLabel(label) }] : [];
  });
}

export function redactDocumentLinks(source, format, allowed) {
  if (![PLAIN_TEXT, MARKDOWN].includes(format)) return source;
  return source.replace(tokens(format === MARKDOWN), (...match) => {
    const { label, destination } = match.at(-1);
    const id = destination && internalPath.exec(destination)?.[1];
    return id && !allowed.has(id) ? `[${label}](${unavailableLink})` : match[0];
  });
}

export function documentExcerpt(source, format) {
  if (![PLAIN_TEXT, MARKDOWN].includes(format)) return source;
  if (format === MARKDOWN) source=setDocumentColumns(source,1).split(/\r?\n/).map(line => parseDocumentImage(line)?.caption ?? line).join('\n');
  return source.replace(tokens(format === MARKDOWN), (...match) => {
    const { label, destination } = match.at(-1);
    return destination && (destination === unavailableLink || documentDestination(destination)) ? linkLabel(label) : match[0];
  });
}

function locatedMath(source,display,start,end) {
  return renderDocumentMath(source,display).replace(' data-math-source=',` data-math-start="${start}" data-math-end="${end}" data-math-display="${display?'block':'inline'}" data-math-source=`);
}

function inline(source, markdown = true, styled = markdown, offset=0) {
  let html = '';
  let end = 0;
  for (const match of source.matchAll(tokens(markdown, styled))) {
    html += escapeHtml(source.slice(end, match.index));
    const { code, mathDollar, mathParen, strong, emphasis, highlight, label, destination } = match.groups;
    if (code) html += `<code>${escapeHtml(code)}</code>`;
    else if (mathDollar!==undefined || mathParen!==undefined) html += locatedMath(mathDollar??mathParen,false,offset+match.index,offset+match.index+match[0].length);
    else if (strong) html += `<strong>${inline(strong,true,true,offset+match.index+2)}</strong>`;
    else if (emphasis) html += `<em>${inline(emphasis,true,true,offset+match.index+1)}</em>`;
    else if (highlight) html += `<mark>${inline(highlight,true,true,offset+match.index+2)}</mark>`;
    else {
      const target = documentDestination(destination);
      if (target) html += `<a class="body-link" href="${escapeHtml(target.url)}" ${target.id ? `data-body-item="${target.id}"` : 'target="_blank" rel="noopener noreferrer"'}>${escapeHtml(linkLabel(label))}</a>`;
      else if (destination === unavailableLink) html += escapeHtml(linkLabel(label));
      else html += escapeHtml(match[0]);
    }
    end = match.index + match[0].length;
  }
  return html + escapeHtml(source.slice(end));
}

// Keep a short section heading with its first content block, never an entire chapter.
export function keepDocumentLeads(blocks) {
  return blocks.map((html,index) => {
    const heading=/^<h[34]>/.test(html) || (/class="live-block[^"]*live-heading/.test(html) && /<h[34]>/.test(html));
    const next=blocks[index+1];
    if (heading && next && !/^(<h[234]>)/.test(next) && !/live-heading/.test(next)) {
      blocks[index+1]='';
      return '<div class="document-section-lead'+(/image-span-all/.test(next) ? ' document-section-span' : '')+'">'+html+next+'</div>';
    }
    return html;
  }).join('');
}

const paragraph = html => '<p>' + html.replace(/^(?:　　| {2,4})/, '<span class="document-indent">$&</span>') + '</p>';

export function renderWritingDocument(source, format) {
  if (format === MARKDOWN) return renderDocument(source, format);
  return String(source ?? '').split(/\r?\n[ \t]*\r?\n+/).filter(Boolean)
    .map(block => paragraph(renderDocument(block, format))).join('');
}

export function renderDocument(source, format) {
  if (format === PLAIN_TEXT) return inline(String(source ?? ''), false);
  if (format !== MARKDOWN) return escapeHtml(source);
  const columns=documentColumns(source);
  const prefix=source.length-setDocumentColumns(source,1).length;
  source=setDocumentColumns(source,1);
  const mathRanges=new Map(documentMathRanges(source).map(range=>[range.start,range]));
  const blocks = [];
  let lines = [];
  let kind = '';
  function flush() {
    if (!lines.length) return;
    if (kind === 'ul' || kind === 'ol') blocks.push(`<${kind}>${lines.map(line => `<li>${inline(line.text,true,true,line.offset)}</li>`).join('')}</${kind}>`);
    else {
      const text = lines.map(line => inline(line.text,true,true,line.offset)).join('\n');
      blocks.push(kind === 'p' ? paragraph(text) : `<${kind}>${text}</${kind}>`);
    }
    lines = [];
  }
  let offset=0,mathEnd=-1;
  for (const raw of source.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    if(!raw[0])continue;
    offset=raw.index;
    if(offset<mathEnd)continue;
    const math=mathRanges.get(offset);
    if(math){flush();blocks.push(locatedMath(math.source,true,prefix+math.start,prefix+math.end));mathEnd=math.end;continue;}
    const line=raw[0].replace(/\r\n?$|\n$/,'');
    const image=imageLine.exec(line);
    if (image && imageDestination(image[2])) {
      flush();
      const label=linkLabel(image[1]);
      blocks.push(`<figure class="document-image image-width-${image[5] && !['25','50'].includes(image[3]) ? '50' : image[3] || '100'} image-align-${image[4] || 'center'}${image[5] ? ' image-'+image[5] : ''}${image[6]==='all' ? ' image-span-all' : ''}"><img src="${escapeHtml(imageDestination(image[2]))}" alt="${escapeHtml(label)}" loading="lazy" referrerpolicy="no-referrer">${label ? `<figcaption>${escapeHtml(label)}</figcaption>` : ''}</figure>`);
      continue;
    }
    const heading = /^(#{1,3})[ \t]+(.+)$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length + 1;
      blocks.push(`<h${level}>${inline(heading[2],true,true,prefix+offset+line.length-heading[2].length)}</h${level}>`);
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    const list = /^[-*][ \t]+(.+)$/.exec(line);
    const numbered = /^\d{1,4}\.[ \t]+(.+)$/.exec(line);
    const quote = /^>[ \t]?(.*)$/.exec(line);
    const next = list ? 'ul' : numbered ? 'ol' : quote ? 'blockquote' : 'p';
    if (kind !== next) { flush(); kind = next; }
    const text=list?.[1] ?? numbered?.[1] ?? quote?.[1] ?? line;
    lines.push({text,offset:prefix+offset+line.length-text.length});
  }
  flush();
  const html=keepDocumentLeads(blocks);
  return columns===2 || /image-wrap-|image-span-all/.test(html) ? `<div class="document-layout${columns===2 ? ' document-columns' : ''}">${html}</div>` : html;
}

export function projectFields(values, fields = []) {
  return Object.entries(values).map(([id, value]) => {
    const field = fields.find(entry => entry.id === id);
    return { id, label: field?.name || id, text: String(field?.options?.find(option => option.id === value)?.name ?? value) };
  });
}
