import assert from 'node:assert/strict';
import test from 'node:test';
import { MARKDOWN, PLAIN_TEXT, makeDocumentImage, parseDocumentImage, renderDocument, documentColumns, setDocumentColumns, documentExcerpt } from '../public/document-format.js';
import { WRITING_GUIDE } from '../public/writing-workspace.js';

test('image layout round trips captions and constrains wrapping widths', () => {
  for (const flow of ['wrap-left','wrap-right']) {
    const source=makeDocumentImage('图版 [一]', '/assets/folio.webp', '100', 'center', flow);
    assert.deepEqual(parseDocumentImage(source), {caption:'图版 [一]',url:'/assets/folio.webp',width:'50',align:flow.slice(5),flow,span:'column'});
    assert.match(renderDocument(source+'\n\n正文\n\n## 下一章',MARKDOWN),new RegExp('image-'+flow));
  }
  assert.equal(makeDocumentImage('图','https://example.com/a.png','50','right'), '![图](https://example.com/a.png "width=50 align=right")');
  assert.equal(parseDocumentImage('![图](javascript:alert(1))'),null);
  assert.doesNotMatch(makeDocumentImage('图','/assets/folio.webp','25','left','"><script>'), /flow=|script/);
});

test('column metadata is idempotent, reversible, and hidden only in Markdown', () => {
  const body='# 标题\r\n\r\n原文 **重点**\r\n';
  const columns=setDocumentColumns(body,2);
  assert.equal(documentColumns(columns),2);
  assert.equal(setDocumentColumns(columns,2),columns);
  assert.equal(setDocumentColumns(columns,1),body);
  assert.match(renderDocument(columns,MARKDOWN),/class="document-layout document-columns"/);
  assert.doesNotMatch(renderDocument(columns,MARKDOWN),/liucang:columns/);
  assert.doesNotMatch(documentExcerpt(columns,MARKDOWN),/liucang:columns/);
  assert.match(renderDocument(columns,PLAIN_TEXT),/liucang:columns/);
});

test('built-in practice guide renders real examples without scripts', () => {
  const html=renderDocument(WRITING_GUIDE,MARKDOWN);
  assert.match(html, /image-span-all/);
  assert.match(html, /<code># 主标题<\/code>/);
  assert.match(html, /<strong>重点<\/strong>/);
  assert.match(html, /<blockquote>/);
  assert.doesNotMatch(html, /<script/);
});

test('image spans persist independently of article columns and retain safe legacy syntax', () => {
  for (const span of ['column','all']) {
    const source=makeDocumentImage('图注','/assets/folio.webp','75','center','block',span);
    assert.equal(parseDocumentImage(source).span,span);
    for (const columns of [1,2]) {
      const html=renderDocument(setDocumentColumns(source+'\n\n后文',columns),MARKDOWN);
      assert.match(html,/image-width-75/);
      assert.equal(html.includes('image-span-all'),span==='all');
      assert.match(html,/后文/);
    }
  }
  assert.equal(parseDocumentImage('![旧图](/assets/folio.webp)').span,'column');
});

test('section headings stay with the first block without trapping a full chapter or spanning image', () => {
 const html=renderDocument(setDocumentColumns('## 小节\n\n第一段\n\n第二段\n\n## 图版\n\n'+makeDocumentImage('图','/assets/folio.webp','100','center','block','all'),2),MARKDOWN);
 assert.match(html,/<div class="document-section-lead"><h3>小节<\/h3><p>第一段<\/p><\/div><p>第二段<\/p>/);
 assert.match(html,/<div class="document-section-lead document-section-span"><h3>图版/);
});

test('highlight composes with emphasis and leaves code and plain text literal', () => {
  const text='==**甲**== **==乙==** `==丙==`';
  assert.equal(renderDocument(text,MARKDOWN),'<p><mark><strong>甲</strong></mark> <strong><mark>乙</mark></strong> <code>==丙==</code></p>');
  assert.equal(renderDocument(text,PLAIN_TEXT),text);
  assert.match(renderDocument('==<script>==',MARKDOWN),/<mark>&lt;script&gt;<\/mark>/);
});
