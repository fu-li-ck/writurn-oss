import test from 'node:test';
import assert from 'node:assert/strict';
import { writingEdit, writingStats, writingHeadings, writingInsertHeading, writingBlocks,writingClickOffset } from '../public/writing-tools.js';
import { mountWritingDraft } from '../public/writing-drafts.js';
import { materialPassages } from '../public/writing-layout.js';
import { materialCitation, materialRanges, materialSnippet, highlightMaterial } from '../public/writing-materials.js';
import { matchWorkspaceItem } from '../public/writing-workspace.js';

test('writing materials preserve the source of viewing notes, excerpts and reviews', () => {
  const work = { id:'work', title:'同名作品', fields:{}, body:'' };
  const passages = materialPassages(work, {
    viewings:[{date:'2026-11-24', note:'第二次观看'}],
    writings:[{id:'excerpt', title:'一则书摘', excerpt:'原文片段'}],
    reviews:[{id:'review', title:'同名作品', body:'我的判断'}]
  });
  assert.deepEqual(passages.map(p => [p.id,p.text]), [['work','第二次观看'],['excerpt','原文片段'],['review','我的判断']]);
  assert.deepEqual(materialPassages(work,{}), []);
});

test('workspace search covers manuscript body, abstract and linked work independently', () => {
  const item = {title:'札记', body:'About Cinema', fields:{abstract:'声音与距离'},tags:[]};
  for (const query of ['cinema','距离','重映']) assert.ok(matchWorkspaceItem(item, query, {title:'重映的春天'}));
  assert.equal(matchWorkspaceItem(item, '重映'), false);
  assert.ok(matchWorkspaceItem(item,'电影乙',null,[{title:'书甲'},{title:'电影乙'}]));
  assert.equal(matchWorkspaceItem(item,'未关联的作品',null,[{title:'书甲'}]),false);
});

test('click positions return to the actual source text across repeated prose, markup and Unicode',()=>{
  const text='第一句。第一句。重新理解。';
  assert.equal(writingClickOffset(text,[text],0,9),9);
  const source='前面的**判断**与[另一个判断](/items/abc)相互照应。';
  const chunks=['前面的','判断','与','另一个判断','相互照应。'];
  assert.equal(writingClickOffset(source,chunks,1,1),source.indexOf('判断')+1);
  assert.equal(writingClickOffset(source,chunks,3,3),source.indexOf('另一个判断')+3);
  assert.equal(writingClickOffset(source,chunks,4,2),source.indexOf('相互照应')+2);
  assert.equal(writingClickOffset('中文😀末尾',['中文😀末尾'],0,3),2);
  assert.equal(writingClickOffset('## 标题',['标题'],0,1),4);
  assert.equal(writingClickOffset('正文',['不存在的文本'],0,2),null);
});

test('material passages keep full reading text, distinguish original from thought and carry edition locators',()=>{
  const book={id:crypto.randomUUID(),title:'同名书',fields:{author:'作者',edition:'甲版',isbn:'9781'}},noteId=crypto.randomUUID(),long='前'.repeat(500)+'后半段观点';
  const entries=materialPassages(book,{writings:[{id:noteId,title:'我的理解',body:long,excerpt:'过时截断',readingContext:{kind:'thought',quote:'对应原句',chapter:'第二章',page:'42–43'}}]});
  assert.equal(entries[0].text,long);assert.equal(entries[0].label,'阅读想法 · 我的理解');assert.equal(entries[1].label,'对应原文 · 我的理解');
  assert.equal(entries[0].locator,'第二章 · 页码 42–43');assert.equal(entries[0].parent.id,book.id);
  const citation=materialCitation(entries[1],'对应原句');
  for(const part of ['/items/'+noteId,'/items/'+book.id,'甲版','42–43','> 对应原句'])assert.ok(citation.includes(part));
  assert.equal(citation.split('我的理解').length-1,1);
  assert.ok(!materialCitation(entries[0],'自己的话','plain-text@1').includes('> 自己的话'));
  assert.ok(!materialCitation(entries[0],'自己的话').includes('过时截断'));
});

