import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { loadPluginCatalog } from '../src/plugin-catalog.mjs';

const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const dir = await mkdtemp(join(tmpdir(),'huiwrite-upgrade-'));
const database = join(dir,'browser.sqlite');
const server = spawn(process.execPath,['src/server.mjs'],{cwd:root,windowsHide:true,
  env:{...process.env, LIUCANG_DB:database, LIUCANG_HOST:'127.0.0.1', LIUCANG_PORT:'0'}});
const closed = once(server,'close');
server.stderr.resume();
let browser;
try {
  const base = await new Promise((resolve,reject) => {
    let output = '';
    server.once('exit',code => reject(new Error('Test server exited: '+code)));
    server.stdout.on('data',bytes => {
      output += bytes;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
  });
  browser = await chromium.launch({executablePath:process.env.LIUCANG_BROWSER,headless:true});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  const registration = await page.request.post(base+'/api/session',{data:{action:'register',handle:'upgrade-demo',password:'local-test-only'}});
  assert.ok(registration.ok());
  const { user } = await registration.json();
  const book = loadPluginCatalog(root).official.find(p => p.spec.id === 'liucang-books').spec;
  const db = openStore(database);
  try {
    db.prepare('INSERT INTO plugins VALUES(?,?,?,1)').run(user.id,book.id,JSON.stringify({...book,version:'1.0.0',description:'旧书架说明'}));
  } finally { db.close(); }
  await page.goto(base);
  await page.locator('.app-masthead').waitFor();
  const deferred = ['/writing-workspace.js','/longform.js','/developer-docs.js','/plugin-guide.js','/room-studio.js','/agent-studio.js','/book-export-studio.js','/questions.js'];
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(r => new URL(r.name).pathname));
  assert.deepEqual(deferred.filter(file => resources.includes(file)),[]);
  const item = await page.request.post(base+'/api/items',{data:{type:'liucang-books/book',title:'独立的收藏',body:'原有的笔记'}});
  assert.ok(item.ok());
  const before = await (await page.request.get(base+'/api/items')).json();
  await page.goto(base+'/?page=plugins');
  const card = page.locator('[data-plugin-id="liucang-books"]');
  await card.locator('summary').click();
  await card.getByText('核对随应用版本',{exact:true}).click();
  await page.getByText('已核对 1 条收藏和 0 份已保存草稿。').waitFor();
  await page.getByRole('button',{name:'确认切换清单'}).click();
  await page.locator('#dialog').waitFor({state:'hidden'});
  await card.locator('summary').click();
  await card.getByText('恢复上一次清单',{exact:true}).click();
  await page.getByRole('button',{name:'确认切换清单'}).click();
  await card.getByText('旧书架说明',{exact:true}).waitFor();
  assert.deepEqual(await (await page.request.get(base+'/api/items')).json(),before);

  await page.route('**/longform.js',route => route.abort());
  await page.goto(base+'/longform');
  await page.getByRole('alert').filter({hasText:'此页面暂时无法打开'}).waitFor();
  await page.unroute('**/longform.js');
  await page.getByRole('button',{name:'重试',exact:true}).click();
  await page.getByRole('button',{name:'安装并启用长篇著作'}).waitFor();
  // A slow optional module must not replace a different surface after navigation.
  let release, seen;
  const stalled = new Promise(resolve => { release=resolve; });
  const started = new Promise(resolve => { seen=resolve; });
  await page.route('**/writing-workspace.js',async route => { seen(); await stalled; await route.continue(); });
  await page.locator('.masthead-nav [data-page="writing"]').click();
  await started;
  await page.locator('.masthead-nav [data-page="library"]').click();
  const loaded = page.waitForResponse(r => new URL(r.url()).pathname === '/writing-workspace.js');
  release(); await (await loaded).finished();
  assert.equal(await page.locator('#main').getAttribute('data-page'),'library');
  assert.equal(await page.locator('#writing-workspace').count(),0);
  await page.setViewportSize({width:390,height:844});
  await page.goto(base+'/docs#dev-plugins');
  await page.getByRole('heading',{name:'配套安装与版本恢复'}).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors,[]);
  console.log('PASS: cold home deferred 8 modules, official update and restore, item unchanged, failed load retried, late navigation ignored, mobile docs.');
} finally {
  await browser?.close();
  server.kill(); await closed;
  await rm(dir,{recursive:true,force:true});
}
