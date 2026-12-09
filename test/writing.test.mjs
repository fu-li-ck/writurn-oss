import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DOCUMENT_FORMATS, MARKDOWN, PLAIN_TEXT, documentLinks, makeDocumentLink, makeDocumentImage, imageDestination, projectFields, redactDocumentLinks, renderDocument } from '../public/document-format.js';
import { pluginRegistry, resolveEditor } from '../public/plugin-platform.js';
import { manifest } from '../src/manifest.mjs';
import { reviewPlugin } from '../src/plugin-review.mjs';

const load = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
const writing = load('../plugins/writing-tools.json');
const outline = load('../examples/review-outline.json');
const officialTypes = ['books', 'films', 'music', 'essays', 'articles'].map(file => load(`../plugins/${file}.json`));
const active = spec => ({ ...manifest(spec), enabled: true });
const film = 'liucang-films/film';
test('document images render safe captions and bounded layout while preserving Markdown', () => {
  const source=makeDocumentImage('图注 <script>','https://example.com/photo.png','50','right');
  const html=renderDocument(source,MARKDOWN);
  assert.match(html,/image-width-50 image-align-right/);
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/<script>/);
  assert.equal(imageDestination('javascript:alert(1)'),null);
  assert.equal(imageDestination('data:image/svg+xml,test'),null);
  assert.equal(imageDestination('https://user:secret@example.com/x'),null);
  assert.match(renderDocument('![说明](https://example.com/a.png)',MARKDOWN),/<figure/);
  assert.doesNotMatch(renderDocument(source,PLAIN_TEXT),/<img/);
});

test('text and Markdown render safe references in the flow of a sentence', () => {
  const path = '/items/2a7b1c3e-0b4f-4a52-ba9a-ac45b38ec522';
  const citation = makeDocumentLink('我的[读书笔记]', path);
  const website = makeDocumentLink('维基资料', 'https://example.org/Film_(2020)');
  assert.equal(makeDocumentLink('危险协议', 'javascript:alert(1)'), '');
  assert.equal(makeDocumentLink('隐藏身份', 'https://user:secret@example.org/'), '');
  for (const format of [PLAIN_TEXT, MARKDOWN]) {
    const source = `我在${citation}后面附了${website}。`;
    assert.deepEqual(documentLinks(source, format).map(link => link.label), ['我的[读书笔记]', '维基资料']);
    assert.match(renderDocument(source, format), /我在<a[^>]+>我的\[读书笔记\]<\/a>后面附了<a[^>]+>维基资料<\/a>。/);
    const shared = redactDocumentLinks(source, format, new Set());
    assert.doesNotMatch(shared, /2a7b1c3e/);
    assert.match(renderDocument(shared, format), /我在我的\[读书笔记\]后面附了<a/);
  }
  assert.equal(documentLinks(`\`${citation}\``, MARKDOWN).length, 0);
  assert.match(renderDocument(`**${citation}**`, MARKDOWN), /<strong><a/);
  assert.doesNotMatch(renderDocument('[坏链接](javascript:alert(1))', PLAIN_TEXT), /<a/);
});

test('editor preference respects the draft format, account fallback and explicit override', () => {
  const tools = active(writing);
  const custom = active(outline);
  const registry = pluginRegistry([tools, custom]);
  const prefs = { [film]: 'review-outline/outline', '*': 'liucang-writing/focus' };
  assert.equal(resolveEditor(registry, prefs, film, '').editor.defaultFormat, MARKDOWN);
  assert.equal(resolveEditor(registry, prefs, film, PLAIN_TEXT).editor.key, 'liucang-writing/focus');
  assert.equal(resolveEditor(registry, prefs, film, PLAIN_TEXT).unavailable, '评论提纲');
  assert.equal(resolveEditor(registry, prefs, film, MARKDOWN, 'core/basic').editor.key, 'core/basic');
  const disabled = pluginRegistry([tools, { ...custom, enabled: false }]);
  assert.equal(resolveEditor(disabled, prefs, film, MARKDOWN).editor.key, 'liucang-writing/focus');
  assert.equal(resolveEditor(registry, prefs, film, MARKDOWN).editor.key, 'review-outline/outline');
});

test('a custom editor compares against all five official types and reports format fallbacks', () => {
  const report = reviewPlugin(outline, officialTypes, []);
  assert.equal(report.compatible, true);
  assert.deepEqual(report.bindings.map(binding => binding.type).sort(), [
    'liucang-books/book', 'liucang-films/film', 'liucang-music/music', 'liucang-essays/essay', 'liucang-articles/article',
  ].sort());
  assert.ok(report.bindings.every(binding => binding.formats[0] === MARKDOWN && binding.comparisonOnly));
  assert.ok(report.diagnostics.some(entry => entry.code === 'editor-format-fallback' && entry.path === '/draft/contributes/0/formats'));
  const draft = structuredClone(outline);
  draft.contributes[0].formats.push('html@1');
  assert.equal(reviewPlugin(draft, officialTypes, []).compatible, false);
  assert.equal(Object.hasOwn(DOCUMENT_FORMATS, 'html@1'), false);
});

test('host renders formatted reviews and safely falls back for unknown documents', () => {
  const text = '# 片段\n\n**不错**\n\n- `单行`\n\n> <img src=x onerror=alert(1)>';
  const html = renderDocument(text, MARKDOWN);
  assert.match(html, /<h2>片段<\/h2>.*<strong>不错<\/strong>/);
  assert.match(html, /<ul><li><code>单行<\/code><\/li><\/ul>/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img/);
  assert.equal(renderDocument('<b>原文</b>', 'future@1'), '&lt;b&gt;原文&lt;/b&gt;');
  const fields = manifest(officialTypes[1]).contributes[0].fields;
  assert.deepEqual(projectFields({ director: '某导演', rating: 's' }, fields), [
    { id: 'director', label: '导演', text: '某导演' }, { id: 'rating', label: '我的档位', text: '夯' },
  ]);
});
