import assert from 'node:assert/strict';
import { sampleIssue } from '../public/annual-report.js';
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
  // The manuscript exporter works with only the writing plugin installed.
  assert.ok((await page.request.post(base+'/api/plugins/catalog/liucang-essays',{data:{withCompanions:false}})).ok());
  const essayTitle='场灯亮起以后';
  const paragraphs=[
    '散场时，人们通常先找围巾，再找出口。那天前排有个人坐着没动，银幕已经全黑了，他还在听放映室的风扇。我忽然记起，开场前也是这种声音，只是那时候谁都没有留心。',
    '在笔记本上描述一个镜头，比在屏幕上暂停它费力得多。我写下“她回头”，才发现忘了她原来朝向哪里。回家路上，我反复想起画面左边那扇没关严的窗。',
    '第一次看电影，我总想知道人物接下来会做什么。第二次再看，注意力却落到了那些几乎没有变化的地方。一张桌子，一条被雨水浸黑的街，或某个没有人回答的问题，都可以比故事多留一会儿。',
    '于是我给自己做了一个小练习。选一段还记得的戏，先只记声音，然后只写光从哪里来。两段文字放在一起，常常像在描述两部不同的电影。',
    '有些细节并不值得立刻给出解释。桌布上的水渍，人物说到一半绕开的那个词，都可以先留在纸上。等到下一次再看，如果它们仍然显眼，或许就值得认真追问。',
    '有一回，朋友问我究竟喜欢那场戏的什么。我想了半天，说不是演员的表情，而是他说完最后一个字之后，镜头仍然在原处停了片刻。那半句话说不清的时间，是我从影院带回来的东西。',
    '后来我们在同一张餐桌上，各自画了记忆里那间屋子的平面图。门在两张纸上开向不同的方向，窗边的人也不在同一个位置。两张图都画错了几处，却把各自最在意的东西留了下来。',
    '比起写一份准确的剧情梗概，我现在更喜欢留下这样的草图。那是眼睛走过的路线，也是下一次还有理由走进放映厅的地方。回去核对的时候，错误有时比正确的部分更叫人惊喜。',
    '我开始在散场后多坐一分钟。等保洁员推开侧门，外头的光在地毯上慢慢拉长，才把本子合起来。最后记下的一句是，今晚我记得的不只有银幕。'
  ];
  const styled=[...paragraphs];
  styled[0]=styled[0].replace('只是那时候谁都没有留心','**==只是那时候谁都没有留心==**');
  styled[1]='　　'+styled[1].replace('我写下','**我写下**');
  styled[2]=styled[2].replace('第二次再看','==第二次再看==');
  styled[3]=styled[3].replace('先只记声音','*先只记声音*');
  const essayBody='<!-- liucang:columns=2 -->\n'+styled.join('\n\n');
  assert.ok((await page.request.post(base+'/api/items',{data:{type:'liucang-essays/essay',title:essayTitle,body:essayBody,bodyFormat:'markdown@1',fields:{}}})).ok());
  await page.goto(base+'/writing');
  await page.locator('[data-work=edit]').first().click();
  await page.locator('[data-editor-view]').selectOption('live');
  await page.locator('.live-block strong mark').first().waitFor();
  await page.locator('[data-editor-view]').selectOption('preview');
  await page.locator('#writing-preview strong mark').first().waitFor();
  await page.locator('.draft-actions summary').click();
  await page.locator('[data-action=export-document]').click();
  const panel=page.locator('.writing-export-panel');
  await panel.locator('[data-export-status]').filter({hasText:'共 '}).waitFor();
  for(const [ratio,channel] of [['xhs','小红书'],['phone','手机竖版']]) {
    await panel.locator('[data-export-ratio]').selectOption(ratio);
    await panel.locator('[data-export-status]').filter({hasText:'共 '}).waitFor();
    const pages=panel.locator('.document-export-page');
    assert.ok(await pages.count() >= (ratio === 'xhs' ? 2 : 1));
    assert.equal(await pages.locator('.document-columns').count(),0);
    assert.equal((await pages.locator('article p').allTextContents()).join(''),paragraphs.join('').replace(paragraphs[1],'　　'+paragraphs[1]));
    const first=pages.first();
    assert.ok(await first.locator('article p').first().evaluate(el=>Math.abs(parseFloat(getComputedStyle(el).textIndent)-2*parseFloat(getComputedStyle(el).fontSize))<1));
    assert.equal(await first.locator('p:has(.document-indent)').evaluate(el=>getComputedStyle(el).textIndent),'0px');
    assert.equal(await pages.locator('strong mark').first().innerText(),'只是那时候谁都没有留心');
    assert.ok(await pages.evaluateAll(pages=>pages.every(page=>!page.offsetWidth || page.querySelector('article').offsetHeight<=page.offsetHeight-126)));
    const formats=panel.locator('.document-formats');
    if (await formats.getAttribute('open')===null) await formats.locator('summary').click();
    const done=page.waitForEvent('download',{timeout:15000});
    await panel.locator('[data-export-png]').click();
    await (await done).saveAs(join(output,essayTitle+'-'+channel+'.zip'));
  }
  await page.evaluate(async () => {
    const {paginateDocument}=await import('/document-export.js');
    const stage=document.createElement('div');
    stage.style.cssText='position:fixed;left:-2000px;width:720px';
    document.body.append(stage);
    try {
      const text='重读这一段，留意跨页的重点。'.repeat(100);
      const {pages}=await paginateDocument({title:'跨页测试',format:'markdown@1',body:'**=='+text+'==**'},stage,{ratio:'xhs',size:20});
      const fragments=pages.map(page=>page.querySelector('article p'));
      if(pages.length<2 || fragments.map(p=>p.querySelector('strong mark')?.textContent).join('')!==text ||
        fragments.slice(1).some(p=>getComputedStyle(p).textIndent!=='0px')) throw Error('跨页正文样式或缩进丢失');
    } finally { stage.remove(); }
  });
  await panel.locator('[data-export-ratio]').selectOption('a4');
  await panel.locator('.document-export-page .document-columns').first().waitFor();
  const printColumns=await panel.locator('.document-export-page .document-columns').first().evaluate(el=>({count:getComputedStyle(el).columnCount,width:getComputedStyle(el).columnWidth,size:getComputedStyle(el).fontSize}));
  assert.equal(printColumns.count,'2');
  assert.equal(printColumns.width,'280px','屏幕自动收栏不得改变 A4 的双栏规则');
  for(const id of ['liucang-book-export','liucang-articles'])
    assert.ok((await page.request.post(base+'/api/plugins/catalog/'+id,{data:{withCompanions:false}})).ok());
  const { items, settings } = sampleIssue();
  for (const item of [...items].reverse()) {
    assert.ok((await page.request.post(base+'/api/items',{data:{type:item.type,title:item.title,source:item.source,body:item.body,fields:item.fields}})).ok());
  }
  await page.goto(base+'/export');
  await page.locator('[name=exportScope]').selectOption('type:liucang-articles/article');
  await page.locator('[name=reportTitle]').fill(settings.title);
  await page.locator('[name=reportSummary]').fill(settings.summary);
  assert.equal(await page.locator('.issue-note').count(),0);
  await page.locator('[name=issueNotes]').check();
  await page.locator('.export-item-picker summary').click();
  const lead=page.getByRole('button',{name:'前移哲学只是第二志愿，我的首选是电影'});
  if(await lead.isEnabled()) await lead.click();
  assert.match(await page.locator('.issue-contents a').first().innerText(),/第二志愿/);
  await page.locator('.export-item-picker summary').click();
  await page.locator('[data-export-appearance] summary').click();
  await page.locator('[name=issueColumns]').selectOption('two');
  await page.locator('[data-issue-style=heading]').selectOption('sans');
  await page.locator('[data-issue-style=size]').selectOption('large');
  await page.locator('[name=issueInk]').fill(settings.issueDesign.ink);
  await page.locator('[data-issue-figures] summary').click();
  for (const [index,item] of items.entries()) {
    const figure = settings.issueFigures[item.id];
    await page.locator('[name=issueFigureTarget]').selectOption({label:item.title});
    if (index === 0) {
      await page.locator('[name=issuePhoto]').setInputFiles(resolve('public/assets/forest.webp'));
      await page.waitForFunction(()=>document.querySelector('[name=issueFigureKind]')?.value==='upload');
    } else await page.locator('[name=issueFigureKind]').selectOption(figure.kind);
    await page.locator('[name=issueCaption]').fill(figure.caption);
  }
  await page.locator('[data-save-draft]').click();
  await page.locator('#toast').filter({hasText:'已保存草稿'}).waitFor();
  await page.locator('[data-template=ranking]').click();
  await page.locator('[data-template=issue]').click();
  assert.equal(await page.locator('[name=reportTitle]').inputValue(),'镜头之后');
  await page.reload();
  await page.locator('.export-drafts summary').click();
  page.once('dialog', d=>d.accept());
  await page.locator('[data-open-draft]').click();
  await page.waitForFunction(()=>document.querySelector('[name=reportTitle]')?.value==='镜头之后');
  assert.ok(await page.locator('[name=issueNotes]').isChecked());
  assert.equal(await page.locator('[data-issue-style=heading]').inputValue(),'sans');
  assert.equal(await page.locator('[data-issue-style=size]').inputValue(),'large');
  assert.equal(await page.locator('[name=issueInk]').inputValue(),settings.issueDesign.ink);
  assert.equal(await page.locator('.issue-figure').count(),2);
  async function download(kind, filename) {
    const menu = page.locator('.export-formats');
    if (await menu.getAttribute('open') === null) await menu.locator('summary').click();
    const pending=page.waitForEvent('download',{timeout:30000});
    await menu.locator('[data-download='+kind+']').click();
    await (await pending).saveAs(resolve(output,filename));
  }
  const dataName = join(tmpdir(),'liucang-issue-' + process.pid + '.json');
  try {
    await download('json',dataName);
    const issue = JSON.parse(await readFile(dataName,'utf8')).presentation.issue;
    assert.equal(issue.pages.length,2);
    assert.ok(issue.pages.every(page => page.image.startsWith('data:image/') && page.caption));
    assert.equal(issue.design.columns,'two');
  } finally { await rm(dataName,{force:true}); }
  await download('html','镜头之后.html');
  await page.locator('[name=issueFormat]').selectOption('story');
  await download('story','镜头之后-手机组图.zip');
  await page.locator('[name=issueFormat]').selectOption('xhs');
  await download('xhs','镜头之后-小红书组图.zip');
  await page.locator('[name=issueFormat]').selectOption('moments');
  await page.locator('[name=issuePage]').selectOption('1');
  for (const format of ['moments','story','xhs']) {
    await page.locator('[name=issueFormat]').selectOption(format);
    const overflow = await page.locator('.issue-proof article').evaluate(async el => {
      await document.fonts.ready;
      if (el.dataset.columns !== 'one' || getComputedStyle(el.querySelector('.issue-copy')).columnCount==='2') throw Error('手机图片必须使用单栏');
      const footer=el.querySelector('footer').getBoundingClientRect();
      const picture=el.querySelector('figure img').getBoundingClientRect();
      return {footer:footer.bottom, page:el.getBoundingClientRect().bottom, image:picture.height,
        source:el.querySelector('.issue-source').getBoundingClientRect().bottom, footerTop:footer.top};
    });
    assert.ok(overflow.footer <= overflow.page+1 && overflow.image >= 20 && overflow.source <= overflow.footerTop+1,format + ' article overflow ' + JSON.stringify(overflow));
  }
  await page.locator('[name=issueFormat]').selectOption('moments');
  await download('moments','镜头之后-朋友圈.png');
  const png=await readFile(join(output,'镜头之后-朋友圈.png'));
  assert.equal(png.readUInt32BE(16),1080); assert.equal(png.readUInt32BE(20),1080);
  await page.goto(pathToFileURL(join(output,'镜头之后.html')).href);
  await page.getByRole('heading',{name:'镜头之后',exact:true}).waitFor();
  assert.equal(await page.locator('.issue-source[href]').count(),2);
  assert.equal(await page.locator('.issue-note').count(),2);
  assert.ok(await page.locator('.issue-hero img').evaluate(img=>img.complete && img.naturalWidth>0));
  const width = () => page.locator('.issue-publication').evaluate(el => el.getBoundingClientRect().width);
  assert.equal(await width(),1280);
  const copy=page.locator('.issue-copy').first();
  assert.equal(await copy.evaluate(el=>getComputedStyle(el).columnCount),'2');
  assert.equal(await copy.evaluate(el=>getComputedStyle(el).color),'rgb(52, 67, 62)');
  assert.ok(await page.locator('.issue-figure img').evaluateAll(images=>images.every(im=>im.src.startsWith('data:') && im.naturalWidth>0)));
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await copy.evaluate(el=>getComputedStyle(el).columnCount),'auto');
  await page.setViewportSize({width:1440,height:960});
  await page.goto(base+'/export');
  await page.locator('[data-export-appearance] summary').click();
  await page.locator('[name=issueColumns]').selectOption('one');
  const single = await page.locator('.issue-publication').evaluate(el=>el.getBoundingClientRect().width);
  assert.ok(single <= 896);
  await page.locator('[name=issueColumns]').selectOption('two');
  assert.ok(await width()>single);
  await page.goto(base+'/docs');
  await page.getByRole('heading',{name:'开发者文档',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(output);
} finally { await browser?.close(); server.kill(); await closed; }
