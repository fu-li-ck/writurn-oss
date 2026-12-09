import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {tmpdir} from 'node:os';const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});child.stderr.on('data',d=>process.stderr.write(d));let browser;
try{
const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('failed')));child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127.0.0.1:\d+/);if(m)resolve(m[0]);});});
browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.locator('.app-masthead').waitFor();
await page.evaluate(async()=>{for(const id of ['liucang-room','liucang-books','liucang-films','liucang-music','liucang-essays']){const r=await fetch('/api/plugins/catalog/'+id,{method:'POST'});if(!r.ok)throw new Error(await r.text());}
for(const [i,title] of ['看不见的城市','日常生活的实践','漫长的告别','步履不停','花样年华','Kind of Blue','散步以后'].entries()){const canvas=document.createElement('canvas');canvas.width=200;canvas.height=280;const ctx=canvas.getContext('2d');ctx.fillStyle=['#b75b42','#d4c29b','#325d61','#a78970','#744239','#1c3448','#ccbfa9'][i];ctx.fillRect(0,0,200,280);ctx.fillStyle='#f8ead2';ctx.font='17px serif';ctx.fillText(title,12,70);ctx.fillRect(15,100,170,2);ctx.font='11px sans-serif';ctx.fillText('A PERSONAL COLLECTION',15,230);const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,type:i<3?'liucang-books/book':i<5?'liucang-films/film':i<6?'liucang-music/music':'liucang-essays/essay',status:i===0||i===3?'active':'done',tags:i===0||i===3?['城市']:[],body:'PRIVATE NOTE NOT FOR EXPORT',image:canvas.toDataURL('image/png')})});if(!r.ok)throw new Error(await r.text());}});

await page.evaluate(async()=>{const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'海报间距检查',type:'liucang-films/film',status:'done'})});if(!r.ok)throw new Error(await r.text());});
const started=Date.now();await page.goto(base+'/room');await page.locator('.room-webgl').waitFor({timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.revision>0&&e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));const firstMs=Date.now()-started;


