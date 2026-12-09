import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const server = spawn(process.execPath, ['src/server.mjs'], {
  env: { ...process.env, LIUCANG_DB: ':memory:', LIUCANG_PORT: '0' }, windowsHide: true,
});
const closed = once(server, 'close');
let browser;
try {
  const base = await new Promise((resolve, reject) => {
    server.once('exit', () => reject(new Error('Server stopped')));
    server.stdout.on('data', chunk => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
  });
  browser = await chromium.launch({ executablePath: process.env.LIUCANG_BROWSER, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base);
  await page.locator('.app-masthead').waitFor();
  assert.ok((await page.request.post(base + '/api/plugins/catalog/liucang-essays', { data: { withCompanions: true } })).ok());
  for (const [plugin, type, title, fields] of [
    ['books','book','测试读本',{author:'测试作者'}],
    ['films','film','《测试影片》',{director:'测试导演'}],
  ]) {
    assert.ok((await page.request.post(base + '/api/plugins/catalog/liucang-' + plugin)).ok());
    const result = await page.request.post(base + '/api/items', { data: {type:`liucang-${plugin}/${type}`,title,fields} });
    assert.ok(result.ok());
  }
  await page.goto(base + '/writing');
  await page.locator('.writing-guide > summary').click();
  await page.locator('.writing-guide strong').filter({ hasText: '连续按两次回车' }).waitFor();
  await page.locator('[data-work=new]').first().click();
  const view = page.locator('[data-editor-view]');
  const source = page.locator('#body-source');
  const editor = page.locator('.live-source');
  const blocks = page.locator('.live-block');

  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const reset=async text=>{await view.selectOption('edit');await source.fill(text);await view.selectOption('live');};
  const caret=async n=>editor.evaluate((el,n)=>{el.focus();el.setSelectionRange(n,n);},n);
  for(const columns of [1,2]){
    const marker=columns===2?'<!-- liucang:columns=2 -->\n':'';
    await reset(marker+'原段落');await blocks.first().click();await caret(3);
    for(let i=0;i<3;i++){
      await editor.press('Enter');await editor.press('Enter');assert.equal(await blocks.count(),2);assert.equal(await editor.inputValue(),'');
      await editor.press('Backspace');assert.equal(await blocks.count(),1);assert.equal(await source.inputValue(),marker+'原段落');assert.equal(await editor.inputValue(),'原段落');
      assert.equal(await editor.evaluate(el=>el.selectionStart),3);
    }
    await reset(marker+'前半后半\n\n后面的段落');await blocks.first().click();await caret(2);
    const untouched=await blocks.last().elementHandle();await editor.press('Enter');await editor.press('Enter');await editor.press('Backspace');
    assert.equal(await source.inputValue(),marker+'前半后半\n\n后面的段落');assert.equal(await untouched.evaluate(el=>el.isConnected),true);assert.equal(await editor.evaluate(el=>el.selectionStart),2);
    await reset(marker+'前半\n\n后半');await blocks.first().click();await caret(2);await editor.press('Delete');
    assert.equal(await source.inputValue(),marker+'前半后半');assert.equal(await blocks.count(),1);
    await reset(marker+'前段\n\n中间一行\n中间二行\n\n末段');await blocks.nth(1).click();await caret(0);
    await editor.press('ArrowLeft');assert.equal(await editor.inputValue(),'前段');assert.equal(await editor.evaluate(el=>el.selectionStart),2);
    await editor.press('ArrowRight');assert.equal(await editor.inputValue(),'中间一行\n中间二行');assert.equal(await editor.evaluate(el=>el.selectionStart),0);
    await caret(2);await editor.press('ArrowUp');assert.equal(await editor.inputValue(),'前段');
    await editor.press('ArrowDown');assert.equal(await editor.inputValue(),'中间一行\n中间二行');
    await caret(9);await editor.press('ArrowDown');assert.equal(await editor.inputValue(),'末段');
    await editor.press('ArrowUp');assert.equal(await editor.inputValue(),'中间一行\n中间二行');assert.ok(await editor.evaluate(el=>el.selectionStart)>=5);
    const long='这是一段会自动换行的长文字，用来确认方向键只在实际视觉行边界跨块。'.repeat(12);
    await reset(marker+'前段\n\n'+long+'\n\n末段');await blocks.nth(1).click();await caret(0);
    await editor.press('ArrowDown');assert.equal(await editor.inputValue(),long,'down inside wrapped block stays in block');assert.ok(await editor.evaluate(el=>el.selectionStart)>0);
    await caret(0);await editor.press('ArrowRight');assert.equal(await editor.inputValue(),long);assert.equal(await editor.evaluate(el=>el.selectionStart),1);
    // Selection and IME confirmation must remain native rather than merging blocks.
    await editor.evaluate(el=>el.setSelectionRange(0,2));await editor.press('Backspace');assert.equal(await blocks.count(),3);
    await caret(0);await editor.dispatchEvent('keydown',{key:'Backspace',isComposing:true});assert.equal(await blocks.count(),3);
    await reset(marker+'原段落');await blocks.first().click();await caret(3);await editor.press('Enter');await editor.press('Enter');
    await editor.evaluate(el=>el.dispatchEvent(new InputEvent('beforeinput',{inputType:'deleteContentBackward',cancelable:true,bubbles:true})));assert.equal(await source.inputValue(),marker+'原段落');
    // An adjacent image is atomic; empty paragraphs can be removed without damaging it.
    await reset(marker+'![图](/assets/folio.webp)\n\n');await blocks.last().click();await editor.press('Backspace');
    assert.equal(await source.inputValue(),marker+'![图](/assets/folio.webp)');assert.equal(await blocks.count(),1);
  }
  await page.setViewportSize({width:390,height:844});await reset('手机第一段\n\n手机第二段');await blocks.last().click();await caret(0);await editor.press('ArrowUp');assert.equal(await editor.inputValue(),'手机第一段');
  await editor.press('ArrowDown');assert.equal(await editor.inputValue(),'手机第二段');await caret(0);await editor.press('Backspace');assert.equal(await source.inputValue(),'手机第一段手机第二段');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  await page.locator('textarea[name="title"]').fill('段落边界回归');
  await page.getByRole('button',{name:'保存文稿',exact:true}).click();
  await page.waitForFunction(()=>Boolean(document.querySelector('form[data-form="item"]')?.dataset.id));
  const saved=await page.evaluate(async()=> (await(await fetch('/api/items')).json()).items.find(item=>item.title==='段落边界回归'));
  assert.equal(saved.body,'手机第一段手机第二段');
  await page.goto(base+'/writing');await page.locator(`[data-work="open"][data-id="${saved.id}"]`).click();
  await page.getByRole('button',{name:'编辑',exact:true}).click();
  assert.equal(await source.inputValue(),'手机第一段手机第二段');
  await page.goto(base+'/writing');
  await page.locator('[data-work=new]').first().click();
  await reset('保留这句。');
  await blocks.first().click();
  await caret(5);
  await editor.press('Control+k');
  await page.locator('#citation-filter').fill('测试作者');
  await page.getByRole('button',{name:/测试读本.*测试作者/}).click();
  const bookLink = await source.inputValue();
  assert.match(bookLink,/\[《测试读本》（作者：测试作者）\]\(\/items\//);
  await page.getByRole('button',{name:'撤销正文修改',exact:true}).click();
  assert.equal(await source.inputValue(),'保留这句。');
  await page.getByRole('button',{name:'重做正文修改',exact:true}).click();
  assert.equal(await source.inputValue(),bookLink);
  await view.selectOption('edit');
  await source.press('Control+k');
  await page.locator('#citation-filter').fill('测试导演');
  await page.getByRole('button',{name:/测试影片.*测试导演/}).click();
  assert.match(await source.inputValue(),/\[《测试影片》（导演：测试导演）\]\(\/items\//);
  await source.press('Control+z');
  assert.equal(await source.inputValue(),bookLink);
  await source.press('Control+Shift+z');
  assert.match(await source.inputValue(),/《测试影片》/);
  await source.fill('格式测试');
  await source.evaluate(el=>el.select());
  await source.press('Control+b');
  assert.equal(await source.inputValue(),'**格式测试**');
  await source.press('Control+z');
  assert.equal(await source.inputValue(),'格式测试');
  await reset('这是一段用来测试滚动的文字。\n\n'.repeat(45));
  assert.equal(await page.getByRole('button',{name:'写作工具',exact:true}).getAttribute('aria-expanded'),'true');
  const layoutMenu = page.locator('.editor-options-menu > summary');
  await layoutMenu.click();
  const pin=page.getByRole('checkbox',{name:'固定工具栏',exact:true});
  await pin.check();
  await layoutMenu.click();
  for (const width of [360,390,1440,1920]) {
    await page.setViewportSize({width,height:844});
    const coords=await page.locator('#dialog').evaluate(dialog => {
      dialog.scrollTop = 650;
      const bar=dialog.querySelector('.editor-bar').getBoundingClientRect();
      const header=dialog.querySelector('.dialog-heading').getBoundingClientRect();
      return { y:bar.top, headerBottom:header.bottom, height:bar.bottom-header.top, scroll:dialog.scrollTop };
    });
    assert.ok(coords.scroll>400 && Math.abs(coords.y - coords.headerBottom)<2,`toolbar did not pin below the heading at ${width}px`);
    assert.ok(coords.height<=135,`header and writing controls exceed half the original height at ${width}px`);
    const paper = page.locator('.writing-paper');
    const before = await paper.boundingBox();
    await layoutMenu.click();
    await pin.waitFor();
    assert.deepEqual(await paper.boundingBox(),before,'opening the tools moves the page');
    await page.keyboard.press('Escape');
    assert.equal(await pin.isVisible(),false);
  }
  await layoutMenu.click();
  await pin.uncheck();
  assert.notEqual(await page.locator('.editor-bar').evaluate(el=>getComputedStyle(el).position),'sticky');
  await page.goto(base+'/docs');await page.getByText('段落边界编辑（已实现）',{exact:true}).waitFor();assert.deepEqual(errors,[]);
  console.log('PASS: paragraph navigation, selection, phone input, citation credits, undo and redo, pinned toolbar on desktop and mobile, and docs');
}finally{await browser?.close();server.kill();await closed;}
