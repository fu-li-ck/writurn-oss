import { documentExcerpt, escapeHtml, makeDocumentLink, MARKDOWN } from './document-format.js';

const text = value => typeof value === 'string' ? value.trim() : '';
const kinds = { underline:'原文划线', annotation:'读书笔记', thought:'阅读想法', review:'整书书评' };
const facts = item => [item?.fields?.author || item?.fields?.director || item?.fields?.artist, item?.fields?.translator,
  item?.fields?.year || item?.fields?.['release-year'], item?.fields?.venue, item?.fields?.edition,
  item?.fields?.isbn ? 'ISBN ' + item.fields.isbn : '',item?.fields?.doi ? 'DOI '+item.fields.doi : ''].filter(Boolean).join(' · ');

// Shared by owner-only search and the reader. Every passage keeps its actual record identity.
export function materialPassages(item, links = {}) {
  const passages = [];
  function add(record, kind, label, value, context = {}, parent) {
    const content = text(value);
    if (!content) return;
    passages.push({ key:record.id + ':' + kind, id:record.id, title:record.title || item.title,
      kind, label, citationLabel:kind==='quote'?'对应原文':kind==='body'?(kinds[context.kind]||'正文笔记'):label,
      scope:kind==='quote'||(kind==='body'&&context.kind==='underline')?'original':kind.startsWith('viewing-')?'viewing':kind==='abstract'?'reference':'notes',
      text:content, locator:[context.chapter, context.page ? '页码 ' + context.page : ''].filter(Boolean).join(' · '),
      bibliography:facts(parent || record), parent:parent ? {id:parent.id,title:parent.title} : null,
      date:context.date || record.recorded || '', source:record.source || '' });
  }
  const context = links.origins?.find(origin => origin.readingContext?.kind)?.readingContext || {};
  const parent = links.writtenFor?.[0] || links.reviewedWork;
  add(item, 'body', kinds[context.kind] || '正文笔记', documentExcerpt(item.body || '', item.bodyFormat), context, parent);
  add(item, 'quote', '对应原文', context.quote, context, parent);
  for(const entry of links.addenda||[])add(item,'addendum-'+entry.id,'后来补记 · '+entry.created,entry.body,{...entry.anchorContext,date:entry.created},parent);
  add(item, 'abstract', '资料摘要', item.fields?.abstract);
  for (const [index, origin] of (links.origins || []).entries()) add(item, 'origin-' + index, '来源短评', origin.readingContext?.shortNote, origin.readingContext);
  for (const entry of links.viewings || []) add({...item,id:item.id}, 'viewing-' + entry.id,
    [entry.date, entry.venue, entry.edition, '观影记录'].filter(Boolean).join(' · '), entry.note, {date:entry.date});
  for (const entry of links.writings || []) {
    const context = entry.readingContext || {};
    add(entry, 'body', [kinds[context.kind || entry.writingKind],entry.title].filter(Boolean).join(' · '),
      documentExcerpt(entry.body ?? entry.excerpt ?? '', entry.bodyFormat), context, item);
    add(entry, 'quote', '对应原文 · ' + entry.title, context.quote, context, item);
    for(const later of entry.addenda||[])add(entry,'addendum-'+later.id,'后来补记 · '+later.created,later.body,{...later.anchorContext,date:later.created},item);
  }
  for (const review of links.reviews || []) add(review, 'body', review.title,
    documentExcerpt(review.body || '', review.bodyFormat), {}, item);
  return passages;
}

export function materialTerms(query) { return String(query || '').trim().split(/\s+/u).filter(Boolean).slice(0,8); }
const literal = term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function materialMatches(value, query) { return materialTerms(query).every(term=>new RegExp(literal(term),'iu').test(value)); }
export function materialRanges(value, query, limit = 200) {
  const ranges = [];
  for (const term of materialTerms(query)) {
    let count=0;
    for (const match of value.matchAll(new RegExp(literal(term), 'giu'))) {
      ranges.push({start:match.index,end:match.index+match[0].length});
      if (++count >= limit) break;
    }
  }
  const merged = [];
  for (const range of ranges.sort((a,b)=>a.start-b.start || a.end-b.end)) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end,range.end);
    else merged.push({...range});
  }
  return merged.slice(0,limit);
}
export function materialSnippet(value, query, length = 160) {
  const first = materialRanges(value,query)[0]?.start || 0;
  const start = Math.max(0,first-40), end = Math.min(value.length,start+length);
  return (start ? '…' : '') + value.slice(start,end) + (end < value.length ? '…' : '');
}
export function highlightMaterial(value, query) {
  const ranges=materialRanges(value,query); let start=0, html='';
  for(const range of ranges){html+=escapeHtml(value.slice(start,range.start))+'<mark>'+escapeHtml(value.slice(range.start,range.end))+'</mark>';start=range.end;}
  return html+escapeHtml(value.slice(start));
}
export function materialCitation(passage, quote, format = MARKDOWN) {
  const content = format === MARKDOWN ? quote.split(/\r?\n/).map(line=>'> '+line).join('\n') : quote;
  const references = [makeDocumentLink(passage.title,'/items/'+passage.id), passage.citationLabel || passage.label];
  if(passage.parent)references.push('出自 '+makeDocumentLink(passage.parent.title,'/items/'+passage.parent.id));
  references.push(passage.bibliography,passage.locator);
  return '\n\n'+content+'\n\n—— '+references.filter(Boolean).join(' · ')+'\n\n';
}
