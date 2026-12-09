import { parse } from 'parse5';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';
import { check, string, url } from '../manifest.mjs';
import { readCatalog, catalogUrl } from '../catalog-http.mjs';

const plain = (value, max = 2000) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export function normalizeDoi(value) {
  const text = String(value || '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
  return /^10\.\d{4,9}\/\S{1,180}$/i.test(text) ? text.toLowerCase() : '';
}
export function crossrefRecord(record) {
  const doi = normalizeDoi(record.DOI);
  const year = record.published?.['date-parts']?.[0]?.[0] || record.issued?.['date-parts']?.[0]?.[0];
  const safe = value => { try { return url(value); } catch { return ''; } };
  return { title: plain(record.title?.[0], 150), author: (record.author || []).slice(0, 30).map(author => plain(author.name || [author.given, author.family].filter(Boolean).join(' '), 100)).join(' / ').slice(0, 2000),
    year: Number.isInteger(year) && year >= 1000 && year <= 2200 ? year : '', doi,
    venue: plain(record['container-title']?.[0] || record.publisher), abstract: plain(record.abstract),
    kind: record.type === 'book-chapter' ? 'chapter' : 'paper', source: doi ? 'https://doi.org/' + doi : safe(record.URL),
    fulltext: safe(record.link?.find(link => link['content-type'] === 'application/pdf')?.URL), provider: 'Crossref' };
}
export async function searchResearch(input, read = readCatalog) {
  const query = string(input.query, 250, '检索词');
  const author = string(input.author, 150, '作者');
  check(query || author, '请输入主题、标题、DOI 或作者');
  const page = input.page === undefined ? 1 : Number(input.page);
  check(Number.isInteger(page) && page >= 1 && page <= 20, '最多查看前 20 页，请缩小检索范围');
  const years = ['from', 'until'].map(key => {
    const raw = input[key];
    const value = raw === '' || raw === undefined ? raw : Number(raw);
    check(value === '' || value === undefined || (Number.isInteger(value) && value >= 1000 && value <= 2200), '年份需为 1000–2200 的整数');
    return value || null;
  });
  check(!years[0] || !years[1] || years[0] <= years[1], '起始年份不能晚于结束年份');
  const doi = normalizeDoi(query);
  if (doi) {
    const result = await read('https://api.crossref.org/works/' + encodeURIComponent(doi));
    return { results: result?.message ? [crossrefRecord(result.message)].filter(item => item.title) : [], page: 1, more: false, provider: 'Crossref' };
  }
  check(['', 'journal-article', 'book-chapter'].includes(input.kind || ''), '资料类型不支持');
  const filter = [years[0] && `from-pub-date:${years[0]}-01-01`, years[1] && `until-pub-date:${years[1]}-12-31`, input.kind && `type:${input.kind}`].filter(Boolean).join(',');
  const address = catalogUrl('https://api.crossref.org/works', { rows: 12, offset: (page - 1) * 12, ...(query ? { 'query.bibliographic': query } : {}), ...(author ? { 'query.author': author } : {}), ...(filter ? { filter } : {}) });
  const result = await read(address);
  const message = result?.message;
  check(Array.isArray(message?.items), '学术资料库未返回可用结果', 502);
  return { results: message.items.map(crossrefRecord).filter(item => item.title), page, more: page < 20 && page * 12 < message['total-results'], provider: 'Crossref' };
}

// Pin a verified public address at connection time; validate every redirect.
export function publicAddress(address) {
  if (isIP(address) === 6) return /^[23][0-9a-f]{0,3}:/i.test(address) && !/^(2001:(db8|0):|2002:)/i.test(address);
  if (isIP(address) !== 4) return false;
  const [a,b,c] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 && (c === 0 || c === 2) || b === 88 && c === 99)) ||
    (a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) || (a === 203 && b === 0 && c === 113));
}
export function parseArticleMetadata(html, source) {
  const doc = parse(html);
  const meta = new Map(); let title = '';
  const text = node => (node.value || '') + (node.childNodes || []).map(text).join('');
  function visit(node) {
    const attrs = Object.fromEntries((node.attrs || []).map(attr => [attr.name, attr.value]));
    if (node.tagName === 'meta') {
      const name = (attrs.name || attrs.property || '').toLowerCase();
      if (name && attrs.content) meta.set(name, [...(meta.get(name) || []), attrs.content]);
    }
    if (node.tagName === 'title' && !title) title = text(node);
    for (const child of node.childNodes || []) visit(child);
  }
  visit(doc);
  const pick = (...keys) => keys.map(key => meta.get(key)?.[0]).find(Boolean) || '';
  const doi = normalizeDoi(pick('citation_doi', 'dc.identifier'));
  const date = pick('citation_publication_date', 'article:published_time', 'date', 'dc.date');
  return { title: plain(pick('citation_title', 'og:title', 'twitter:title') || title, 150), author: plain((meta.get('citation_author') || [pick('author', 'dc.creator', 'article:author')]).join(' / ')),
    year: /^\d{4}/.test(date) ? Number(date.slice(0,4)) : '', venue: plain(pick('citation_journal_title', 'og:site_name') || new URL(source).hostname),
    abstract: plain(pick('description', 'og:description', 'dc.description')), doi, source, fulltext: '', kind: doi ? 'paper' : 'blog', provider: '网页元数据' };
}
export async function articleMetadata(value) {
  let address = new URL(url(string(value, 2048, '原文链接', true)));
  for (let hop = 0; hop < 4; hop++) {
    check(!address.port || address.port === '80' || address.port === '443', '仅支持公开网站的标准端口');
    check(!address.username && !address.password && ['https:', 'http:'].includes(address.protocol), '请输入公开网页链接');
    const hostname = address.hostname.replace(/^\[|\]$/g, '');
    const records = isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] : await lookup(hostname, { all: true }).catch(() => []);
    check(records.length && records.every(record => publicAddress(record.address)), '仅能读取公开互联网网页');
    const pinned = records.find(record => record.family === 4) || records[0];
    const result = await new Promise((resolve, reject) => {
      const send = address.protocol === 'https:' ? httpsRequest : httpRequest;
      const req = send(address, { agent: false, headers: { 'User-Agent': 'Liucang/0.2 (article metadata)', Accept: 'text/html' },
        lookup: (_host, options, callback) => options.all ? callback(null, [pinned]) : callback(null, pinned.address, pinned.family) }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400) { res.resume(); resolve({ location: res.headers.location }); return; }
        if (res.statusCode !== 200 || !/text\/html|application\/xhtml\+xml/i.test(res.headers['content-type'] || '')) {
          res.resume(); reject(new Error('网页未开放 HTML 资料，可手动填写，或下载文稿后导入')); return;
        }
        let size = 0; const chunks = [];
        res.on('data', chunk => { size += chunk.length; if (size > 2_000_000) req.destroy(new Error('网页过大，请手动填写资料')); else chunks.push(chunk); });
        res.on('end', () => resolve({ html: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', reject);
      });
      const timer = setTimeout(() => req.destroy(new Error('读取网页超时，请手动填写资料')), 8000);
      req.on('close', () => clearTimeout(timer)); req.on('error', reject); req.end();
    });
    if (result.html !== undefined) return parseArticleMetadata(result.html, address.href);
    check(result.location && hop < 3, '网页跳转过多，请使用最终文章地址');
    address = new URL(result.location, address);
  }
}
