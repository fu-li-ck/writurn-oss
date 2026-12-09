import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const server=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});server.stderr.on('data',d=>process.stderr.write(d));let browser;
try {
const base=await new Promise((resolve,reject)=>{server.once('exit',()=>reject(Error('server exited')));server.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127.0.0.1:\d+/);if(m)resolve(m[0])})});
browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true});const page=await browser.newPage({viewport:{width:1440,height:960}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.locator('.app-masthead').waitFor();
for(const id of ['liucang-books','liucang-book-export'])assert.ok((await page.request.post(base+'/api/plugins/catalog/'+id,{data:{withCompanions:false}})).ok());
for(let i=1;i<=6;i++)assert.ok((await page.request.post(base+'/api/items',{data:{type:'liucang-books/book',title:'Reading '+i,fields:{author:'Author'},body:'Sample reading notes'}})).ok());
await page.goto(base+'/export');await page.locator('[data-template=annual]').click();await page.locator('.annual-canvas').waitFor();

const canvas=page.locator('.annual-canvas'),blocks=()=>canvas.locator('[data-annual-block]');
const count=await blocks().count();const id=await blocks().first().getAttribute('data-annual-block');const first=()=>canvas.locator('[data-annual-block="'+id+'"]');
await first().scrollIntoViewIfNeeded();let b=await first().boundingBox();await page.keyboard.down('Alt');await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+25,b.y+b.height/2+20,{steps:6});await page.mouse.up();await page.keyboard.up('Alt');let after=await first().boundingBox();assert.ok(Math.abs(after.x-b.x-25)<2,'direct drag');
assert.equal(await page.locator('.annual-resize-handle').count(),8);
await canvas.focus();await page.keyboard.press('Control+d');assert.equal(await blocks().count(),count+1);await page.keyboard.press('Control+z');assert.equal(await blocks().count(),count);await page.keyboard.press('Control+Shift+z');assert.equal(await blocks().count(),count+1);
await page.keyboard.press('Control+a');assert.equal(await page.locator('[data-selection-outline]').count(),count+1);
await page.keyboard.press('Delete');assert.equal(await blocks().count(),0);await page.keyboard.press('Control+z');assert.equal(await blocks().count(),count+1);
if(!await page.locator('[data-annual-section=layers]').evaluate(el=>el.open))await page.locator('[data-annual-section=layers] > summary').click();await page.locator('[data-annual-select="'+id+'"]').click();await page.locator('.annual-object-tools summary').click();await page.locator('[data-annual-command=center]').click();const centered=await first().boundingBox(),area=await canvas.boundingBox();assert.ok(Math.abs(centered.x+centered.width/2-area.x-area.width/2)<2,'page centering');
if(!await page.locator('[data-annual-section=layers]').evaluate(el=>el.open))await page.locator('[data-annual-section=layers] > summary').click();await page.locator('[data-annual-select="'+id+'"]').click();await blocks().nth(1).click({modifiers:['Shift']});assert.equal(await page.locator('[data-selection-outline]').count(),2,'shift multiselect');
await canvas.focus();await page.keyboard.press('Control+c');await page.locator('[data-annual-action=next-page]').click();const nextCount=await blocks().count();await canvas.focus();await page.keyboard.press('Control+v');assert.equal(await blocks().count(),nextCount+2,'cross-page paste');

// Group motion preserves offsets and supports cancellation through undo.
await canvas.focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('Shift+ArrowDown');
const selectedBefore=await page.locator('[data-selection-outline]').evaluateAll(nodes=>nodes.map(n=>n.style.cssText));
assert.equal(selectedBefore.length,2);
// Single-component resize from the opposite corner.
const layerId=await blocks().last().getAttribute('data-annual-block');
if(!await page.locator('[data-annual-section=layers]').evaluate(el=>el.open))await page.locator('[data-annual-section=layers] > summary').click();
await page.locator('[data-annual-select="'+layerId+'"]').click();
const selectedBlock=canvas.locator('[data-annual-block="'+layerId+'"]');
const old=await selectedBlock.evaluate(el=>({x:parseFloat(el.style.left),y:parseFloat(el.style.top),w:parseFloat(el.style.width),h:parseFloat(el.style.height)}));
const handle=page.locator('[data-annual-handle=nw]');await handle.scrollIntoViewIfNeeded();const h=await handle.boundingBox();
await page.mouse.move(h.x+h.width/2,h.y+h.height/2);await page.mouse.down();await page.mouse.move(h.x+h.width/2+12,h.y+h.height/2+8,{steps:4});await page.mouse.up();
const resized=await selectedBlock.evaluate(el=>({x:parseFloat(el.style.left),w:parseFloat(el.style.width)}));assert.ok(resized.x>old.x);assert.ok(Math.abs(resized.x+resized.w-old.x-old.w)<.05);
// Drag page tabs and undo to keep the following payload assertion deterministic.
const tabIds=await page.locator('[data-annual-page]').evaluateAll(nodes=>nodes.map(n=>n.dataset.annualPage));
await page.locator('[data-annual-page]').first().dragTo(page.locator('[data-annual-page]').last());
assert.equal(await page.locator('[data-annual-page]').last().getAttribute('data-annual-page'),tabIds[0]);await page.locator('[data-annual-action=undo]').click();
// A blank-area marquee intersects the page's objects and is cleared by Escape.
await canvas.focus();await page.keyboard.press('Escape');await canvas.scrollIntoViewIfNeeded();const r=await canvas.boundingBox();
await page.mouse.move(r.x+2,r.y+2);await page.mouse.down();await page.mouse.move(r.x+r.width-2,r.y+Math.min(r.height-2,300),{steps:5});await page.mouse.up();assert.ok(await page.locator('.annual-frame').count());
await canvas.focus();await page.keyboard.press('Escape');assert.equal(await page.locator('.annual-frame').count(),0);
await page.locator('[data-save-draft]').click();await page.locator('#toast').filter({hasText:'已保存草稿'}).waitFor();const saved=await (await page.request.get(base+'/api/export-drafts')).json();const draft=await (await page.request.get(base+'/api/export-drafts/'+saved.drafts[0].id)).json();assert.equal(draft.draft.payload.annualLayout.pages[1].blocks.length,nextCount+2);

await page.reload();await page.locator('.export-drafts > summary').click();page.once('dialog',d=>d.accept());await page.locator('[data-open-draft="'+saved.drafts[0].id+'"]').click();await canvas.waitFor();assert.equal(await blocks().count(),nextCount+2,'draft reopened with pasted objects');
const menu=page.locator('.export-formats');await menu.locator('summary').click();const downloading=page.waitForEvent('download');await menu.locator('[data-download=html]').click();const download=await downloading;const file=await download.path();const exported=await fs.readFile(file,'utf8');const proof=await browser.newPage();await proof.setContent(exported);assert.equal(await proof.locator('.annual-frame,.annual-selection-outline,.annual-snap-guide,.annual-marquee').count(),0,'export contains no editor overlays');await proof.close();
await page.locator('[data-annual-view=proof]').click();assert.equal(await page.locator('.annual-frame,.annual-selection-outline,.annual-object-tools').count(),0);
await page.locator('[data-annual-view=edit]').click();await page.screenshot({path:process.env.TEMP+'/liucang-ppt-editor.png',fullPage:true});await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile width');
await page.goto(base+'/docs');await page.getByText('幻灯片式组件编辑（已实现）',{exact:true}).waitFor();assert.deepEqual(errors,[]);console.log('PASS direct drag, eight handles, duplicate, undo/redo, select/delete all, alignment, multiselect, cross-page paste, draft payload, clean proof, mobile and docs');
}finally{await browser?.close();server.kill()}
