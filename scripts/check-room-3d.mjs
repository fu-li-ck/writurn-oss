import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {tmpdir} from 'node:os';const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});child.stderr.on('data',d=>process.stderr.write(d));let browser;
try{
const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('failed')));child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127.0.0.1:\d+/);if(m)resolve(m[0]);});});
browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.locator('.app-masthead').waitFor();
await page.evaluate(async()=>{for(const id of ['liucang-room','liucang-books','liucang-films','liucang-music','liucang-essays']){const r=await fetch('/api/plugins/catalog/'+id,{method:'POST'});if(!r.ok)throw new Error(await r.text());}
for(const [i,title] of ['看不见的城市','日常生活的实践','漫长的告别','步履不停','花样年华','Kind of Blue','散步以后'].entries()){const canvas=document.createElement('canvas');canvas.width=200;canvas.height=280;const ctx=canvas.getContext('2d');ctx.fillStyle=['#b75b42','#d4c29b','#325d61','#a78970','#744239','#1c3448','#ccbfa9'][i];ctx.fillRect(0,0,200,280);ctx.fillStyle='#f8ead2';ctx.font='17px serif';ctx.fillText(title,12,70);ctx.fillRect(15,100,170,2);ctx.font='11px sans-serif';ctx.fillText('A PERSONAL COLLECTION',15,230);const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,type:i<3?'liucang-books/book':i<5?'liucang-films/film':i<6?'liucang-music/music':'liucang-essays/essay',status:i===0||i===3?'active':'done',tags:i===0||i===3?['城市']:[],body:'PRIVATE NOTE NOT FOR EXPORT',image:canvas.toDataURL('image/png')})});if(!r.ok)throw new Error(await r.text());}});