test('literal material search highlights safely and finds exact Unicode ranges past the old preview',()=>{
  const value='前'.repeat(500)+'A+B <img> 😀 思想 思想';
  const ranges=materialRanges(value,'a+b 思想');assert.equal(value.slice(ranges[0].start,ranges[0].end),'A+B');assert.equal(ranges.length,3);
  assert.ok(materialSnippet(value,'思想').startsWith('…'));assert.ok(materialSnippet(value,'思想').includes('思想'));
  assert.equal(highlightMaterial('<img onerror=x> a+b','a+b'), '&lt;img onerror=x&gt; <mark>a+b</mark>');
  assert.deepEqual(materialRanges('İx','x'),[{start:1,end:2}]);assert.deepEqual(materialRanges('anything','['),[]);
});

test('material hit navigation bounds repeated matches and keeps early hits across keyword order',()=>{
  const ranges=materialRanges('乙 '+ '甲 '.repeat(250),'甲 乙');
  assert.equal(ranges.length,200);assert.deepEqual(ranges[0],{start:0,end:1});
  const book={id:'book',title:'书名',body:'正文',fields:{}},entries=materialPassages(book,{writings:[{id:'line',title:'划线',body:'原文',readingContext:{kind:'underline'}}],viewings:[{id:'v',note:'镜头'}]});
  assert.equal(entries[0].scope,'notes');assert.equal(entries[1].scope,'viewing');assert.equal(entries[2].scope,'original');
});

