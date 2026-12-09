import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {tmpdir} from 'node:os';const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});child.stderr.on('data',d=>process.stderr.write(d));let browser;
try{
const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('failed')));child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127.0.0.1:\d+/);if(m)resolve(m[0]);});});
browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.locator('.app-masthead').waitFor();
await page.evaluate(async()=>{for(const id of ['liucang-room','liucang-books','liucang-films','liucang-music','liucang-essays']){const r=await fetch('/api/plugins/catalog/'+id,{method:'POST'});if(!r.ok)throw new Error(await r.text());}
for(const [i,title] of ['看不见的城市','日常生活的实践','漫长的告别','步履不停','花样年华','Kind of Blue','散步以后'].entries()){const canvas=document.createElement('canvas');canvas.width=200;canvas.height=280;const ctx=canvas.getContext('2d');ctx.fillStyle=['#b75b42','#d4c29b','#325d61','#a78970','#744239','#1c3448','#ccbfa9'][i];ctx.fillRect(0,0,200,280);ctx.fillStyle='#f8ead2';ctx.font='17px serif';ctx.fillText(title,12,70);ctx.fillRect(15,100,170,2);ctx.font='11px sans-serif';ctx.fillText('A PERSONAL COLLECTION',15,230);const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,type:i<3?'liucang-books/book':i<5?'liucang-films/film':i<6?'liucang-music/music':'liucang-essays/essay',status:i===0||i===3?'active':'done',tags:i===0||i===3?['城市']:[],body:'PRIVATE NOTE NOT FOR EXPORT',image:canvas.toDataURL('image/png')})});if(!r.ok)throw new Error(await r.text());}});

