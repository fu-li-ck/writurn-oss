import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium }=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE||'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});
const closed=once(child,'close');child.stderr.resume();let browser;
try {
  const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('Server stopped')));child.stdout.on('data',chunk=>{const m=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);if(m)resolve(m[0]);});});
  browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER,headless:true});
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[],external=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(!request.url().startsWith(base)&&!request.url().startsWith('data:')&&!request.url().startsWith('blob:'))external.push(request.url());});
  await page.goto(base);await page.locator('.app-masthead').waitFor();
  for(const id of ['liucang-essays','liucang-sharing'])assert.ok((await page.request.post(base+'/api/plugins/catalog/'+id,{data:{withCompanions:true}})).ok());
  await page.goto(base+'/writing');await page.getByText('写作模板',{exact:true}).click();await page.locator('[data-template="lacan-math"]').click();
  const view=page.locator('[data-editor-view]'),source=page.locator('#body-source');
  await page.locator('.live-document .document-math-block').first().waitFor();
  const original=await source.inputValue();
  assert.equal(await page.locator('.live-document .document-math').count(),6);assert.equal(await page.locator('.document-math-error').count(),0);
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.fonts.check('16px KaTeX_Main')));
  const output=await mkdtemp(join(process.env.TEMP||'.','liucang-writing-math-'));
  for(const columns of [1,2]) {
    await view.selectOption('edit');await source.fill((columns===2?'<!-- liucang:columns=2 -->\n':'')+original);await view.selectOption('preview');
    assert.equal(await page.locator('#writing-preview .document-math').count(),6);
    assert.equal(await page.locator('#writing-preview annotation').count(),6);
    await page.locator('.writing-paper').evaluate(el=>el.scrollIntoView({block:'start'}));await page.screenshot({path:join(output,`lacan-${columns}-column.png`)});
  }
  await view.selectOption('live');
  const master=page.locator('.live-block').filter({has:page.locator('[data-math-source*="S_1"]')}).first();await master.click();
  const mathEditor=page.locator('[data-math-editor]'),editor=mathEditor.locator('[data-math-input]');
  await editor.fill((await editor.inputValue()).replace('S_1','S_3'));await mathEditor.locator('[data-math-apply]').click();await mathEditor.waitFor({state:'detached'});await view.selectOption('preview');
  assert.ok(await page.locator('#writing-preview [data-math-source*="S_3"]').count());
  // Real source toolbar buttons insert delimiters and leave only TeX selected.
  await view.selectOption('edit');await source.fill('公式：');await source.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
  await page.locator('[data-action="toggle-writing-tools"]').click();
  await page.getByRole('button',{name:'行内公式',exact:true}).click();assert.equal(await source.inputValue(),'公式：$x^2$');
  await source.fill('独立：');await source.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
  await page.getByRole('button',{name:'独立公式',exact:true}).click();assert.match(await source.inputValue(),/\n\n\$\$\nx\^2\n\$\$/);
  await source.fill(original);await view.selectOption('preview');
  // Malformed TeX stays editable, rather than blanking the rest of the manuscript.
  await view.selectOption('edit');await source.fill('$$\n\\frac{a}{\n$$\n\n后文仍在');await view.selectOption('preview');
  assert.equal(await page.locator('#writing-preview .document-math-error').count(),1);assert.match(await page.locator('#writing-preview').innerText(),/后文仍在/);
  await view.selectOption('edit');await source.fill('<!-- liucang:columns=2 -->\n'+original);await view.selectOption('live');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  assert.equal(await page.locator('.live-document .document-math').count(),6);
  await page.screenshot({path:join(output,'lacan-mobile.png')});await page.setViewportSize({width:1500,height:1000});
  await page.getByRole('button',{name:'保存文稿',exact:true}).click();await page.waitForFunction(()=>Boolean(document.querySelector('form[data-form="item"]')?.dataset.id));
  const saved=await page.evaluate(async()=>{const result=await(await fetch('/api/items')).json();return result.items.find(item=>item.title==='拉康公式练习');});
  assert.equal(saved.body,'<!-- liucang:columns=2 -->\n'+original);
  await page.goto(base+'/writing');await page.locator(`[data-work="open"][data-id="${saved.id}"]`).click();
  await page.locator('.essay-entry .document-math').first().waitFor();assert.equal(await page.locator('.essay-entry .document-math').count(),6);
  await page.getByRole('button',{name:'编辑',exact:true}).click();assert.equal(await source.inputValue(),saved.body);
  const shareResponse=await page.request.post(base+`/api/items/${saved.id}/shares`,{data:{card:{parts:['body']}}});assert.ok(shareResponse.ok());const share=await shareResponse.json();
  const guest=await browser.newContext(),shared=await guest.newPage();await shared.goto(base+share.path);await shared.locator('.document-math').first().waitFor();assert.equal(await shared.locator('.document-math').count(),6);await guest.close();
  await view.selectOption('preview');await page.locator('.draft-actions summary').click();await page.locator('[data-action="export-document"]').click();
  const panel=page.locator('.writing-export-panel');assert.equal(await panel.locator('[data-export-ratio]').inputValue(),'a4');await panel.locator('[data-export-status]').filter({hasText:'共 '}).waitFor();
  assert.equal(await panel.locator('.document-math').count(),6);
  await panel.locator('[data-export-ratio]').selectOption('a4');await panel.locator('[data-export-status]').filter({hasText:'共 '}).waitFor();assert.equal(await panel.locator('.document-math').count(),6);
  await panel.locator('.document-formats summary').click();
  for(const [control,file] of [['data-export-html','lacan.html'],['data-export-png','lacan.zip'],['data-export-pdf','lacan.pdf']]) {
    if(await panel.locator('.document-formats').getAttribute('open')===null)await panel.locator('.document-formats summary').click();console.log('Exporting '+file);const waiting=page.waitForEvent('download',{timeout:45000});waiting.catch(()=>{});await panel.locator(`[${control}]`).click();let download;try{download=await waiting;}catch(error){console.log(await panel.locator('[data-export-status]').innerText());throw error;}await download.saveAs(join(output,file));
    const bytes=await readFile(join(output,file));assert.ok(bytes.length>1000);
    if(file.endsWith('.html')) {const html=bytes.toString();assert.ok(html.includes('data:font/woff2;base64,'));assert.ok(html.includes('application/x-tex'));const offline=await browser.newPage();await offline.route('**/*',route=>route.abort());await offline.setContent(html);await offline.evaluate(()=>document.fonts.ready);assert.equal(await offline.locator('.document-math').count(),6);assert.ok(await offline.evaluate(()=>document.fonts.check('16px KaTeX_Main')));await offline.close();}
    if(file.endsWith('.pdf'))assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  }
  const pagination=await page.evaluate(async()=>{
    const {paginateDocument}=await import('/document-export.js');
    const stage=document.createElement('div');stage.style.cssText='position:fixed;left:-2000px;width:720px';document.body.append(stage);
    try {
      const tex=String.raw`\frac{S_1}{\cancel{S}}`,before='长段落保留论证。'.repeat(60),after='随后继续思考。'.repeat(60);
      const body=(before+'$'+tex+'$'+after).repeat(8);
      const {pages}=await paginateDocument({title:'公式跨页',format:'markdown@1',body,columns:1},stage,{ratio:'xhs',size:20});
      const formulas=pages.flatMap(page=>[...page.querySelectorAll('.document-math')]);
      const annotations=formulas.map(formula=>formula.querySelector('annotation')?.textContent);
      for(const formula of formulas)formula.remove();for(const page of pages)page.querySelector('.document-export-title')?.remove();
      const text=pages.map(page=>page.querySelector('article').textContent).join('');
      return {pages:pages.length,annotations,text,expected:(before+after).repeat(8),tex};
    } finally {stage.remove();}
  });
  assert.ok(pagination.pages>1);assert.deepEqual(pagination.annotations,Array(8).fill(pagination.tex));assert.equal(pagination.text,pagination.expected);
  await page.goto(base+'/docs');await page.getByText('LaTeX 公式（已实现）',{exact:true}).waitFor();assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: Lacan glyphs, local fonts, source controls, editing, single/double/mobile, invalid fallback, save/reopen, guest sharing, offline HTML, PNG ZIP, PDF and /docs');console.log(output);
} finally {await browser?.close();child.kill();await closed;}
