import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE||'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});
child.stderr.resume();const closed=once(child,'close');let browser;
try {
  const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('Server stopped')));child.stdout.on('data',data=>{const match=String(data).match(/http:\/\/127\.0\.0\.1:\d+/);if(match)resolve(match[0]);});});
  browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER,headless:true});const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);await page.locator('.app-masthead').waitFor();assert.ok((await page.request.post(base+'/api/plugins/catalog/liucang-essays',{data:{withCompanions:true}})).ok());
  await page.goto(base+'/writing');await page.locator('[data-work=new]').first().click();
  const source=page.locator('#body-source'),view=page.locator('[data-editor-view]'),modal=page.locator('[data-math-editor]'),input=modal.locator('[data-math-input]'),apply=modal.locator('[data-math-apply]');
  const output=join(process.env.TEMP||'.','liucang-math-editor');await mkdir(output,{recursive:true});
  async function reset(value) {await view.selectOption('edit');await source.fill(value);await view.selectOption('live');}
  async function tools() {
    if (await page.locator('#editor-options-body').isHidden()) await page.locator('[data-action="toggle-writing-tools"]').click();
    const menu=page.locator('.editor-options-menu');
    if (await menu.getAttribute('open')===null) await menu.locator('summary').click();
  }
  async function closeApply(){await apply.click();await modal.waitFor({state:'detached'});assert.equal(await view.inputValue(),'live');}
  const notes='<!-- liucang:columns=2 -->\n# 原有札记\n\n我的笔记 $x$ 和 **$x$**，保留[来源](https://example.org)。\n\n$$\n\\frac{a}{b}\n$$\n\n第二段仍然保持。';
  await reset(notes);
  await page.screenshot({path:join(output,'before-popup.png')});
  await page.locator('.live-document .document-math-inline').nth(1).click({timeout:5000});
  assert.equal(await input.inputValue(),'x');assert.equal(await modal.locator('[data-math-mode]').isDisabled(),true);
  await input.fill(String.raw`\cancel{S}\lozenge a`);await modal.locator('[data-math-preview] .katex').waitFor();
  assert.equal(await source.inputValue(),notes,'预览不得改写原稿');
  await page.screenshot({path:join(output,'formula-window.png')});
  await input.fill(String.raw`\frac{a}{`);await page.waitForFunction(()=>document.querySelector('[data-math-apply]').disabled);
  await input.press('Escape');await modal.waitFor({state:'detached'});assert.equal(await source.inputValue(),notes);assert.equal(await view.inputValue(),'live');
  await page.locator('.live-document .document-math-inline').nth(1).focus();await page.keyboard.press('Enter');await input.fill('x^2');
  await input.press('Control+s');await modal.waitFor({state:'detached'});
  const updated=notes.replace('**$x$**','**$x^2$**');assert.equal(await source.inputValue(),updated);assert.equal(await page.locator('form[data-form="item"]').evaluate(form=>Boolean(form.dataset.id)),false);
  await page.locator('.live-document .document-math-inline').nth(1).click();await modal.locator('[data-math-delete]').click();await modal.waitFor({state:'detached'});assert.equal(await source.inputValue(),updated.replace('**$x^2$**',''));
  // A preceding paragraph can grow while later formulas keep their DOM nodes.
  await reset('第一段。\n\n后段 $x$ 保持。');await page.locator('.live-block').first().click();await page.locator('.live-source').fill('第一段增加了许多文字。');
  await page.locator('.live-document .document-math-inline').click();await input.fill('z^2');await closeApply();assert.equal(await source.inputValue(),'第一段增加了许多文字。\n\n后段 $z^2$ 保持。');
  // Replace an actual live selection, without changing the outer view.
  await reset('前文选中后文。\n\n第二段保持。');await page.locator('.live-block').first().click();await page.locator('.live-source').evaluate(el=>el.setSelectionRange(2,4));await tools();await page.locator('[data-action="writing-math"]').click();
  await input.fill('a_i');await modal.locator('[data-math-mode]').selectOption('inline');await closeApply();assert.equal(await source.inputValue(),'前文$a_i$后文。\n\n第二段保持。');
  await page.locator('.live-block').filter({hasText:'第二段保持。'}).click();await page.locator('.live-source').evaluate(el=>el.setSelectionRange(2,2));await tools();await page.locator('[data-action="writing-math"]').click();
  await input.fill(String.raw`\frac{S_1}{\cancel{S}}`);await closeApply();assert.equal(await source.inputValue(),'前文$a_i$后文。\n\n第二\n\n$$\n\\frac{S_1}{\\cancel{S}}\n$$\n\n段保持。');
  // Reading line-height stays unchanged; paragraph gap no longer stacks margins.
  await reset('第一段短文字。\n\n第二段短文字。\n\n第三段短文字。');
  const rhythm=await page.locator('.live-document').evaluate(host=>{const paragraphs=[...host.querySelectorAll('.live-block > p')],a=paragraphs[0].getBoundingClientRect(),b=paragraphs[1].getBoundingClientRect();return {gap:b.top-a.bottom,line:getComputedStyle(paragraphs[0]).lineHeight};});
  assert.ok(rhythm.gap>=4&&rhythm.gap<=16,'实时段间留白应收紧');await view.selectOption('preview');assert.equal(await page.locator('#writing-preview > p').first().evaluate(el=>getComputedStyle(el).lineHeight),rhythm.line);
  await view.selectOption('live');const first=page.locator('.live-block').first(),before=await first.boundingBox();await first.click();const after=await first.boundingBox();assert.ok(Math.abs(before.y-after.y)<1&&Math.abs(before.height-after.height)<1);
  // Small screen, dark paper, local preview, and conflict refusal.
  await reset(notes);await tools();await page.locator('[data-writing-palette]').selectOption('dark');await page.setViewportSize({width:390,height:844});await page.locator('.live-document .document-math-block').click();
  await input.fill(String.raw`\frac{a}{b}`);await modal.locator('[data-math-preview] .katex').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  assert.equal(await modal.evaluate(el=>getComputedStyle(el).backgroundColor),await page.locator('.writing-paper').evaluate(el=>getComputedStyle(el).backgroundColor));
  await page.screenshot({path:join(output,'formula-mobile-dark.png')});
  await modal.locator('[data-math-cancel]').click();await modal.waitFor({state:'detached'});assert.equal(await source.inputValue(),notes);
  await page.locator('.live-document .document-math-block').click();await input.fill('y^2');await source.evaluate(el=>{el.value+='\n\n其他变更';});await apply.click();await modal.locator('[data-math-status]').filter({hasText:'文稿已变化'}).waitFor();assert.ok((await source.inputValue()).endsWith('其他变更'));await input.press('Escape');await modal.waitFor({state:'detached'});
  await page.goto(base+'/docs');await page.getByText('公式窗口与段落节奏（已实现）',{exact:true}).waitFor();assert.deepEqual(errors,[]);
  console.log('PASS: live insertion, exact repeated formula edit, preview isolation, invalid/cancel, keyboard, deletion, selection, unchanged line-height, compact gaps, stable focus, phone/dark palette, conflict refusal and /docs');console.log(output);
} finally {await browser?.close();child.kill();await closed;}