const started=Date.now();await page.goto(base+'/room');await page.locator('.room-webgl').waitFor({timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.revision>0&&e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));const firstMs=Date.now()-started;
// A pre-existing appearance extension must not keep the saved draft marked dirty.
await page.evaluate(async()=>{const room=await(await fetch('/api/room')).json();room.scene.appearance={version:1,wallRepeat:1};const r=await fetch('/api/room',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(room)});if(!r.ok)throw new Error(await r.text());});
await page.reload();await page.locator('.room-webgl').waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));
const canvas=page.locator('.room-webgl');
const baseline=await page.evaluate(async()=>({room:await(await fetch('/api/room')).json(),items:await(await fetch('/api/items')).json()}));
const bounds=()=>page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.roomPlacementBounds).roomPlacementBounds());
const before=await bounds();
await page.getByRole('button',{name:'编辑房间',exact:true}).click();
await page.locator('[data-room-select]').selectOption('fixture-sofa');
assert.equal(await page.locator('[data-fixture-field="x"]').inputValue(),'-0.5');
await canvas.scrollIntoViewIfNeeded();
let target=await page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.roomFurnitureTargets).roomFurnitureTargets().find(f=>f.id==='fixture-sofa'));
let box=await canvas.boundingBox();await page.mouse.move(box.x+target.x,box.y+target.y);await page.mouse.down();await page.mouse.move(box.x+target.x+24,box.y+target.y,{steps:4});await page.mouse.up();
const sofaX=Number(await page.locator('[data-fixture-field="x"]').inputValue());assert.notEqual(sofaX,-.5,'sofa can be dragged in the scene');
async function field(key,value){await page.locator('[data-fixture-field="'+key+'"]').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},String(value));}
await page.locator('[data-room-select]').selectOption('fixture-table');
await field('x',sofaX);await field('z',.64);
assert.equal(Number(await page.locator('[data-fixture-field="z"]').inputValue()),1.62,'table cannot be placed inside sofa');
assert.match(await page.locator('[data-room-status]').innerText(),/沙发.*原位置/);
await field('x',4.8);assert.equal(Number(await page.locator('[data-fixture-field="x"]').inputValue()),sofaX,'table cannot cross a wall');
await field('x',2.5);await field('z',.64);assert.equal(Number(await page.locator('[data-fixture-field="x"]').inputValue()),2.5);
await page.locator('[data-room-select]').selectOption('fixture-sofa');await canvas.scrollIntoViewIfNeeded();
const dragTargets=await page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.roomFurnitureTargets).roomFurnitureTargets());
const sofaTarget=dragTargets.find(f=>f.id==='fixture-sofa'),tableTarget=dragTargets.find(f=>f.id==='fixture-table');box=await canvas.boundingBox();
await page.mouse.move(box.x+sofaTarget.x,box.y+sofaTarget.y);await page.mouse.down();await page.mouse.move(box.x+tableTarget.x,box.y+sofaTarget.y,{steps:4});
await page.screenshot({path:tmpdir()+'/liucang-room-collision-preview.png'});await page.mouse.up();
assert.equal(Number(await page.locator('[data-fixture-field="x"]').inputValue()),sofaX,'colliding drag restores sofa');assert.match(await page.locator('[data-room-status]').innerText(),/茶几.*原位置/);
await page.locator('[data-room-select]').selectOption('fixture-lamp');await field('x',-2.5);
await page.locator('[data-room-select]').selectOption('fixture-pendant');await field('x',1.85);
await page.locator('[data-room-select]').selectOption('fixture-plant');await field('z',1.8);await field('y',.04);await field('x',3.1);
const moved=await bounds();assert.ok(Math.abs(moved['fixture-lamp'].min[0]-before['fixture-lamp'].min[0]+.41)<.001);
assert.ok(Math.abs(moved['fixture-plant'].min[1]-before['fixture-plant'].min[1]+1.52)<.001);
assert.deepEqual(await page.evaluate(async()=>(await(await fetch('/api/room')).json()).scene),baseline.room.scene,'drafts are not automatically persisted');
await page.getByRole('button',{name:'保存布置',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-room-status]').textContent==='布置已保存 · 仅自己可见');
let saved=await page.evaluate(async()=>(await(await fetch('/api/room')).json()).scene);
assert.equal(saved.fixtures.sofa.x,sofaX);assert.equal(saved.fixtures.table.x,2.5);assert.equal(saved.fixtures.lamp.x,-2.5);assert.equal(saved.fixtures.pendant.x,1.85);assert.equal(saved.fixtures.plant.y,.04);
await field('x',3.5);await page.getByRole('button',{name:'取消编辑',exact:true}).click();
assert.ok(Math.abs((await bounds())['fixture-plant'].min[0]-moved['fixture-plant'].min[0])<.001,'cancel restores saved position');
await page.reload();await page.locator('.room-webgl').waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));
await page.getByRole('button',{name:'编辑房间',exact:true}).click();await page.locator('[data-room-select]').selectOption('fixture-table');
assert.equal(Number(await page.locator('[data-fixture-field="x"]').inputValue()),2.5);
await page.screenshot({path:tmpdir()+'/liucang-room-fixtures-edit.png'});
const lighting=await page.evaluate(async()=>{
  const T=await import('/vendor/three/three.module.js'),old=T.Scene.prototype.onBeforeRender;let result;
  T.Scene.prototype.onBeforeRender=function(...args){result=['reading-lamp-light','pendant-light'].map(name=>{const o=this.getObjectByName(name);return {name,position:o.getWorldPosition(new T.Vector3()).toArray(),intensity:o.intensity};});return old.apply(this,args);};
  try{document.querySelector('[data-room-action="zoom"]').click();return result;}finally{T.Scene.prototype.onBeforeRender=old;}
});
assert.equal(lighting[0].position[0],-2.5);assert.equal(lighting[1].position[0],1.85);assert.ok(lighting.every(l=>l.intensity===0));
await page.getByRole('button',{name:'保存并完成',exact:true}).click();await page.waitForSelector('[data-room-action="edit-cancel"]',{state:'detached'});
await page.getByRole('button',{name:'二维',exact:true}).click();await page.locator('.room-canvas svg').waitFor();
assert.notEqual(await page.locator('g[data-room-furniture="fixture-sofa"]').getAttribute('transform'),'translate(0 0)');
await page.locator('[data-room-curate="fixture-table"]').click();await field('x',sofaX);assert.notEqual(Number(await page.locator('[data-fixture-field="x"]').inputValue()),sofaX,'2D fallback also protects against overlap');
await page.getByRole('button',{name:'取消编辑',exact:true}).click();
await page.setViewportSize({width:390,height:844});await page.locator('[data-room-curate="fixture-plant"]').click();await page.screenshot({path:tmpdir()+'/liucang-room-fixtures-mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
assert.deepEqual(await page.evaluate(async()=>await(await fetch('/api/items')).json()),baseline.items);
await page.getByRole('button',{name:'取消编辑',exact:true}).click();await page.goto(base+'/docs');await page.getByText('基础陈设与碰撞保护（已实现）',{exact:false}).waitFor();
assert.deepEqual(errors,[]);console.log('ROOM FIXTURES PASSED: sofa drag, all five placements, collision/wall rejection, attached lights, saved reload, cancel, 2D positions/collisions, mobile, original collections unchanged, docs');
}finally{await browser?.close();child.kill();}
