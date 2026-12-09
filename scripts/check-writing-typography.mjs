import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const server=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});
const closed=once(server,'close'); let browser;
try {
  const base=await new Promise((resolve,reject)=>{server.once('exit',()=>reject(new Error('Server stopped')));server.stdout.on('data',chunk=>{const url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);if(url)resolve(url[0]);});});
  browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER,headless:true});
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);await page.locator('.app-masthead').waitFor();
  assert.ok((await page.request.post(base+'/api/plugins/catalog/liucang-essays',{data:{withCompanions:true}})).ok());
  await page.goto(base+'/writing');await page.locator('[data-work=new]').first().click();
  await page.locator('textarea[name="title"]').fill('在日常生活中，重新发现附近');
  const view=page.locator('[data-editor-view]'),source=page.locator('#body-source');
  const paragraph='阅读并非把生活转换为可以计量的进度，而是重新认识身边的事物。我们如何理解一条熟悉的街道、一间书店以及人与人的交往，取决于是否仍愿意停留、观察和提出问题。';
  const article=['# 阅读、空间与日常生活','## 问题的提出',paragraph.repeat(2),'Reading is an encounter with unfamiliar perspectives. A careful layout gives the argument room to breathe, while keeping its structure visible. '.repeat(3),'> 让经验保留它的复杂性，也让文字容纳尚未完成的思考。','## 从记录到理解',paragraph.repeat(2),'- 以具体经验为出发点。\n- 把引用与自己的判断区分开来。','![纸上与窗外](/assets/folio.webp "width=50 align=center span=column")','### 材料与方法',paragraph.repeat(2),'![通栏图示](/assets/folio.webp "width=75 align=center span=all")','## 讨论与结语',paragraph.repeat(3)].join('\n\n');
  const directory=join(process.env.TEMP||'.','liucang-writing-typography');await mkdir(directory,{recursive:true});
  async function reset(columns,mode='preview') {await view.selectOption('edit');await source.fill((columns===2?'<!-- liucang:columns=2 -->\n':'')+article);await view.selectOption(mode);}
  async function metrics() {return page.evaluate(()=>{const paper=document.querySelector('.writing-paper'),layout=document.querySelector('.live-document:not([hidden]) .document-layout, #writing-preview:not([hidden]) .document-layout'),p=(layout||document.querySelector('#writing-preview')).querySelector('p'),style=getComputedStyle(layout||p),rect=paper.getBoundingClientRect();return {paper:rect.width,content:paper.clientWidth-parseFloat(getComputedStyle(paper).paddingLeft)-parseFloat(getComputedStyle(paper).paddingRight),minHeight:getComputedStyle(paper).minHeight,page:paper.dataset.pageSize,paragraph:p.getBoundingClientRect().width,font:parseFloat(getComputedStyle(p).fontSize),columns:style.columnCount,gap:style.columnGap,rule:style.columnRuleStyle,overflow:document.documentElement.scrollWidth>innerWidth+2};});}
  for (const columns of [1,2]) {
    await reset(columns);const m=await metrics();
    console.log({columns,...m});assert.equal(m.page,'a4');assert.ok(m.paper<=795);assert.ok(parseFloat(m.minHeight)>=1122);assert.equal(m.overflow,false);assert.ok(m.font>=15);
    if(columns===1)assert.ok(m.paragraph<=621,'单栏应限制连续阅读行长');
    else {assert.equal(m.columns,'2');assert.equal(m.gap,'32px');assert.equal(m.rule,'none');assert.ok(m.paragraph>=310&&m.paragraph<=560);}
    await page.locator('.writing-paper').evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.screenshot({path:join(directory,`desktop-${columns}-column.png`)});
    await view.selectOption('live');
    if(columns===2) {assert.ok(await page.locator('.live-column-row').count());assert.equal(await page.locator('.live-column-row').first().evaluate(el=>getComputedStyle(el).columnGap),'32px');}
    const first=page.locator('.live-block').filter({hasText:paragraph.slice(0,20)}).first();const before=await first.boundingBox();await first.click();const after=await first.boundingBox();assert.ok(Math.abs(before.x-after.x)<1&&Math.abs(before.y-after.y)<1,'点击编辑不能改变段落位置');
    assert.equal(await source.inputValue(),(columns===2?'<!-- liucang:columns=2 -->\n':'')+article);
  }
  // Both preview and previously locked live columns collapse on narrower screens.
  for(const width of [1100,768,390]) {
    await page.setViewportSize({width,height:900});
    for(const mode of ['preview','live']) {await reset(2,mode);const m=await metrics();console.log({width,mode,...m});assert.equal(m.overflow,false);if(m.content<620)assert.equal(m.columns,'1');assert.equal(await page.locator('.writing-paper').getAttribute('data-document-columns'),'2');}
  }
  await page.locator('.writing-paper').evaluate(el=>el.scrollIntoView({block:'start'}));
  await page.screenshot({path:join(directory,'mobile-live.png')});
  await page.setViewportSize({width:1600,height:1000});await reset(2,'live');
  await page.setViewportSize({width:768,height:900});
  assert.equal(await page.locator('.live-column-row').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
  await page.setViewportSize({width:1600,height:1000});
  assert.equal(await page.locator('.live-column-row').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
  await page.evaluate(()=>document.documentElement.style.setProperty('--reading-size','24px'));await reset(2,'live');
  assert.equal((await metrics()).overflow,false);assert.equal(await source.inputValue(),'<!-- liucang:columns=2 -->\n'+article);
  await page.goto(base+'/docs');await page.getByText('单栏／双栏的屏幕排版（已实现）',{exact:true}).waitFor();assert.deepEqual(errors,[]);
  console.log('PASS: single/double measures, matching live gutters, stable activation, responsive collapse/recovery, large type, source preservation and /docs');
  console.log('Screenshots: '+directory);
} finally {await browser?.close();server.kill();await closed;}
