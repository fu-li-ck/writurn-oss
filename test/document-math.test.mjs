import test from 'node:test';
import assert from 'node:assert/strict';
import { renderDocument, renderWritingDocument, MARKDOWN, PLAIN_TEXT, documentLinks } from '../public/document-format.js';
import { documentMathRanges, renderDocumentMath, MATH_SOURCE_LIMIT } from '../public/document-math.js';
import { writingBlocks, writingEdit, writingMathEdit } from '../public/writing-tools.js';
import { LACAN_MATH_EXAMPLE } from '../public/writing-workspace.js';

test('Lacan example renders fantasy and four discourse arrangements as accessible math',()=>{
  const html=renderWritingDocument(LACAN_MATH_EXAMPLE,MARKDOWN);
  assert.equal((html.match(/class="document-math /g)||[]).length,6);
  assert.equal((html.match(/class="katex-mathml"/g)||[]).length,6);
  assert.equal((html.match(/document-math-block/g)||[]).length,5);
  assert.doesNotMatch(html,/document-math-error/);
  for(const symbol of ['lozenge','longrightarrow','cancel','S_1','S_2'])assert.ok(html.includes(symbol));
});

test('inline delimiters respect code, ordinary currency and plain text',()=>{
  assert.equal((renderDocument(String.raw`幻想 $\cancel{S}\lozenge a$，以及 \(x^2\)。`,MARKDOWN).match(/document-math-inline/g)||[]).length,2);
  for(const source of ['`$x$`','价格 $5 和 $10。',String.raw`价格 \$5`,'$$没有独立成块'])assert.doesNotMatch(renderDocument(source,MARKDOWN),/class="katex"/);
  assert.doesNotMatch(renderDocument('$x$',PLAIN_TEXT),/katex/);
  assert.equal(documentLinks('$[not a link](https://example.org)$',MARKDOWN).length,0);
});

test('display fences and editing ranges preserve multiline formulas as one block',()=>{
  for(const separator of ['\n','\r\n']) {
    const expression=String.raw`\begin{aligned}x&=1\\`+separator+separator+String.raw`y&=2\end{aligned}`;
    const formula='$$'+separator+expression+separator+'$$';
    const source='之前'+separator+separator+formula+separator+separator+'之后';
    const ranges=documentMathRanges(source);assert.equal(ranges.length,1);assert.equal(ranges[0].source,expression);
    assert.equal((renderDocument(source,MARKDOWN).match(/document-math-block/g)||[]).length,1);
    assert.deepEqual(writingBlocks(source).map(range=>source.slice(range.start,range.end)),['之前',formula,'之后']);
  }
  assert.equal(documentMathRanges(String.raw`\[x^2\]`).length,1);
  assert.equal(documentMathRanges('$$x^2$$').length,1);
  assert.equal(documentMathRanges('$$\nx^2\n\n正文仍可读').length,0);
  assert.match(renderDocument('$$\nx^2\n\n正文仍可读',MARKDOWN),/正文仍可读/);
});

test('math insertion wraps selections and selects only editable TeX',()=>{
  for(const kind of ['math','equation']) {
    const source='之前 x^2 之后',edit=writingEdit(source,3,6,kind);
    const next=source.slice(0,edit.start)+edit.text+source.slice(edit.end);
    assert.equal(next.slice(edit.caretStart,edit.caretEnd),'x^2');
    assert.match(renderDocument(next,MARKDOWN),/class="katex"/);
  }
});

test('invalid and untrusted TeX stays escaped, bounded and isolated',()=>{
  for(const source of [String.raw`\frac{a}{`,String.raw`\def\loop{\loop}\loop`,'x'.repeat(MATH_SOURCE_LIMIT+1)]) {
    const html=renderDocumentMath(source,true);assert.match(html,/document-math-error/);assert.doesNotMatch(html,/<script>/);
  }
  assert.doesNotMatch(renderDocumentMath('<script>alert(1)</script>',true),/<script>/);
  for(const source of [String.raw`\href{javascript:alert(1)}{bad}`,String.raw`\includegraphics{https://example.org/track.png}`,String.raw`\htmlClass{owned}{x}`]) {
    const html=renderDocumentMath(source);assert.doesNotMatch(html,/<a |<img |class="owned"/);
  }
  renderDocumentMath(String.raw`\gdef\private{123}\private`);
  assert.match(renderDocumentMath(String.raw`\private`),/document-math-error/);
});

test('rendered formula locations identify exact occurrences through Markdown structure',()=>{
  const source='<!-- liucang:columns=2 -->\n# 标题 $x$\n\n**第一次 $x$**，第二次 ==$x$==。\n\n- 列表 \\(a_i\\)\n- `代码 $x$`\n\n> 引用 *$x$*\n\n$$\n\\frac{a}{b}\n$$';
  const html=renderDocument(source,MARKDOWN);
  const slices=[...html.matchAll(/data-math-start="(\d+)" data-math-end="(\d+)"/g)].map(match=>source.slice(Number(match[1]),Number(match[2])));
  assert.deepEqual(slices,['$x$','$x$','$x$','\\(a_i\\)','$x$','$$\n\\frac{a}{b}\n$$']);
});

test('formula transactions preserve surrounding prose, links, delimiters and exact version',()=>{
  const before='<!-- liucang:columns=2 -->\n我的笔记与[链接](https://example.org)。\n\n';
  const source=before+'$x$ 与 $x$，后面的文字保持。';
  const start=source.lastIndexOf('$x$'),updated=writingMathEdit(source,start,start+3,String.raw`\frac{S_1}{a}`,false);
  assert.equal(updated.value,before+'$x$ 与 $\\frac{S_1}{a}$，后面的文字保持。');
  assert.equal(updated.value.slice(updated.start,updated.end),'$\\frac{S_1}{a}$');
  const block=writingMathEdit(source,start,start+3,'x^2',true);
  assert.equal(block.value,before+'$x$ 与 \n\n$$\nx^2\n$$\n\n，后面的文字保持。');
  assert.equal(writingMathEdit(source,start,start+3,null).value,before+'$x$ 与 ，后面的文字保持。');
  const nested='前文 **==$x$==** 后文';assert.equal(writingMathEdit(nested,nested.indexOf('$x$'),nested.indexOf('$x$')+3,null).value,'前文  后文');
  assert.throws(()=>writingMathEdit(source,-1,3,'x'),/位置已失效/);
});
