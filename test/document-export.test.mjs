import test from 'node:test';
import assert from 'node:assert/strict';
import { documentExportSnapshot, imagePDF } from '../public/document-export.js';
import { documentCodecs, registerDocumentCodec, decodeDocumentFile, validateDocumentSnapshot } from '../public/document-codecs.js';
import { writingHeadings, moveWritingSection } from '../public/writing-tools.js';
import { MARKDOWN, setDocumentColumns } from '../public/document-format.js';

test('portable document JSON round trips layout and rejects unsupported or malformed data', async()=>{
  const snapshot=documentExportSnapshot({title:'文稿',body:setDocumentColumns('## 小节\n\n![图](/assets/folio.webp "width=100 align=center span=all")',2),format:MARKDOWN});
  const blob=await documentCodecs().find(c=>c.id==='liucang-json').encode(snapshot);
  const result=await decodeDocumentFile({name:'稿件.json',text:()=>blob.text()});
  assert.equal(result.body,snapshot.body);assert.equal(result.format,MARKDOWN);assert.equal(snapshot.columns,2);
  assert.throws(()=>validateDocumentSnapshot({...snapshot,format:'html@evil'}));
  assert.throws(()=>validateDocumentSnapshot({...snapshot,body:123}));
  assert.equal(await decodeDocumentFile({name:'稿件.unknown'}),null);
});
test('code-level codecs can register both directions and normalize imports before preview',async()=>{
  const remove=registerDocumentCodec('test-codec',{name:'测试',extension:'.sample',decode:async()=>({title:'标题',body:'正文',format:MARKDOWN}),encode:async()=>new Blob(['export'])});
  assert.equal((await decodeDocumentFile({name:'a.sample'})).body,'正文');
  assert.throws(()=>registerDocumentCodec('test-codec',{}));remove();
  assert.equal(await decodeDocumentFile({name:'a.sample'}),null);
});
test('outline movement keeps nested sections and refuses moving a parent into its child',()=>{
  const source=setDocumentColumns('# 标题\n\n## 甲\n\nA\n\n### 甲子\n\nB\n\n## 乙\n\nC\n\n## 丙\n\nD\n',2);
  const heads=Object.fromEntries(writingHeadings(source).map(h=>[h.title,h.offset]));
  const moved=moveWritingSection(source,heads.甲,heads.乙,true);
  assert.ok(moved.indexOf('## 乙')<moved.indexOf('## 甲'));
  assert.ok(moved.indexOf('### 甲子')<moved.indexOf('## 丙'));
  assert.equal(moveWritingSection(source,heads.甲,heads.甲子),source);
  assert.ok(moveWritingSection(source,heads.丙,heads.甲).indexOf('## 丙')<moveWritingSection(source,heads.丙,heads.甲).indexOf('## 甲'));
  assert.equal(moved.startsWith('<!-- liucang:columns=2 -->'),true);
});
test('PDF writer emits exact object and xref byte offsets for multiple image pages',async()=>{
  const pdf=await imagePDF([{width:1,height:1,bytes:new Uint8Array([255,216,255,217])},{width:2,height:2,bytes:new Uint8Array([255,216,255,217])}]);
  const bytes=new Uint8Array(await pdf.arrayBuffer()),text=new TextDecoder().decode(bytes);
  assert.match(text,/\/Count 2/);assert.match(text,/\/MediaBox \[0 0 540 960\]/);
  const xref=Number(/startxref\n(\d+)/.exec(text)[1]);assert.equal(new TextDecoder().decode(bytes.slice(xref,xref+4)),'xref');
  const lines=text.slice(xref).split('\n');
  for(let i=1;i<9;i++){const offset=Number(lines[i+2].slice(0,10));assert.equal(new TextDecoder().decode(bytes.slice(offset,offset+7)),`${i} 0 obj`);}
});
