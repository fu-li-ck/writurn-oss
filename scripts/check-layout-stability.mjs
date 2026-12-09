import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const server = spawn(process.execPath, ['src/server.mjs'], { env: { ...process.env, LIUCANG_DB: ':memory:', LIUCANG_PORT: '0' }, windowsHide: true });
server.stderr.on('data', data => process.stderr.write(data));
let browser;
try {
  const base = await new Promise((resolve, reject) => {
    server.once('exit', () => reject(new Error('Server exited')));
    server.stdout.on('data', data => { const match = String(data).match(/http:\/\/127.0.0.1:\d+/); if (match) resolve(match[0]); });
  });
  browser = await chromium.launch({ executablePath: process.env.LIUCANG_BROWSER || undefined, headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar,FluentOverlayScrollbar'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const settings = async()=>{const panel=page.locator('.home-settings');if(await panel.count()&&!await panel.evaluate(el=>el.open))await panel.locator('summary').click();};
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await page.locator('.app-masthead').waitFor();
  await page.evaluate(async () => {
    for (const id of ['liucang-books', 'liucang-films', 'liucang-music', 'liucang-essays']) {
      const response = await fetch('/api/plugins/catalog/' + id, { method: 'POST' });
      if (!response.ok) throw new Error(await response.text());
    }
    for (const [type, title] of [['liucang-books/book', '测试书籍'], ['liucang-films/film', '测试电影'], ['liucang-essays/essay', '测试随笔'], ...Array.from({length:7},(_,i)=>['liucang-books/book','精选候选 '+(i+1)])]) {
      const response = await fetch('/api/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, type, body: '保留原笔记', status: 'done' }) });
      if (!response.ok) throw new Error(await response.text());
    }
  });
  await page.reload(); await page.locator('.home-category-card').first().waitFor();

  await page.evaluate(()=>document.fonts.ready);
  const rects = () => page.evaluate(()=>['.app-masthead','#main','.archive-home','.home-category-card'].map(selector=>{
    const box=document.querySelector(selector).getBoundingClientRect();return {selector,x:box.x,y:box.y,width:box.width};
  }));
  const stable = (before,after,label) => before.forEach((value,i)=>{
    assert.ok(Math.abs(value.x-after[i].x)<.6,`${label}: ${value.selector} moved sideways`);
    assert.ok(Math.abs(value.width-after[i].width)<.6,`${label}: ${value.selector} changed width`);
  });
  for (const viewport of [{width:1440,height:900},{width:1366,height:768},{width:390,height:844}]) {
    await page.setViewportSize(viewport);await page.evaluate(()=>scrollTo(0,0));
    const baseline=await rects();
    const summaries=page.locator('.home-category-picks>summary');
    for (let i=0;i<await summaries.count();i++) {
      await summaries.nth(i).click();stable(baseline,await rects(),'expand category '+i);
      await summaries.nth(i).click();stable(baseline,await rects(),'collapse category '+i);
    }
    await page.evaluate(()=>scrollTo(0,0));
    const top = await page.evaluate(()=>scrollY);
    const documentHeight = await page.evaluate(()=>document.documentElement.scrollHeight);
    const beforeSettings = await rects();
    await settings();
    assert.deepEqual(await rects(),beforeSettings,'opening settings does not move any homepage section');
    assert.deepEqual(await page.evaluate(()=>[scrollY,document.documentElement.scrollHeight]),[top,documentHeight]);
    const panel = await page.locator('.home-settings-content').boundingBox();
    const trigger = page.locator('.home-settings > summary');
    const anchor = await trigger.boundingBox();
    assert.ok(panel.y >= anchor.y + anchor.height && panel.x >= 0 && panel.x + panel.width <= viewport.width);
    await page.getByRole('searchbox',{name:'搜索收藏'}).click();
    assert.equal(await page.locator('.home-settings').evaluate(el=>el.open),false,'clicking outside dismisses settings');
    assert.deepEqual(await rects(),beforeSettings);
    await settings();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.home-settings').evaluate(el=>el.open),false);
    assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
    await settings();
    await page.getByRole('button',{name:'编辑首页题句'}).click();
    stable(baseline,await rects(),'open inscription');
    const form=page.locator('[data-form="home-inscription"]');
    const short=await form.boundingBox();
    await form.locator('[name="text"]').fill('阅读与生活。'.repeat(180));
    const long=await form.boundingBox();assert.ok(Math.abs(short.width-long.width)<.6,'dialog content width changed when overflowing');assert.ok(Math.abs(short.x-long.x)<.6,'dialog moved horizontally');
    await page.getByRole('button',{name:'取消',exact:true}).click();
    stable(baseline,await rects(),'cancel inscription');
    assert.equal(await page.evaluate(()=>scrollY),top,'modal changed background scroll');
    await page.getByRole('button',{name:'更多导航',exact:true}).click();stable(baseline,await rects(),'open navigation');
    await page.getByRole('button',{name:'更多导航',exact:true}).click();stable(baseline,await rects(),'close navigation');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  }
  await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>scrollTo(0,0));
  await settings();await page.getByRole('button',{name:'管理首页精选',exact:true}).click();
  await page.locator('.home-category-picks>summary').first().click();await page.getByRole('button',{name:'挑选作品',exact:true}).click();
  const options=page.locator('.category-pick-options');const originalWidth=await options.evaluate(el=>el.clientWidth);
  await page.getByRole('searchbox',{name:'查找作品'}).fill('测试书籍');
  assert.equal(await options.evaluate(el=>el.clientWidth),originalWidth,'filtered picker shifted on scrollbar removal');
  await page.getByRole('button',{name:'取消',exact:true}).click();
  for (const url of ['/?page=library','/?page=settings','/?page=plugins','/docs']) {
    await page.goto(base+url);await page.locator('#main').waitFor();await page.evaluate(()=>document.fonts.ready);
    const panels=page.locator('#main details>summary');
    const count=Math.min(await panels.count(),8);
    for(let i=0;i<count;i++) {
      const summary=panels.nth(i);if(!await summary.isVisible())continue;
      const before=await page.locator('#main').boundingBox();await summary.click();
      const after=await page.locator('#main').boundingBox();
      assert.ok(Math.abs(before.x-after.x)<.6 && Math.abs(before.width-after.width)<.6,`${url} disclosure shifted main`);
      if(await summary.evaluate(el=>el.parentElement.open))await summary.click();
    }
  }
  await page.goto(base + '/writing');
  const manuscripts = page.getByRole('tab', {name:'我的文稿'});
  await manuscripts.focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#writing-tab-drafts')?.getAttribute('aria-selected') === 'true');
  await page.keyboard.press('ArrowUp');
  assert.equal(await manuscripts.getAttribute('aria-selected'),'true');
  await page.goto(base + '/?page=settings');
  await page.getByRole('link',{name:'启动页',exact:true}).click();
  assert.equal(new URL(page.url()).hash,'#startup-settings');
  await page.setViewportSize({width:390,height:844});
  await page.goto(base + '/docs');
  await page.locator('.docs-mobile-index summary').click();
  await page.locator('.docs-mobile-index a[href="#dev-layout"]').click();
  assert.equal(new URL(page.url()).hash,'#dev-layout');
  assert.equal(await page.getByText('首页、收藏库与工作台的分区',{exact:true}).isVisible(),true);
  await page.evaluate(async () => {
    for (const id of ['liucang-longform','liucang-book-export']) {
      const response = await fetch('/api/plugins/catalog/' + id, {method:'POST'});
      if (!response.ok) throw new Error(await response.text());
    }
  });
  await page.goto(base);
  for (const width of [1680,1366,390,320]) {
    await page.setViewportSize({width,height:900});
    const nav = page.getByRole('navigation',{name:'空间导航'});
    await nav.waitFor();
    const names = ['全部收藏','随笔与写作','好友分享','收藏导出'];
    const positions = () => nav.getByRole('button').evaluateAll(buttons => buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return [button.textContent,rect.x,rect.width];
    }));
    const navigation = await positions();
    assert.deepEqual(navigation.map(([name]) => name),names);
    let first;
    for (const name of names) {
      await nav.getByRole('button',{name,exact:true}).click();
      const title = page.locator('#main > * .page-heading h1, #main > .page-heading h1').filter({hasText:name});
      await title.waitFor();
      if (name === '收藏导出') await page.locator('.export-workbench').waitFor();
      const {x,y} = await title.boundingBox();
      first ??= {x,y};
      assert.deepEqual({x,y},first,`${name} heading shifted at ${width}px`);
      assert.deepEqual(await positions(),navigation,'main navigation buttons move between workspaces');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,`${name} overflows at ${width}px`);
    }
  }
  await page.setViewportSize({width:1440,height:900});
  await page.goto(base);await page.locator('.home-category-card').first().waitFor();
  const back = page.getByRole('button',{name:'返回上一页',exact:true});
  const workspaceNav = page.getByRole('navigation',{name:'空间导航'});
  assert.equal(await back.isEnabled(),false);
  await page.getByRole('button',{name:'进入书籍分类',exact:true}).click();
  await workspaceNav.getByRole('button',{name:'随笔与写作',exact:true}).click();
  await page.getByRole('heading',{name:'随笔与写作',exact:true}).waitFor();
  await back.click();
  await page.getByRole('heading',{name:'书籍',exact:true}).waitFor();
  await back.click();
  await page.getByRole('heading',{name:'我的收藏室',exact:true}).waitFor();
  assert.equal(await back.isEnabled(),false);
  await page.getByRole('button',{name:'更多导航'}).click();
  await page.locator('#sidebar').getByRole('button',{name:'长篇著作',exact:true}).click();
  const manuscript = page.getByLabel('著作名称');
  await manuscript.fill('尚未保存');
  page.once('dialog',prompt=>prompt.dismiss());
  await back.click();
  await page.waitForFunction(()=>document.querySelector('.workspace-back')?.disabled===false);
  await page.waitForURL(base+'/longform');
  assert.equal(await manuscript.inputValue(),'尚未保存');
  assert.equal(await back.isEnabled(),true);
  page.once('dialog',prompt=>prompt.accept());
  await back.click();
  await page.getByRole('heading',{name:'我的收藏室',exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await back.isVisible(),false);
  const desktopChrome = await page.addStyleTag({path:'desktop/window-chrome.css'});
  assert.equal(await back.evaluate(el=>getComputedStyle(el).getPropertyValue('-webkit-app-region')),'no-drag');
  for (const width of [390,760,800,900,1440]) {
    await page.setViewportSize({width,height:900});
    assert.equal(await back.isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,`desktop title row overflows at ${width}px`);
  }
  await desktopChrome.evaluate(el=>el.remove());
  await page.setViewportSize({width:1440,height:900});
  await page.screenshot({path:tmpdir()+'/liucang-home-stable-scrollbars.png',fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('PASS: stable homepage controls, aligned workspace navigation, desktop back and unsaved-change guard');
} finally { await browser?.close(); server.kill(); }
