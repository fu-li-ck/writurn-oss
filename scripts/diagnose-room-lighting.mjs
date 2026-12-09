import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {tmpdir} from 'node:os';const {chromium}=await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});child.stderr.on('data',d=>process.stderr.write(d));let browser;
try{
const base=await new Promise((resolve,reject)=>{child.once('exit',()=>reject(new Error('failed')));child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127.0.0.1:\d+/);if(m)resolve(m[0]);});});
browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1440,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.locator('.app-masthead').waitFor();
await page.evaluate(async()=>{for(const id of ['liucang-room','liucang-books','liucang-films','liucang-music','liucang-essays']){const r=await fetch('/api/plugins/catalog/'+id,{method:'POST'});if(!r.ok)throw new Error(await r.text());}
for(const [i,title] of ['看不见的城市','日常生活的实践','漫长的告别','步履不停','花样年华','Kind of Blue','散步以后'].entries()){const canvas=document.createElement('canvas');canvas.width=200;canvas.height=280;const ctx=canvas.getContext('2d');ctx.fillStyle=['#b75b42','#d4c29b','#325d61','#a78970','#744239','#1c3448','#ccbfa9'][i];ctx.fillRect(0,0,200,280);ctx.fillStyle='#f8ead2';ctx.font='17px serif';ctx.fillText(title,12,70);ctx.fillRect(15,100,170,2);ctx.font='11px sans-serif';ctx.fillText('A PERSONAL COLLECTION',15,230);const r=await fetch('/api/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,type:i<3?'liucang-books/book':i<5?'liucang-films/film':i<6?'liucang-music/music':'liucang-essays/essay',status:i===0||i===3?'active':'done',tags:i===0||i===3?['城市']:[],body:'PRIVATE NOTE NOT FOR EXPORT',image:canvas.toDataURL('image/png')})});if(!r.ok)throw new Error(await r.text());}});

const started=Date.now();await page.goto(base+'/room');await page.locator('.room-webgl').waitFor({timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(e=>e.room3DStats?.()?.revision>0&&e.room3DStats?.()?.materialsReady&&e.room3DStats?.()?.modelsReady&&e.room3DStats?.()?.surfacesReady));const firstMs=Date.now()-started;


const canvas=page.locator('.room-webgl');
await page.evaluate(async()=>{
 const T=await import('/vendor/three/three.module.js'),old=T.Scene.prototype.onBeforeRender;
 T.Scene.prototype.onBeforeRender=function(renderer,scene,camera,...args){window.roomLightingProbe={renderer,scene,camera};return old.call(this,renderer,scene,camera,...args);};
 document.querySelector('[data-room-action="zoom"]').click();T.Scene.prototype.onBeforeRender=old;
 const p=window.roomLightingProbe;p.ceiling=p.scene.getObjectByName('interior-ceiling').material;p.ao=p.ceiling.aoMap;p.map=p.ceiling.map;
 p.scene.traverse(o=>{if(o.isSpotLight&&o.intensity===45)p.sky=o;});
});
for(const variant of ['baseline','no-ao','no-map','no-window-shadow','no-window-light']){
 const profile=await page.evaluate(variant=>{
  const p=window.roomLightingProbe;p.ceiling.aoMap=variant==='no-ao'?null:p.ao;p.ceiling.map=variant==='no-map'?null:p.map;p.ceiling.needsUpdate=true;
  if(p.sky){p.sky.castShadow=variant!=='no-window-shadow';p.sky.intensity=variant==='no-window-light'?0:45;}p.renderer.shadowMap.needsUpdate=true;p.renderer.render(p.scene,p.camera);
  const c=document.createElement('canvas'),src=p.renderer.domElement;c.width=src.width;c.height=src.height;const ctx=c.getContext('2d');ctx.drawImage(src,0,0);
  return Array.from({length:18},(_,i)=>{const d=ctx.getImageData(Math.floor(c.width*.35),Math.floor(c.height*(.01+i*.007)),1,1).data;return [...d].slice(0,3);});
 },variant);
 await canvas.screenshot({path:tmpdir()+'/liucang-light-'+variant+'.png'});console.log(variant,JSON.stringify(profile));
}
assert.deepEqual(errors,[]);
}finally{await browser?.close();child.kill();}
