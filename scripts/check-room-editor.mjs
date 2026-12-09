import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {tmpdir} from 'node:os';const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});child.stderr.on('data',d=>process.stderr.write(d));let browser;
try{
const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('failed')));child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127.0.0.1:\d+/);if(m)resolve(m[0]);});});
browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.locator('.app-masthead').waitFor();
await page.evaluate(async()=>{for(const id of ['liucang-room','liucang-books','liucang-films','liucang-music','liucang-essays']){const r=await fetch('/api/plugins/catalog/'+id,{method:'POST'});if(!r.ok)throw new Error(await r.text());}
for(const [i,title] of ['看不见的城市','日常生活的实践','漫长的告别','步履不停','花样年华','Kind of Blue','散步以后'].entries()){const canvas=document.createElement('canvas');canvas.width=200;canvas.height=280;const ctx=canvas.getContext('2d');ctx.fillStyle=['#b75b42','#d4c29b','#325d61','#a78970','#744239','#1c3448','#ccbfa9'][i];ctx.fillRect(0,0,200,280);ctx.fillStyle='#f8ead2';ctx.font='17px serif';ctx.fillText(title,12,70);ctx.fillRect(15,100,170,2);ctx.font='11px sans-serif';ctx.fillText('A PERSONAL COLLECTION',15,230);const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,type:i<3?'liucang-books/book':i<5?'liucang-films/film':i<6?'liucang-music/music':'liucang-essays/essay',status:i===0||i===3?'active':'done',tags:i===0||i===3?['城市']:[],body:'PRIVATE NOTE NOT FOR EXPORT',image:canvas.toDataURL('image/png')})});if(!r.ok)throw new Error(await r.text());}});

const started=Date.now();await page.goto(base+'/room');await page.locator('.room-webgl').waitFor({timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.revision>0&&e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));const firstMs=Date.now()-started;
const canvas=page.locator('.room-webgl');
// Edit the real rendered scene through raycasting, then verify draft/save/cancel semantics.
const beforeEdit=await page.evaluate(async()=>(await(await fetch('/api/room')).json()).scene);
await page.getByRole('button',{name:'编辑房间',exact:true}).click();
const bookFurniture=beforeEdit.furniture.find(f=>f.kind==='books');
async function dragBook(dx,cancel=false){
  await canvas.scrollIntoViewIfNeeded();
  const target=await page.evaluate(ids=>[...document.querySelectorAll('*')].find(e=>e.room3DTargets).room3DTargets().find(t=>ids.includes(t.id)),bookFurniture.items);
  const bounds=await canvas.boundingBox();
  await page.mouse.move(bounds.x+target.x,bounds.y+target.y);await page.mouse.down();
  await page.mouse.move(bounds.x+target.x+dx,bounds.y+target.y,{steps:4});
  if(cancel)await canvas.dispatchEvent('pointercancel',{clientX:bounds.x+target.x+dx,clientY:bounds.y+target.y,pointerId:1});
  await page.mouse.up();
}
await dragBook(36,true);
assert.equal(Number(await page.locator('[data-furniture-field="x"]').inputValue()),bookFurniture.x,'cancelled pointer does not commit a move');
const projectedBefore=await page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.roomFurnitureTargets).roomFurnitureTargets().find(f=>f.id==='books'));
await dragBook(36);
const projectedAfter=await page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.roomFurnitureTargets).roomFurnitureTargets().find(f=>f.id==='books'));
assert.ok(Math.abs(projectedAfter.x-projectedBefore.x-36)<12,'furniture follows the pointer without amplified movement');
const movedX=Number(await page.locator('[data-furniture-field="x"]').inputValue());
assert.notEqual(movedX,bookFurniture.x,'3D drag changes furniture placement');
assert.equal(movedX%5,0,'drag snaps to the placement grid');
assert.equal(await page.locator('#dialog[open]').count(),0,'editing does not open collection dialogs');
await page.screenshot({path:tmpdir()+'/liucang-room-3d-edit.png'});
await page.getByRole('button',{name:'取消编辑',exact:true}).click();
await page.getByRole('button',{name:'编辑房间',exact:true}).click();
assert.equal(Number(await page.locator('[data-furniture-field="x"]').inputValue()),bookFurniture.x);
await dragBook(36);
const committedX=Number(await page.locator('[data-furniture-field="x"]').inputValue());
await page.getByRole('button',{name:'保存布置',exact:true}).click();
await page.waitForFunction(()=>document.querySelector('[data-room-status]').textContent==='布置已保存 · 仅自己可见');
await page.getByRole('button',{name:'向右微调',exact:true}).click();
await page.getByRole('button',{name:'取消编辑',exact:true}).click();
await page.getByRole('button',{name:'编辑房间',exact:true}).click();
assert.equal(Number(await page.locator('[data-furniture-field="x"]').inputValue()),committedX,'cancel preserves an explicit intermediate save');
await page.getByRole('button',{name:'保存并完成',exact:true}).click();
await page.reload();await page.locator('.room-webgl').waitFor({timeout:60000});
assert.equal(await page.evaluate(async id=>(await(await fetch('/api/room')).json()).scene.furniture.find(f=>f.id===id).x,bookFurniture.id),committedX);

await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));
await page.getByRole('button',{name:'编辑房间',exact:true}).click();
const films=beforeEdit.furniture.find(f=>f.kind==='films');
await page.locator('[data-room-curate="'+films.id+'"]').click();
for(let i=films.items.length-1;i>=0;i--)await page.locator('[data-room-remove="'+i+'"]').click();
// Empty displays must remain selectable in the scene.
await page.locator('[data-room-curate="'+bookFurniture.id+'"]').click();
await canvas.scrollIntoViewIfNeeded();
const emptyTarget=await page.evaluate(id=>[...document.querySelectorAll('*')].find(e=>e.roomFurnitureTargets).roomFurnitureTargets().find(f=>f.id===id),films.id);
const bounds=await canvas.boundingBox();await page.mouse.click(bounds.x+emptyTarget.x,bounds.y+emptyTarget.y);
assert.equal(await page.locator('[data-room-select]').inputValue(),films.id);
await page.screenshot({path:tmpdir()+'/liucang-room-editor-empty-display.png'});
await page.getByRole('button',{name:'取消编辑',exact:true}).click();
await page.goto(base+'/docs');await page.getByText('基础房间编辑（已实现）',{exact:false}).waitFor();
assert.deepEqual(errors,[]);
console.log('ROOM EDITOR PASSED: pointer-following drag, snap, interrupted gesture, cancel, intermediate save, reload, empty wall selection, docs; no page errors');
}finally{await browser?.close();child.kill();}
