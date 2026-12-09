import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {manifest} from '../src/manifest.mjs';
import {PROJECT,CHAPTER,orderedChapters,compileLongform,chapterCharacters} from '../public/longform.js';
const chapter=(id,project,position,body='正文 $x$')=>({id,type:CHAPTER,title:id,created:'2026-11-27',fields:{project,position},body,bodyFormat:'markdown@1'});
test('longform is an independent optional plugin with shared document contracts',()=>{
 const spec=manifest(JSON.parse(readFileSync(new URL('../plugins/longform.json',import.meta.url),'utf8')));
 assert.equal(spec.id,'liucang-longform');assert.deepEqual(spec.contributes.map(x=>spec.id+'/'+x.id),[PROJECT,CHAPTER]);assert.ok(spec.contributes.every(x=>x.writing.contract==='document.editor@1'));
});
test('chapter ordering isolates projects and does not mutate original items',()=>{
 const items=[chapter('b','p',2),chapter('x','other',0),chapter('a','p',1)];const snapshot=structuredClone(items);
 assert.deepEqual(orderedChapters(items,'p').map(x=>x.id),['a','b']);assert.deepEqual(items,snapshot);assert.ok(chapterCharacters(items[0])>0);
});
test('full-book compilation preserves long source and formulas without including private plans',()=>{
 const project={title:'书稿',body:'不自动导出我的计划'};const body='长篇'.repeat(40000)+'\n\n$$\n\\frac{a}{b}\n$$';
 const chapters=[chapter('一','p',1,'<!-- liucang:columns=2 -->\n'+body),chapter('二','p',2,body)];
 const text=compileLongform(project,chapters);assert.ok(text.length>120000);assert.ok(text.includes(body));assert.equal(text.split(body).length,3);assert.ok(!text.includes(project.body));assert.ok(!text.includes('liucang:columns'));assert.ok(text.indexOf('## 一')<text.indexOf('## 二'));
});