const canvas=page.locator('.room-webgl');
const original=await page.evaluate(async()=>await(await fetch('/api/room')).json());
assert.equal(original.scene.furniture.find(f=>f.kind==='films').x,350);
const inspection=await page.evaluate(async()=>{
 const T=await import('/vendor/three/three.module.js'),old=T.Scene.prototype.onBeforeRender;let result;
 T.Scene.prototype.onBeforeRender=function(renderer,scene,camera,...args){
  window.roomDetailPreview={scene,camera,renderer};
  const roof=scene.getObjectByName('interior-ceiling'),texture=roof.material.aoMap;
  const samples=[-2.38,-2.2,-1.8,-1,0,1,2,3,4,6,10].map(z=>{
   const hit=new T.Raycaster(new T.Vector3(0,4,z),new T.Vector3(0,1,0)).intersectObject(roof)[0];
   const uv=texture.transformUv(hit.uv1.clone());const c=texture.image;
   return c.getContext('2d').getImageData(Math.min(c.width-1,Math.floor(uv.x*c.width)),Math.min(c.height-1,Math.floor(uv.y*c.height)),1,1).data[0];
  });
  const lights=[];scene.traverse(o=>{if(o.isLight&&o.castShadow&&o.intensity>0)lights.push({name:o.name,direction:o.target?.getWorldPosition(new T.Vector3()).sub(o.getWorldPosition(new T.Vector3())).toArray()});});
  let curtainRays=0;
  for(const [name,edge,sign] of [['curtain-left',1.95,-1],['curtain-right',4.15,1]]){
   const curtain=scene.getObjectByName(name),cx=edge+sign*.06;
   for(const offset of [-.30,-.20,-.10,0,.10,.20,.30])for(const y of [1.52,2,3.5,3.94]){
    if(new T.Raycaster(new T.Vector3(cx+offset,y,-2.4),new T.Vector3(0,0,1)).intersectObject(curtain,true).length)curtainRays++;
   }
   if(!new T.Raycaster(new T.Vector3(cx+sign*.5,2.7,-2.17),new T.Vector3(-sign,0,0)).intersectObject(curtain,true).length)throw new Error('curtain return is open');
  }
  const byName=name=>{const out=[];scene.traverse(o=>{if(o.name===name)out.push(o);});return out;};
  const bound=o=>new T.Box3().setFromObject(o);
  const rail=bound(scene.getObjectByName('rail-top'));
  const fabrics=byName('curtain-fabric'),carriers=byName('curtain-carrier'),hooks=byName('curtain-hook'),tabs=byName('curtain-header-tab');
  const brackets=byName('rail-wall-bracket');
  const aligned=fabrics.every(o=>{const b=bound(o);return rail.min.x<b.min.x&&rail.max.x>b.max.x&&rail.min.y>b.max.y;});
  const connected=hooks.every((o,i)=>{const b=bound(o).expandByScalar(.002);return b.intersectsBox(bound(carriers[i]))&&b.intersectsBox(bound(tabs[i]));});
  const mounted=brackets.every(o=>{const plate=bound(o.getObjectByName('bracket-wall-plate')),arm=bound(o.getObjectByName('bracket-arm'));return plate.min.z<=-2.318&&arm.min.z<=plate.max.z+.002&&Math.abs(arm.min.y-rail.max.y)<.002;});
  result={samples,lights,curtainRays,rail:{aligned,connected,mounted,carriers:carriers.length,hooks:hooks.length,brackets:brackets.length,endCaps:byName('rail-end-cap').length}};return old.call(this,renderer,scene,camera,...args);
 };try{document.querySelector('[data-room-action="zoom"]').click();return result;}finally{T.Scene.prototype.onBeforeRender=old;}
});
assert.deepEqual(inspection.rail,{aligned:true,connected:true,mounted:true,carriers:12,hooks:12,brackets:3,endCaps:2});
assert.equal(inspection.curtainRays,56,'curtain lining closes folds from top to bottom');
assert.equal(inspection.lights.length,1,'daylight has a single directional shadow source');
assert.equal(inspection.lights[0].name,'window-directional-light');
assert.ok(inspection.lights[0].direction[0]<0&&inspection.lights[0].direction[1]<0&&inspection.lights[0].direction[2]>0);
assert.ok(inspection.samples[0]<inspection.samples[3]);assert.ok(inspection.samples.slice(4).every(v=>v>=250),'ceiling middle has no artificial dark band');
assert.ok(inspection.samples.every((v,i)=>!i||v>=inspection.samples[i-1]),'contact occlusion fades away from the back wall');
await canvas.screenshot({path:tmpdir()+'/liucang-room-polish-day.png'});
await page.evaluate(()=>{const p=window.roomDetailPreview;p.camera.position.set(3.05,4.12,2.7);p.camera.lookAt(3.05,3.8,-2.1);p.renderer.render(p.scene,p.camera);});
await canvas.screenshot({path:tmpdir()+'/liucang-room-curtain-detail.png'});
await page.getByRole('button',{name:'复位视角',exact:true}).click();
async function turn(dx){const b=await canvas.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+dx,b.y+b.height/2,{steps:4});await page.mouse.up();}
await turn(200);await canvas.screenshot({path:tmpdir()+'/liucang-room-polish-right.png'});
await turn(-400);await canvas.screenshot({path:tmpdir()+'/liucang-room-polish-left.png'});
await page.locator('[data-room-theme="midnight"]').click();await canvas.screenshot({path:tmpdir()+'/liucang-room-polish-night.png'});
await page.locator('[data-room-theme="daylight"]').click();
assert.deepEqual(await page.evaluate(async()=>await(await fetch('/api/room')).json()),original);
await page.goto(base+'/docs');await page.getByText('日光与窗帘精修（已实现）',{exact:false}).waitFor();
assert.deepEqual(errors,[]);console.log('ROOM LIGHTING PASSED:',JSON.stringify(inspection));
}finally{await browser?.close();child.kill();}
