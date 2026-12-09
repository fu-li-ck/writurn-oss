import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {tmpdir} from 'node:os';const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});child.stderr.on('data',d=>process.stderr.write(d));let browser;
try{
const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('failed')));child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127.0.0.1:\d+/);if(m)resolve(m[0]);});});
browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.locator('.app-masthead').waitFor();
await page.evaluate(async()=>{for(const id of ['liucang-room','liucang-books','liucang-films','liucang-music','liucang-essays']){const r=await fetch('/api/plugins/catalog/'+id,{method:'POST'});if(!r.ok)throw new Error(await r.text());}
for(const [i,title] of ['看不见的城市','日常生活的实践','漫长的告别','步履不停','花样年华','Kind of Blue','散步以后'].entries()){const canvas=document.createElement('canvas');canvas.width=200;canvas.height=280;const ctx=canvas.getContext('2d');ctx.fillStyle=['#b75b42','#d4c29b','#325d61','#a78970','#744239','#1c3448','#ccbfa9'][i];ctx.fillRect(0,0,200,280);ctx.fillStyle='#f8ead2';ctx.font='17px serif';ctx.fillText(title,12,70);ctx.fillRect(15,100,170,2);ctx.font='11px sans-serif';ctx.fillText('A PERSONAL COLLECTION',15,230);const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,type:i<3?'liucang-books/book':i<5?'liucang-films/film':i<6?'liucang-music/music':'liucang-essays/essay',status:i===0||i===3?'active':'done',tags:i===0||i===3?['城市']:[],body:'PRIVATE NOTE NOT FOR EXPORT',image:canvas.toDataURL('image/png')})});if(!r.ok)throw new Error(await r.text());}});

const started=Date.now();await page.goto(base+'/room');await page.locator('.room-webgl').waitFor({timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.revision>0&&e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));const firstMs=Date.now()-started;

const canvas=page.locator('.room-webgl');
const stats=()=>page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.room3DStats).room3DStats());
const original=await page.evaluate(async()=>await(await fetch('/api/room')).json());
async function drag(dx,dy=0){await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();}
await page.screenshot({path:tmpdir()+'/liucang-room-interior-day.png'});
await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-overview.png'});
assert.equal((await stats()).navigation,'orbit');
await drag(180,70);let state=await stats();assert.ok(Math.abs(state.azimuth)>.01&&Math.abs(state.azimuth)<=.106);assert.ok(state.polar>=1.459&&state.polar<=1.521);
await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-right.png'});
await drag(-360,-140);state=await stats();assert.ok(Math.abs(state.azimuth)<=.106);assert.ok(state.polar>=1.459&&state.polar<=1.521);
await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-left.png'});
// Every corner ray terminates in the interior shell, not a background or adjoining room.
const shell=await page.evaluate(async()=>{
  const T=await import('/vendor/three/three.module.js'),old=T.Scene.prototype.onBeforeRender;let out;
  T.Scene.prototype.onBeforeRender=function(renderer,scene,camera,...args){
    const hits=[[-.99,-.99],[.99,-.99],[-.99,.99],[.99,.99]].map(([x,y])=>{const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(x,y),camera);const object=ray.intersectObjects(this.children,true).find(h=>h.object.isMesh)?.object;return object?.name||object?.type||'';});
    const walls=['left-cutaway-wall','right-cutaway-wall','cutaway-floor-finish','interior-ceiling'].map(name=>{const b=new T.Box3().setFromObject(this.getObjectByName(name));return {name,front:b.max.z};});
    out={hits,walls};return old.call(this,renderer,scene,camera,...args);
  };try{document.querySelector('[data-room-action="zoom"]').click();return out;}finally{T.Scene.prototype.onBeforeRender=old;}
});
assert.ok(shell.hits.every(Boolean),'all corner rays hit named room surfaces');assert.ok(shell.walls.every(w=>w.front>=17.99));
await page.getByRole('button',{name:'编辑房间',exact:true}).click();const beforeEdit=await stats();await page.locator('[data-room-curate="fixture-sofa"]').click();await page.getByRole('button',{name:'向右微调',exact:true}).click();assert.ok(Math.abs((await stats()).azimuth-beforeEdit.azimuth)<.001);await page.getByRole('button',{name:'取消编辑',exact:true}).click();
await page.locator('[data-room-theme="midnight"]').click();await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-night.png'});
await page.locator('[data-room-theme="daylight"]').click();
const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
async function swipe(dx){await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});for(let i=1;i<=5;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/5,y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.querySelector('.room-webgl')?.dataset.navigation==='pan');
await swipe(-140);await swipe(-140);state=await stats();assert.ok(state.target[0]>.1&&state.target[0]<=2.751);assert.ok(Math.abs(state.azimuth)<.001,'portrait gestures pan without rotating');
await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-portrait-right.png'});
await swipe(140);await swipe(140);await swipe(140);await swipe(140);state=await stats();assert.ok(state.target[0]<-.1&&state.target[0]>=-2.751);await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-portrait-left.png'});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
await page.setViewportSize({width:844,height:390});await page.waitForFunction(()=>document.querySelector('.room-webgl')?.dataset.navigation==='orbit');await swipe(-110);assert.ok(Math.abs((await stats()).azimuth)>.01);await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-landscape.png'});
assert.equal(await page.locator('#dialog[open]').count(),0,'swipes never open a collection');
await page.getByRole('button',{name:'全屏浏览',exact:true}).click();await canvas.screenshot({path:tmpdir()+'/liucang-room-interior-fullscreen.png'});await page.getByRole('button',{name:'退出全屏',exact:true}).click();
assert.deepEqual(await page.evaluate(async()=>await(await fetch('/api/room')).json()),original,'navigation and cancelled editing preserve saved layout');
await page.goto(base+'/docs');await page.getByText('延伸室内与有限视角（已实现）',{exact:false}).waitFor();assert.deepEqual(errors,[]);
console.log('ROOM INTERIOR PASSED: enclosed shell, bounded orbit, touch portrait pan, landscape orbit, editing isolation, fullscreen, night/day, original layout preserved, docs');
}finally{await browser?.close();child.kill();}