const apply = (value, edit) => value.slice(0,edit.start) + edit.text + value.slice(edit.end);
test('live blocks keep exact source ranges, list lines and trailing insertion points', () => {
  const value='# 标题\n\n- 甲\n- 乙\n\n[来源](https://example.com)\n\n';
  const blocks=writingBlocks(value);
  assert.deepEqual(blocks.map(b=>value.slice(b.start,b.end)),['# 标题','- 甲\n- 乙','[来源](https://example.com)','']);
  assert.deepEqual(writingBlocks(''),[{start:0,end:0}]);
  const b=blocks[1], next=value.slice(0,b.start)+'新的段落'+value.slice(b.end);
  assert.ok(next.endsWith('[来源](https://example.com)\n\n'));
});
test('outline retains hierarchy, duplicate titles and all chapters with exact offsets', () => {
  const value='# 开篇\r\n\r\n## 相同\r\n段落\n### 相同\n#### 不支持\n> # 引用\n没有标题';
  const rows=writingHeadings(value);
  assert.deepEqual(rows.map(r=>[r.title,r.level]),[['开篇',1],['相同',2],['相同',3]]);
  for(const row of rows) assert.equal(value.slice(row.offset,row.offset+row.level),'#'.repeat(row.level));
  assert.equal(writingHeadings('# 章节\n'.repeat(100)).length,100);
});
test('inserting a chapter preserves the current line and following prose', () => {
  const source='不可拆开的段落\n后续文字';
  const edit=writingInsertHeading(source,3,2), result=apply(source,edit);
  assert.ok(result.startsWith('不可拆开的段落\n\n## 新章节'));
  assert.ok(result.endsWith('后续文字'));
  assert.equal(result.slice(edit.caretStart,edit.caretEnd),'新章节');
  assert.equal(apply('',writingInsertHeading('',0,3)),'### 新章节\n\n');
});
test('formatting toggles preserve selected prose and multiline selection', () => {
  for (const kind of ['bold','italic','code']) {
    const source='开头 正文 结尾';
    const edit=writingEdit(source,3,5,kind), formatted=apply(source,edit);
    assert.equal(apply(formatted,writingEdit(formatted,edit.caretStart,edit.caretEnd,kind)),source);
  }
  for (const kind of ['heading','quote','list','numbered']) {
    const source='甲\n乙\n丙';
    const edit=writingEdit(source,0,4,kind), formatted=apply(source,edit);
    assert.equal(formatted.split('\n').at(-1),'丙');
    assert.equal(apply(formatted,writingEdit(formatted,edit.caretStart,edit.caretEnd,kind)),source);
  }
  assert.equal(apply('**文字**',writingEdit('**文字**',0,6,'bold')),'文字');
});
test('writing statistics handle blank text, Unicode and paragraph breaks', () => {
  assert.deepEqual(writingStats(' \n\n '),{characters:0,paragraphs:0,minutes:0});
  assert.deepEqual(writingStats('你好🌿\n\n第二段'),{characters:6,paragraphs:2,minutes:1});
  assert.equal(writingStats('字'.repeat(801)).minutes,3);
});
function fixture(t, request) {
  t.mock.method(globalThis,'FormData',function(form) { return Object.entries(form.values); });
  const form=new EventTarget();
  const status={textContent:''};
  Object.assign(form,{dataset:{form:'item',id:''},values:{title:'我的手稿',body:'第一段'},elements:{},querySelector:()=>status});
  return {form,status,draft:mountWritingDraft(form,{request,isCurrent:()=>true})};
}
test('continuing after formal save starts a fresh draft linked to the saved item', async t => {
  const calls=[];
  const {form,draft}=fixture(t,async (url,method,body) => { calls.push({url,method,body}); return {draft:{revision:(body?.revision || 0)+1}}; });
  await draft.save();
  const original=calls[0].url;
  await draft.finish();
  form.dataset.id='saved-item'; draft.resume();
  assert.equal(draft.clean(),true);
  await draft.flush();
  assert.equal(calls.length,2);
  form.values.body+='\n\n继续写作'; await draft.save();
  assert.notEqual(calls[2].url,original);
  assert.equal(calls[2].body.revision,0);
  assert.equal(calls[2].body.payload.item,'saved-item');
  assert.equal(calls[1].method,'DELETE');
  assert.equal(calls[2].body.payload.values.body,form.values.body);
  await draft.finish();
});
test('a stale draft never silently overwrites another version and can fork', async t => {
  let fail=true; const writes=[];
  const {draft,status}=fixture(t,async (url,method,body) => {
    writes.push({url,method,body});
    if (fail) throw Object.assign(new Error('conflict'),{status:409});
    return {draft:{revision:1}};
  });
  await assert.rejects(draft.save(),{status:409});
  await assert.rejects(draft.flush(),{status:409});
  assert.equal(writes.length,1);
  assert.match(status.textContent,/副本/);
  fail=false; await draft.fork();
  assert.notEqual(writes[1].url,writes[0].url);
  assert.equal(writes[1].body.revision,0);
  assert.equal(draft.clean(),true);
  await draft.finish();
});

import {mergeWritingBlocks} from '../public/writing-tools.js';
test('boundary deletion removes only paragraph separators and preserves metadata and Unicode',()=>{
  const prefix='<!-- liucang:columns=2 -->\n',a='前😀半',b='**后半**',source=prefix+a+'\n\n'+b;
  const left={start:prefix.length,end:prefix.length+a.length},right={start:left.end+2,end:source.length};
  const edit=mergeWritingBlocks(source,left,right);assert.equal(edit.value,prefix+a+b);assert.equal(edit.caret,left.end);
  assert.equal(mergeWritingBlocks('内容\n\n',{start:0,end:2},{start:4,end:4}).value,'内容');
  assert.equal(mergeWritingBlocks('\n\n后文',{start:0,end:0},{start:2,end:4}).value,'后文');
  assert.equal(mergeWritingBlocks('前文和后文',{start:0,end:2},{start:3,end:5}),null);
  assert.equal(mergeWritingBlocks('x',{start:-1,end:0},{start:0,end:1}),null);
});
