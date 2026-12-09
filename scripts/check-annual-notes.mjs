import assert from 'node:assert/strict';
import { readAnnualDeck, annualEnvelope, readingNotesDeck } from '../public/annual-report.js';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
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
  const notes=[
    '把每天没有来得及想完的事留在页边。隔了几个月再读，才发现真正连接这些段落的，是当时没有写下来的那句话。',
    '我们走过的路并不会消失。雨停以后，石阶上的颜色会比平常深一些。那是世界把一小段时间留了下来。',
    '写时间的书，常常也在写记忆的形状。读完之后，我更愿意相信那些回到眼前的小事，它们比宏大的总结更能说明一年怎样过去。',
    '风停下来的时候，树并没有静止。叶子仍然在各自的地方，把刚刚发生的事慢慢讲完。',
    '一间房间的意义不全在家具之间。读这一章时，我记起了很久没有去过的老家，也想到自己在书桌旁形成的习惯。',
    '远方并不总是一个地方。有时候它只是另一种说话的速度，让我们重新听见那些过于熟悉的声音。',
    '这本书让我放慢了阅读。许多段落适合隔一天再翻回来，判断可以晚一点，先把细节留在心里。',
    '河流从没有催促过岸边的人。我们只是站得太近，以为所有经过的事物，都应当立刻有一个名字。'
  ];
  notes.push(...notes.slice(0,4));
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
  await page.locator('[data-template=annual]').click();
  await page.locator('[name=exportYear]').selectOption('');
  await page.locator('[name=reportTitle]').fill('2026 · 在书页之间');
  assert.equal(await page.locator('.annual-page-choice').count(),3);
  assert.equal(await page.locator('.annual-cover-image').count(),3);
  await page.locator('[data-reading-count]').selectOption('5');
  page.once('dialog',d=>d.accept());
  await page.locator('[data-annual-action=reading-preset]').click();
  await page.locator('.annual-page-choice').nth(1).click();
  const odd=page.locator('.annual-shelf--gallery li').last();
  assert.equal(await page.locator('.annual-shelf--gallery li').count(),5);
  assert.ok(await odd.evaluate(li=>{
    const item=li.getBoundingClientRect(),grid=li.parentElement.getBoundingClientRect();
    return Math.abs(item.left+item.width/2-grid.left-grid.width/2)<1;
  }));
  await page.locator('[data-reading-count]').selectOption('6');
  await page.locator('[name=reportSummary]').fill('十二本合成书籍，一次从小说到随笔的阅读回顾。把书封留在画面里，把这一年的感受留在卷尾。');
  await page.locator('[data-annual-preset]').selectOption('gallery');
  await page.locator('[data-annual-bookends]').check();
  page.once('dialog',d=>d.accept());
  await page.locator('[data-annual-action=reading-preset]').click();
  assert.equal(await page.locator('.annual-page-choice').count(),4);
  await download('html','封面画廊-预设.html');
  await download('story','封面画廊-手机竖版.zip');
  await download('xhs','封面画廊-小红书.zip');
  await page.locator('[data-annual-preset]').selectOption('notes');
  await page.locator('[data-annual-bookends]').uncheck();
  for(const density of ['5','6']) {
    await page.locator('[data-reading-count]').selectOption(density);
    page.once('dialog',d=>d.accept());
    await page.locator('[data-annual-action=reading-preset]').click();
    assert.ok(await page.locator('.annual-note-row').count()>=5);
  }
  const blocks=page.locator('.annual-block--reading');
  for(let i=0;i<6;i++) {
    await blocks.nth(i).click();
    await page.locator('[data-annual-input=style]').selectOption(i%2 ? 'quote':'body');
    await page.locator('[data-annual-input=text]').fill(notes[i]);
    await page.locator('[data-annual-input=tags]').fill(i%2 ? '摘录、合成示例':'文学、我的年度推荐');
  }
  await page.locator('.annual-page-choice').nth(1).click();
  for(let i=0;i<6;i++) {
    await page.locator('.annual-block--reading').nth(i).click();
    await page.locator('[data-annual-input=style]').selectOption(i%2 ? 'quote':'body');
    await page.locator('[data-annual-input=text]').fill(notes[i+6]);
    await page.locator('[data-annual-input=tags]').fill(i%2 ? '摘录、合成示例':'阅读笔记、重读');
  }
  await page.locator('[data-annual-section=reading-style] summary').click();
  await page.locator('[data-annual-input=readingScale]').selectOption('0.85');
  await page.locator('[data-annual-input=readingLeading]').selectOption('1.9');
  await page.locator('[data-annual-input=readingFont]').selectOption('yahei');
  await page.locator('[data-annual-action=apply-reading-style]').click();
  assert.equal(await page.locator('.annual-note-copy[style*="--note-type-scale:0.85"]').count(),6);
  await page.locator('[data-annual-action=undo]').click();
  assert.equal(await page.locator('.annual-note-copy[style*="--note-type-scale:0.85"]').count(),1);
  await page.locator('[data-annual-action=redo]').click();
  assert.equal(await page.locator('.annual-note-copy[style*="--note-type-scale:0.85"]').count(),6);
  const layers=page.locator('[data-annual-section=layers]');
  if(await layers.getAttribute('open')===null) await layers.locator('summary').click();
  await page.locator('[data-annual-action=delete-block]').click();
  assert.equal(await page.locator('.annual-note-row').count(),5);
  await page.locator('[data-annual-action=undo]').click();
  assert.equal(await page.locator('.annual-note-row').count(),6);
  await page.locator('[data-annual-view=proof]').click();
  assert.equal(await page.locator('.annual-frame').count(),0);
  assert.ok(await page.locator('.annual-inspector').isHidden());
  await page.locator('[data-annual-action=previous-page]').click();
  assert.match(await page.locator('.annual-page-step').innerText(),/1 \/ 2/);
  await page.locator('[data-annual-action=next-page]').click();
  await page.locator('[data-annual-view=edit]').click();
  for(const format of ['story','xhs','moments']) {
    await page.locator('[data-annual-format]').selectOption(format);
    const overflow=await page.locator('.annual-block--reading').evaluateAll(blocks=>blocks.some(block=>block.querySelector('p').getBoundingClientRect().bottom>block.getBoundingClientRect().bottom+1));
    assert.equal(overflow,false,format+' text clipping');
  }

  await page.locator('[data-save-draft]').click();
  await page.locator('#toast').filter({hasText:'已保存草稿'}).waitFor();
  const saved=await (await page.request.get(base+'/api/export-drafts')).json();
  const draft=await (await page.request.get(base+'/api/export-drafts/'+saved.drafts[0].id)).json();
  const deck=readAnnualDeck(draft.draft.payload.annualLayout);
  assert.equal(deck.pages.flatMap(p=>p.blocks).filter(b=>b.type==='reading').length,12);
  assert.ok(deck.pages.flatMap(p=>p.blocks).some(b=>b.tags.includes('合成示例')));
  assert.equal(readAnnualDeck(annualEnvelope(deck)).pages.length,2);
  assert.ok(deck.pages[1].blocks.filter(b=>b.type==='reading').every(b=>b.readingScale===.85&&b.readingLeading===1.9&&b.readingFont==='yahei'));
  async function download(kind,filename) {
    const menu=page.locator('.export-formats');
    if(await menu.getAttribute('open')===null)await menu.locator('summary').click();
    const pending=page.waitForEvent('download');
    await menu.locator('[data-download='+kind+']').click();
    await (await pending).saveAs(join(output,filename));
  }
  await download('html','在书页之间-年度报告.html');
  await download('story','在书页之间-手机竖版.zip');
  await download('xhs','在书页之间-小红书.zip');
  await page.goto(pathToFileURL(join(output,'在书页之间-年度报告.html')).href);
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForFunction(()=>[...document.querySelectorAll('.annual-note-copy p')].every(p=>p.dataset.copy));
  assert.ok(await page.locator('.annual-block--reading').evaluateAll(blocks=>blocks.every(block=>block.querySelector('p').getBoundingClientRect().bottom<=block.getBoundingClientRect().bottom+1)));
  assert.equal(await page.locator('.annual-note-row').count(),12);
  assert.ok(await page.locator('.annual-note-cover img').evaluateAll(images=>images.every(im=>im.complete && im.naturalWidth)));
  assert.notEqual(await page.locator('.annual-note-quote').first().evaluate(n=>getComputedStyle(n).fontFamily),await page.locator('.annual-note-comment').first().evaluate(n=>getComputedStyle(n).fontFamily));
  await page.goto(base+'/docs');
  await page.getByRole('heading',{name:'开发者文档',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(output);
} finally {await browser?.close(); server.kill(); await closed;}
