import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeMarkdownDocument,decodeMarkdownDocument,decodeDocumentFile,imageArchive,readStoredArchive,markdownBundle} from '../public/document-codecs.js';
test('portable Markdown preserves exact body, layout marker, formulas, title and trailing whitespace',async()=>{
 const snapshot={title:'日常 "与" 阅读',format:'markdown@1',body:'<!-- liucang:columns=2 -->\n\n# 原有标题\n\n公式 $x_i$\n\n  '};
 const result=decodeMarkdownDocument(encodeMarkdownDocument(snapshot));assert.equal(result.title,snapshot.title);assert.equal(result.body,snapshot.body);assert.equal(result.format,snapshot.format);
 const file=new File([encodeMarkdownDocument(snapshot)],'稿件.md');assert.equal((await decodeDocumentFile(file)).body,snapshot.body);
 assert.equal(decodeMarkdownDocument('# 普通文件\n\n内容').title,'普通文件');
 assert.throws(()=>decodeMarkdownDocument('---\nliucang_document: 1\ntitle: bad\nformat: "markdown@1"\n---\nx'),/损坏/);
});
test('bundle archive verifies checksums and rejects foreign paths without filesystem extraction',async()=>{
 const blob=await imageArchive([{name:'document.md',blob:new Blob(['原稿'])}]),bytes=new Uint8Array(await blob.arrayBuffer());
 assert.equal(new TextDecoder().decode(readStoredArchive(bytes).get('document.md')),'原稿');
 const corrupted=bytes.slice();corrupted[45]^=1;assert.throws(()=>readStoredArchive(corrupted));
 const unsafe=await imageArchive([{name:'../outside.md',blob:new Blob(['no'])}]),unsafeBytes=new Uint8Array(await unsafe.arrayBuffer());assert.throws(()=>readStoredArchive(unsafeBytes),/文件名/);
});
test('Markdown bundle round trips without modifying source and deduplicates repeated pictures',async()=>{
 const saved=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response(new Uint8Array([137,80,78,71]),{headers:{'content-type':'image/png'}});};
 try{const snapshot={title:'图文',format:'markdown@1',body:'开头\n\n![图一](https://example.org/a.png)\n\n![图二](https://example.org/a.png)\n'},original=structuredClone(snapshot),blob=await markdownBundle(snapshot),result=await decodeDocumentFile(new File([blob],'图文.zip'));assert.equal(calls,1);assert.equal(result.images.length,1);assert.equal(result.title,'图文');assert.equal(result.body.split('liucang-attachment-0').length,3);assert.deepEqual(snapshot,original);}finally{globalThis.fetch=saved;}
});
