// The stable entry module is shared by builds that serve an explicit list of browser files.
export const EXPORT_PATH = '/export';
export const LEGACY_EXPORT_PATH = '/book-export';
export const EXPORT_PLUGIN = 'liucang-book-export';
export const EXPORT_ART = '/assets/almanac.webp';

// Stable entry identifiers may be read before an optional workspace is loaded.
export const PROJECT = 'liucang-longform/project', CHAPTER = 'liucang-longform/chapter';
export const ARTICLE = 'liucang-articles/article', ESSAY = 'liucang-essays/essay';
export const DEVELOPER_PATH = '/docs', DEVELOPER_TITLE = '开发者文档';

const modules = new Map();
export function workspaceModule(file, retry = false) {
  if (!retry && modules.has(file)) return modules.get(file);
  const pending = import(retry ? file + '?retry=' + Date.now() : file);
  modules.set(file, pending);
  pending.catch(() => { if (modules.get(file) === pending) modules.delete(file); });
  return pending;
}

// A surface belongs to one navigation. Late imports may not mount over the
// next page. The retry URL also avoids replaying a failed top-level import.
export async function loadWorkspace(host, file, mount) {
  async function open(retry = false) {
    if (!host.isConnected) return;
    const message = document.createElement('p');
    message.className = 'muted';
    message.setAttribute('role', 'status');
    message.textContent = '正在打开…';
    host.replaceChildren(message);
    try {
      const module = await workspaceModule(file, retry);
      if (host.isConnected) await mount(module, host);
    } catch (error) {
      if (!host.isConnected) return;
      message.setAttribute('role', 'alert');
      message.textContent = '此页面暂时无法打开。' + error.message;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary';
      button.textContent = '重试';
      button.addEventListener('click', () => open(true), { once: true });
      host.replaceChildren(message, button);
    }
  }
  await open();
}

// Keep help reachable even while an older running service is publishing a
// mixture of new static files and its previous module allowlist.
if (typeof document !== 'undefined' && document.querySelector('script[data-app-entry]')) {
  import('./app.js').catch(() => {
    const root = document.getElementById('root');
    if (location.pathname === DEVELOPER_PATH) {
      document.title = DEVELOPER_TITLE + ' · 回写 Writurn';
      root.innerHTML = '<header class="developer-public-bar"><a href="/">返回回写</a></header><main class="developer-public"></main>';
      loadWorkspace(root.querySelector('main'), './developer-docs.js', ({developerDocs}, host) => {
        host.innerHTML = developerDocs();
        document.getElementById(location.hash.slice(1))?.scrollIntoView();
      });
    } else {
      root.innerHTML = '<main class="standalone"><section class="standalone-card"><h1>页面暂时无法打开</h1><p>请重新载入。如果刚更新了回写，请先重启本机服务。</p><button class="button secondary" type="button">重新载入</button> <a href="/docs">开发者文档</a></section></main>';
      root.querySelector('button').addEventListener('click', () => location.reload());
    }
  });
}
