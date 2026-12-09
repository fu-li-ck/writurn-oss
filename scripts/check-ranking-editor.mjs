import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const output = process.argv[2] ? resolve(process.argv[2]) : await mkdtemp(join(tmpdir(), 'liucang-issue-'));
await mkdir(output, { recursive:true });
const server = spawn(process.execPath, ['src/server.mjs'], { env:{...process.env, LIUCANG_DB:':memory:', LIUCANG_PORT:'0'}, windowsHide:true });
const closed = once(server,'close');
server.stderr.resume();
let browser;
try {
  const base = await new Promise((resolve,reject) => {
    server.once('exit', () => reject(new Error('Server stopped')));
    server.stdout.on('data', chunk => { const m=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/); if(m) resolve(m[0]); });
  });
  browser = await chromium.launch({executablePath:process.env.LIUCANG_BROWSER, headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:960}});
  const errors=[]; page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.locator('.app-masthead').waitFor();
  for(const id of ['liucang-books','liucang-book-export']) assert.ok((await page.request.post(base+'/api/plugins/catalog/'+id,{data:{withCompanions:false}})).ok());
  const names=['在书页之间','雨中的散步','时间的褶皱','看见一棵树','夜晚的房间','回声与远方','缓慢的目光','沿河而行','风中的信','阅读的边界','草木笔记','远方来客'];
  const made=[];
  for(const [index,title] of names.entries()) {
    const image=await page.evaluate(({title,index})=>{
      const canvas=document.createElement('canvas');canvas.width=300;canvas.height=440;
      const ctx=canvas.getContext('2d');
      const palettes=[['#ece4cf','#43392d'],['#234e43','#f0e7ce'],['#b8583e','#fff2de'],['#d8dac6','#2e4b39']];
      const [bg,ink]=palettes[index%4];ctx.fillStyle=bg;ctx.fillRect(0,0,300,440);
      ctx.fillStyle=ink;ctx.fillRect(27,40,246,2);ctx.font='14px sans-serif';ctx.fillText('留藏 · 合成测试书籍',28,69);
      ctx.font='bold 40px SimSun';
      [...title].forEach((ch,i)=>ctx.fillText(ch,40+(i%4)*49,172+Math.floor(i/4)*58));
      ctx.font='16px sans-serif';ctx.fillText('样稿作者',30,360);ctx.fillRect(27,393,246,1);
      return canvas.toDataURL('image/png');
    },{title,index});
    const response=await page.request.post(base+'/api/items',{data:{type:'liucang-books/book',title,image,fields:{author:'样稿作者',finished:'2026-06-01'},tags:['文学','年度推荐']}});
    assert.ok(response.ok());
    made.push((await response.json()).item);
  }

  await page.goto(base+'/export');
  await page.locator('[name=exportScope]').selectOption('type:liucang-books/book');
  await page.locator('[data-template=ranking]').click();
  await page.locator('[name=reportTitle]').fill('我的阅读偏好');
  const grip=id=>page.locator('[data-rank-card="'+id+'"] .ranking-grip');
  const tier=id=>page.locator('[data-rank-drop="'+id+'"]');
  for(const item of made) {
    await grip(item.id).click();
    await page.getByRole('button',{name:'放到夯末尾',exact:true}).click();
  }
  assert.equal(await tier('s').locator('[data-rank-card]').count(),12);
  await tier('s').scrollIntoViewIfNeeded();
  await grip(made[0].id).scrollIntoViewIfNeeded();
  const sourceTop=await grip(made[0].id).evaluate(el=>el.getBoundingClientRect().top);
  if(sourceTop<200) await page.evaluate(y=>window.scrollBy(0,y-220),sourceTop);
  const start=await grip(made[0].id).boundingBox();
  const target=await page.locator('[data-between="s-a"] .reading-divider-rule').boundingBox();
  await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
  await page.mouse.down();
  await page.mouse.move(target.x+target.width*.6,target.y+target.height/2,{steps:12});
  await page.mouse.up();
  assert.equal(await tier('s-a').locator('[data-rank-card]').count(),1);
  await page.locator('[data-rank-history=undo]').click();
  assert.equal(await tier('s').locator('[data-rank-card]').count(),12);
  await page.locator('[data-rank-history=redo]').click();
  assert.equal(await tier('s-a').locator('[data-rank-card]').count(),1);
  await grip(made[1].id).focus();
  await page.keyboard.press('ArrowDown');
  assert.equal(await tier('s-a').locator('[data-rank-card]').count(),2);
  await page.locator('[data-rank-history=undo]').click();
  await page.locator('[data-save-draft]').click();
  await page.locator('#toast').filter({hasText:'已保存草稿'}).waitFor();
  await page.reload();
  await page.locator('.export-drafts summary').click();
  page.once('dialog',d=>d.accept());
  await page.locator('[data-open-draft]').first().click();
  await page.waitForFunction(()=>document.querySelector('[name=reportTitle]')?.value==='我的阅读偏好');
  assert.equal(await tier('s-a').locator('[data-rank-card]').count(),1);
  assert.equal(await tier('s').locator('[data-rank-card]').count(),11);
  await page.locator('[data-preview-mode=phone]').click();
  await page.locator('.export-poster-options summary').click();
  async function download(name) {
    const menu=page.locator('.export-formats');
    if(await menu.getAttribute('open')===null)await menu.locator('summary').click();
    const pending=page.waitForEvent('download');
    await menu.locator('[data-download=png]').click();
    await(await pending).saveAs(join(output,name));
  }
  for(const [format,width,height] of [['story',1080,1920],['portrait',1170,1560],['square',1440,1440],['landscape',1920,1080]]) {
    await page.locator('[name=posterPreset]').selectOption(format);
    assert.equal(await page.locator('[data-export-preview] .reading-jacket img').count(),12);
    assert.equal(await page.locator('.reading-more-books').count(),0);
    assert.equal(await page.locator('[data-export-preview] .reading-boundary').count(),1);
    const spill=await page.locator('[data-export-preview] .reading-tiers > section').evaluateAll(rows=>rows.some(row=>[...row.querySelectorAll('.reading-jacket')].some(jacket=>{
      const a=jacket.getBoundingClientRect(),b=row.getBoundingClientRect();
      return a.height<1 || a.top<b.top-1 || a.bottom>b.bottom+1;
    })));
    assert.equal(spill,false,format+' cover overflow');
    await download('阅读偏好-'+format+'.png');
    const png=await readFile(join(output,'阅读偏好-'+format+'.png'));
    assert.equal(png.readUInt32BE(16),width);assert.equal(png.readUInt32BE(20),height);
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-preview-mode=edit]').click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const assigned=['s','s','s','a','a','a','b','b','c','c','d'];
  for(let i=1;i<made.length;i++) {
    await grip(made[i].id).click();
    await tier(assigned[i-1]).locator('.ranking-tier-target').click();
  }
  await page.locator('[data-preview-mode=phone]').click();
  await page.locator('[name=posterPreset]').selectOption('story');
  await download('从夯到拉-样例.png');
  await page.goto(base+'/docs');await page.getByRole('heading',{name:'开发者文档',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(output);
} finally {await browser?.close();server.kill();await closed;}