const started=Date.now();await page.goto(base+'/room');await page.locator('.room-webgl').waitFor({timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.revision>0&&e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));const firstMs=Date.now()-started;
// Inspect the meshes from the normal renderer, including the loaded table GLB.
const clearance=await page.evaluate(async()=>{
  const T=await import('/vendor/three/three.module.js');
  const render=T.Scene.prototype.onBeforeRender;
  let gap;
  T.Scene.prototype.onBeforeRender=function(...args){
    const sofa=this.getObjectByName('default-sofa'),table=this.getObjectByName('reading-table');
    if(sofa&&table){
      const a=new T.Box3().setFromObject(sofa,true),b=new T.Box3().setFromObject(table,true);
      const wall=this.getObjectByName('left-cutaway-wall'),leaf=this.getObjectByName('door-leaf');
      const wallRay=(y,z)=>new T.Raycaster(new T.Vector3(-3,y,z),new T.Vector3(-1,0,0));
      const edge=[.08,.7,1.12,1.5].map(y=>wallRay(y,3.39).intersectObjects(this.children,true)[0].point.x);
      const fronts=[];
      this.traverse(object=>{
        if(object.name.startsWith('cutaway-')||object.name.endsWith('-cutaway-wall')||object.name==='interior-ceiling'){
          fronts.push(new T.Box3().setFromObject(object,true).max.z);
        }
      });
      gap={x:b.min.x-a.max.x,z:b.min.z-a.max.z,step:Math.max(...edge)-Math.min(...edge),
        cutDepth:Math.max(...fronts)-Math.min(...fronts),cutLayers:fronts.length,
        fixtureIntensity:this.getObjectByName('reading-lamp-light').intensity+this.getObjectByName('pendant-light').intensity,
        open:wallRay(1.4,.5).intersectObject(wall).length===0,
        inset:edge[3]-new T.Box3().setFromObject(leaf,true).max.x};
    }
    return render.apply(this,args);
  };
  try{document.querySelector('[data-room-action="zoom"]').click();return gap;}
  finally{T.Scene.prototype.onBeforeRender=render;}
});
assert.ok(clearance?.x>.25&&clearance.z>.08,'table clears the sofa to the right and in front');
assert.ok(clearance.step<.001,'skirting, rail and plaster terminate flush at the cutaway');
assert.ok(clearance.cutLayers===5&&clearance.cutDepth<.00001,'both walls, ceiling and floor layers extend to a shared plane behind the viewer');
assert.equal(clearance.fixtureIntensity,0,'daytime fixtures are switched off');
assert.ok(clearance.open&&clearance.inset>.03&&clearance.inset<.05,'closed leaf is recessed in a wall opening');
await page.screenshot({path:tmpdir()+'/liucang-room-3d-day.png'});
await page.locator('.room-webgl').screenshot({path:tmpdir()+'/liucang-room-overview.png'});
await page.getByRole('button',{name:'全屏浏览',exact:true}).click();await page.screenshot({path:tmpdir()+'/liucang-room-3d-fullscreen.png'});await page.getByRole('button',{name:'退出全屏',exact:true}).click();
const getStats=()=>page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.room3DStats)?.room3DStats());
const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');const cpuTask=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration').value;const idleCPUStart=await cpuTask();const firstStats=await getStats();assert.equal(firstStats.projection,'PerspectiveCamera');assert.equal(firstStats.navigation,'orbit');assert.equal(firstStats.modelsLoaded,1);assert.equal(firstStats.texturedModelMaterials,1);assert.equal(firstStats.materialMapsLoaded,3,'all local PBR maps loaded successfully');const activeHeap=await page.evaluate(()=>performance.memory?.usedJSHeapSize);const idleStart=await getStats();await new Promise(resolve=>setTimeout(resolve,1500));const idleEnd=await getStats();const idleCPUMs=((await cpuTask())-idleCPUStart)*1000;
const canvas=page.locator('.room-webgl');const box=await canvas.boundingBox();const targets=await page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.room3DTargets)?.room3DTargets());let opened=false;
for(const t of targets){if(t.x<0||t.y<0||t.x>box.width||t.y>box.height)continue;await page.mouse.click(box.x+t.x,box.y+t.y);await page.locator('#dialog[open]').waitFor({timeout:1200}).catch(()=>{});if(await page.locator('#dialog[open]').count()){opened=true;await page.locator('#dialog [data-action="close"]').click();break;}}
assert.ok(opened,'clicking a raycast target opens the original collection');
const firstTarget=()=>page.evaluate(()=>[...document.querySelectorAll('*')].find(e=>e.room3DTargets)?.room3DTargets()[0]);
const drag=async(dx,dy)=>{
  const bounds=await canvas.boundingBox(),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
};
await canvas.scrollIntoViewIfNeeded();
const original=await firstTarget();
await drag(120,65);
const limited=await firstTarget();
assert.ok(Math.hypot(limited.x-original.x,limited.y-original.y)>2,'drag gently changes the overview angle');assert.ok(Math.abs((await getStats()).azimuth)<=.106);
await page.mouse.wheel(0,-500);
await page.waitForFunction(x=>Math.abs([...document.querySelectorAll('*')].find(e=>e.room3DTargets).room3DTargets()[0].x-x)>8,original.x);
const zoomed=await firstTarget(),panStart=Date.now();
await drag(-100,-35);
const moved=await firstTarget(),panMs=Date.now()-panStart;
assert.ok(Math.hypot(moved.x-zoomed.x,moved.y-zoomed.y)>10,'zoomed view can pan');
await page.getByRole('button',{name:'复位视角',exact:true}).click();
const reset=await firstTarget();
assert.ok(Math.hypot(reset.x-original.x,reset.y-original.y)<1,'reset restores the marked overview');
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
await dragBook(36);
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
await page.locator('.room-options > summary').click();await page.getByRole('button',{name:'自动布置',exact:true}).click();await page.getByRole('button',{name:'应用自动布置',exact:true}).click();await page.getByRole('button',{name:'保存布置',exact:true}).click();
await page.locator('[data-room-theme="midnight"]').click();await page.screenshot({path:tmpdir()+'/liucang-room-3d-night.png'});
const download=page.waitForEvent('download');await page.locator('.room-options > summary').click();await page.getByRole('button',{name:'导出画像',exact:true}).click();await(await download).saveAs(tmpdir()+'/liucang-room-3d-export.png');
await page.setViewportSize({width:390,height:844});await page.screenshot({path:tmpdir()+'/liucang-room-3d-mobile.png'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
await page.getByRole('button',{name:'二维',exact:true}).click();await page.locator('.room-canvas svg').waitFor();await page.getByRole('button',{name:'三维',exact:true}).click();await page.locator('.room-webgl').waitFor();
const heavyStart=Date.now();await page.evaluate(async()=>{const ids=[];for(let i=0;i<96;i++){const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'压力测试书籍 '+i,type:'liucang-books/book',status:'done'})});const value=await r.json();ids.push(value.id||value.item?.id);}const room=await(await fetch('/api/room')).json();room.scene.furniture=Array.from({length:12},(_,i)=>({id:'stress-'+i,kind:'books',x:30+i%4*240,y:70+Math.floor(i/4)*100,width:220,items:ids.slice(i*8,i*8+8)}));const r=await fetch('/api/room',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(room)});if(!r.ok)throw new Error(await r.text());});
const heavyOpenStart=Date.now();await page.reload();await page.locator('.room-webgl').waitFor({timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.revision>0&&e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));const heavy={openMs:Date.now()-heavyOpenStart,setupAndOpenMs:Date.now()-heavyStart,scene:await getStats(),heapBytes:await page.evaluate(()=>performance.memory?.usedJSHeapSize)};
await page.evaluate(()=>document.querySelector('.room-webgl').dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await page.locator('.room-canvas svg').waitFor();
const report={heavy,firstMs,pan5StepsMs:panMs,idleMainThreadTaskMs:Math.round(idleCPUMs),idleExtraDraws:idleEnd.drawCount-idleStart.drawCount,scene:firstStats,activeHeapBytes:activeHeap,resources:await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/vendor/three/')||r.name.includes('/assets/room/')).map(r=>({name:r.name.split('/').pop(),bytes:r.decodedBodySize,ms:Math.round(r.duration)}))),renderer:'Edge headless / SwiftShader software WebGL; not hardware or phone performance'};
console.log(JSON.stringify(report,null,2));
// Missing bundled furniture must preserve a usable room and collection directory.
await page.route('**/assets/room/*.glb',route=>route.abort());
await page.reload();await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.materialsReady));
const degraded=await getStats();assert.equal(degraded.modelsLoaded,0);assert.ok(degraded.drawCount>0);assert.ok(await page.getByRole('button',{name:'二维',exact:true}).isVisible());
await page.goto(base+'/docs');await page.getByText('设计研究 · 方舟基建的剖面空间与生活陈列',{exact:true}).waitFor();
assert.ok(await page.locator('a[href="https://www.bilibili.com/opus/1024875657525461010"]').count());assert.deepEqual(errors,[]);console.log('3D ROOM PASSED: first render, raycast open, pan, auto arrange, save, night, PNG, mobile, 2D switch, context loss, missing model fallback and research docs');
}finally{await browser?.close();child.kill();}
