import { DOUBAN_STATUS_LABELS, IMPORT_LIMIT, IMPORT_TARGETS, doubanHtmlRecords, doubanListAddress } from './douban-lists.js';

export const doubanShelf = address => {
  if (typeof address !== 'string') return null;
  const kind = ['book', 'film'].find(key => address.startsWith(`https://${IMPORT_TARGETS[key].douban}/`));
  const shelf = kind && doubanListAddress(address, kind, undefined, true);
  return shelf ? { ...shelf, kind } : null;
};

// Runs in the active tab's isolated world via chrome.scripting.
export async function readShelfPage(nextUrl) {
  if (!['https://book.douban.com', 'https://movie.douban.com'].includes(location.origin)) return { status: 403 };
  if (!nextUrl) return { status: 200, html: document.documentElement.outerHTML, location: location.href };
  const url = new URL(nextUrl);
  if (url.origin !== location.origin || url.username || url.password) return { status: 403 };
  const response = await fetch(url, { credentials: 'same-origin', redirect: 'manual', cache: 'no-store',
    signal: AbortSignal.timeout(12000) });
  return { status: response.type === 'opaqueredirect' ? 302 : response.status, html: response.ok ? await response.text() : '' };
}

const waitForNextPage = () => new Promise(resolve => setTimeout(resolve, 500));

export async function collectDoubanShelf(shelf, readPage, onProgress, signal) {
  const { kind } = shelf;
  const label = DOUBAN_STATUS_LABELS[kind][shelf.status];
  const unit = kind === 'book' ? '本' : '部';
  const collected = new Map();
  const visited = new Set();
  const fingerprints = new Set();
  let pages = 0;
  let ignored = 0;
  let expected = null;
  let filtered = false;
  let issue = '';
  const startedLater = shelf.offset > 0;
  const fromMine = shelf.url.pathname === '/mine';
  let listPath = fromMine ? '' : shelf.url.pathname;
  let current = shelf;
  const progress = () => ({ kind, label, unit, pages, count: collected.size, expected });

  while (current && !signal.aborted) {
    const href = current.url.href;
    if (visited.has(href)) {
      issue = '分页地址重复，已停止读取。';
      break;
    }
    onProgress(progress());
    let response;
    try {
      response = await readPage(pages ? href : null);
    } catch {
      issue = '无法读取这一页。请确认豆瓣列表仍打开，并在中断页检查。';
      break;
    }
    if (signal.aborted) break;
    if (response.status !== 200) {
      issue = response.status === 429 ? '豆瓣暂时限制读取频率。' : '豆瓣未返回这一页。请在中断页检查登录状态或验证提示。';
      break;
    }
    const { records, page, ignored: skipped } = doubanHtmlRecords(response.html, kind, shelf.status, href);
    filtered ||= page.filtered;
    if (!startedLater && !filtered) expected ??= page.total ?? null;
    if (!records.length && (page.issue || page.total !== 0)) {
      issue = '这一页没有可识别的条目。请检查登录状态和列表是否完整加载。';
      break;
    }
    const fingerprint = records.map(entry => entry.externalId).sort().join(',');
    if (fingerprints.has(fingerprint)) {
      issue = '豆瓣返回了重复的收藏页。';
      break;
    }
    visited.add(href);
    fingerprints.add(fingerprint);
    ignored += skipped;
    for (const entry of records) {
      if (collected.has(entry.externalId)) continue;
      if (collected.size >= IMPORT_LIMIT) {
        issue = `本份文件最多保存 ${IMPORT_LIMIT} 条。可打开中断页另存下一批。`;
        break;
      }
      collected.set(entry.externalId, entry);
    }
    if (issue) break;
    pages++;
    const next = doubanListAddress(page.nextUrl, kind, undefined, fromMine);
    if (!next) {
      current = null;
      break;
    }
    if (next.url.origin !== shelf.url.origin || next.status !== shelf.status || next.offset <= current.offset ||
      (listPath && listPath !== next.url.pathname)) {
      issue = '豆瓣返回的后续分页与当前列表不一致。';
      current = null;
      break;
    }
    if (next.url.pathname !== '/mine') listPath ||= next.url.pathname;
    current = next;
    onProgress(progress());
    await waitForNextPage();
  }
  if (signal.aborted) issue = '已停止读取。';
  return { ...progress(), records: [...collected.values()], issue, ignored, filtered, startedLater, resumeUrl: current?.url.href || '' };
}
