import { DOUBAN_STATUS_LABELS } from './douban-lists.js';
import { collectDoubanShelf, doubanShelf, readShelfPage } from './douban-export.js';

const scope = document.getElementById('scope');
const report = document.getElementById('report');
const read = document.getElementById('read');
const stop = document.getElementById('stop');
const save = document.getElementById('save');
const resume = document.getElementById('resume');
const openShelf = document.getElementById('open-shelf');
const preview = document.getElementById('preview');

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
const shelf = doubanShelf(tab?.url);

if (shelf) {
  const label = DOUBAN_STATUS_LABELS[shelf.kind][shelf.status];
  read.textContent = shelf.kind === 'book' ? '读取书单' : '读取片单';
  scope.textContent = `当前列表 · ${label}。扩展会沿已打开的豆瓣列表翻页，请保持此窗口打开。`;
  openShelf.hidden = true;
  read.hidden = false;
  read.addEventListener('click', async () => {
    const controller = new AbortController();
    stop.onclick = () => controller.abort();
    read.hidden = save.hidden = resume.hidden = preview.hidden = true;
    stop.hidden = false;
    let documentId;
    const readPage = async url => {
      const target = documentId ? { tabId: tab.id, documentIds: [documentId] } : { tabId: tab.id };
      const [execution] = await chrome.scripting.executeScript({ target, func: readShelfPage, args: [url] });
      if (execution?.error || !execution?.result) throw new Error('无法读取豆瓣页面');
      if (!url && doubanShelf(execution.result.location)?.url.href !== shelf.url.href) throw new Error('当前列表已切换');
      documentId = execution.documentId;
      return execution.result;
    };
    try {
      const result = await collectDoubanShelf(shelf, readPage, ({ pages, count, expected, unit }) => {
        report.textContent = `正在读取 · ${pages} 页 · ${count}${expected === null ? '' : ` / ${expected}`} ${unit}`;
      }, controller.signal);
      renderResult(result);
    } catch {
      report.textContent = '暂时无法整理收藏。请重新打开豆瓣列表后再试。';
    } finally {
      stop.hidden = true;
      read.textContent = '重新读取';
      read.classList.toggle('secondary', !save.hidden);
      read.hidden = false;
      (save.hidden ? read : save).focus();
    }
  });
}

function renderResult(result) {
  const { records, kind, unit, pages, count, expected, issue, ignored, filtered, startedLater, resumeUrl, label } = result;
  const lines = [`已读取 ${pages} 页 · ${count}${expected === null ? '' : ` / ${expected}`} ${unit}`];
  if (issue) lines.push(issue);
  else if (expected !== null && expected !== count) lines.push('识别数量与豆瓣页面总数有差异。');
  else if (expected !== null && !ignored) lines.push('已核对豆瓣页面总数。');
  else lines.push('已读到最后一个可识别的分页。');
  if (startedLater || filtered) lines.push('本次从当前页按当前筛选导出。');
  if (ignored) lines.push(`${ignored} 条未能识别，请对照豆瓣列表。`);
  report.textContent = lines.join('\n');
  resume.hidden = !resumeUrl;
  if (resumeUrl) resume.href = resumeUrl;
  save.hidden = !count;
  if (!count) return;
  const partial = issue || filtered || startedLater || ignored || (expected !== null && expected !== count);
  save.textContent = partial ? '下载已读取的 JSON' : kind === 'book' ? '下载书单 JSON' : '下载片单 JSON';
  save.onclick = () => {
    const file = new Blob([JSON.stringify({ [kind === 'book' ? 'books' : 'films']: records }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `豆瓣-${label}-${count}${unit}${partial ? '-部分' : ''}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  preview.replaceChildren(...records.slice(0, 3).map(entry => {
    const item = document.createElement('li');
    item.textContent = entry.title;
    return item;
  }));
  preview.hidden = false;
}
