import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const server = spawn(process.execPath, ['src/server.mjs'], { env: { ...process.env, LIUCANG_DB: ':memory:', LIUCANG_PORT: '0' }, windowsHide: true });
server.stderr.on('data', data => process.stderr.write(data));
let browser;
try {
  const base = await new Promise((resolve, reject) => {
    server.once('exit', () => reject(new Error('Server exited')));
    server.stdout.on('data', data => { const match = String(data).match(/http:\/\/127.0.0.1:\d+/); if (match) resolve(match[0]); });
  });
  browser = await chromium.launch({ executablePath: process.env.LIUCANG_BROWSER || undefined, headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar,FluentOverlayScrollbar'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const settings = async()=>{const panel=page.locator('.home-settings');await panel.waitFor({state:'attached'});if(!await panel.evaluate(el=>el.open))await panel.locator('summary').click();};
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await page.locator('.app-masthead').waitFor();

  await page.evaluate(async()=>{
    const post=(url,body)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(async r=>{if(!r.ok)throw new Error(await r.text());return r.json();});
    for(const name of ['floating-home','spring-reader'])await post('/api/plugins',await (await fetch('/examples/'+name+'.json')).json());
    await fetch('/api/plugins/catalog/liucang-essays',{method:'POST'});
    await post('/api/items',{title:'阅读器测试',type:'liucang-essays/essay',body:'第一段：生活、阅读与思考。'.repeat(200),status:'done'});
  });
  await page.reload();await page.locator('#main [data-extension-select]').waitFor({state:'attached'});
  assert.equal(await page.locator('#main [data-extension-canvas] svg').count(),0,'not auto selected');
  const original=await page.evaluate(async()=> (await fetch('/api/items')).json());
  await settings();await page.locator('#main [data-extension-select]').selectOption('floating-home/view');await page.getByRole('button',{name:'应用选择',exact:true}).click();
  await page.locator('#main [data-extension-canvas] svg').waitFor();
  assert.equal(await page.locator('#main [data-extension-fallback]').isVisible(),false);
  await page.waitForTimeout(1000);
  console.log('home stats',await page.locator('#main [data-extension-target]').evaluate(el=>el.presentationStats()));
  await page.evaluate(()=>{const spacer=document.createElement('div');spacer.id='audit-spacer';spacer.style.height='2000px';document.querySelector('#main').append(spacer);scrollTo(0,document.documentElement.scrollHeight);});
  await page.waitForTimeout(200);const offscreen=await page.locator('#main [data-extension-target]').evaluate(el=>el.presentationStats().frames);await page.waitForTimeout(350);
  assert.equal(await page.locator('#main [data-extension-target]').evaluate(el=>el.presentationStats().frames),offscreen,'offscreen stops frames');
  await page.evaluate(()=>{document.querySelector('#audit-spacer').remove();scrollTo(0,0);});await page.waitForTimeout(200);
  await settings();await page.getByRole('button',{name:'暂停动效',exact:true}).click();await page.waitForTimeout(250);
  const paused=await page.locator('#main [data-extension-target]').evaluate(el=>el.presentationStats().frames);await page.waitForTimeout(450);
  assert.equal(await page.locator('#main [data-extension-target]').evaluate(el=>el.presentationStats().frames),paused,'paused frames stop');
  await page.screenshot({path:tmpdir()+'/liucang-extension-home.png',fullPage:true});
  await page.locator('#main [data-extension-canvas] [role="button"]').first().click();await page.locator('#dialog[open]').waitFor();
  await page.locator('#dialog .item-commands summary').click();await page.getByRole('button',{name:'扩展阅读',exact:true}).click();
  await page.locator('#dialog [data-extension-target="reader"] [data-extension-select]').selectOption('spring-reader/view');
  await page.locator('#dialog').getByRole('button',{name:'应用选择',exact:true}).click();
  await page.locator('#dialog [data-extension-canvas] svg').waitFor();
  await page.locator('#dialog').getByRole('button',{name:'下一页',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#dialog [data-extension-canvas]').textContent.includes('2 /'));
  await page.waitForTimeout(700);const settled=await page.locator('#dialog [data-extension-target]').evaluate(el=>el.presentationStats());console.log('reader stats',settled);
  await page.locator('#dialog').screenshot({path:tmpdir()+'/liucang-extension-reader.png'});
  await page.locator('#dialog').getByRole('button',{name:'恢复内置',exact:true}).click();
  await page.locator('#dialog [data-extension-fallback]').waitFor();assert.match(await page.locator('#dialog [data-extension-fallback]').innerText(),/第一段/);
  await page.getByRole('button',{name:'关闭',exact:true}).click();assert.equal(await page.locator('#dialog iframe').count(),0);
  // External disabling is detected by the periodic account-local capability recheck.
  await page.evaluate(async()=>{const plan=await(await fetch('/api/plugins/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pluginId:'floating-home',enabled:false})})).json();const r=await fetch('/api/plugins/floating-home',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:false,revision:plan.revision})});if(!r.ok)throw new Error(await r.text());});
  await page.locator('#main [data-extension-fallback]').waitFor({state:'visible',timeout:6000});
  assert.match(await page.locator('#main [data-extension-status]').innerText(),/已恢复内置/);
  await settings();await page.getByRole('button',{name:'恢复内置',exact:true}).click();
  // Network and same-origin access are denied inside the compute sandbox.
  const probe=await page.evaluate(async()=>{
    const spec=await(await fetch('/examples/floating-home.json')).json();spec.id='sandbox-probe';spec.name='隔离验证';spec.contributes[0].code=`let access='blocked';try{await fetch('/api/items');access='leaked';}catch{};return {nodes:[{kind:'text',x:20,y:80,text:access+' / '+typeof document+' / '+typeof Worker}],animate:false};`;
    const r=await fetch('/api/plugins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)});if(!r.ok)throw new Error(await r.text());return spec;
  });
  await page.reload();await settings();await page.locator('#main [data-extension-select]').selectOption('sandbox-probe/view');await page.getByRole('button',{name:'应用选择',exact:true}).click();
  await page.locator('#main [data-extension-canvas] svg').waitFor();assert.match(await page.locator('#main [data-extension-canvas]').innerText(),/blocked \/ undefined \/ undefined/);
  // A runaway script is killed by the independent watchdog and does not block app UI.
  await page.evaluate(async()=>{const spec=await(await fetch('/examples/floating-home.json')).json();spec.id='runaway-probe';spec.contributes[0].code='while(true){}';const r=await fetch('/api/plugins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)});if(!r.ok)throw new Error(await r.text());});
  await page.reload();await settings();await page.locator('#main [data-extension-select]').selectOption('runaway-probe/view');await page.getByRole('button',{name:'应用选择',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-extension-status]').textContent.includes('已恢复内置'),{},{timeout:7000});
  assert.equal(await page.locator('#main [data-extension-fallback]').isVisible(),true);assert.equal(await page.locator('#main [data-extension-target] iframe').count(),0);
  await settings();await page.getByRole('button',{name:'恢复内置',exact:true}).click();
  await page.evaluate(async()=>{for(const [id,code] of [['invalid-frame','return {nodes:[{kind:"foreignObject"}]};'],['reduced-motion-probe',null]]){const spec=await(await fetch('/examples/floating-home.json')).json();spec.id=id;if(code)spec.contributes[0].code=code;const r=await fetch('/api/plugins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)});if(!r.ok)throw new Error(await r.text());}});
  await page.reload();await settings();await page.locator('#main [data-extension-select]').selectOption('invalid-frame/view');await page.getByRole('button',{name:'应用选择',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-extension-status]').textContent.includes('已恢复内置'));
  assert.equal(await page.locator('#main [data-extension-target] iframe').count(),0);
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});
  await settings();await page.locator('#main [data-extension-select]').selectOption('reduced-motion-probe/view');await page.getByRole('button',{name:'应用选择',exact:true}).click();await page.locator('#main [data-extension-canvas] svg').waitFor();await page.waitForTimeout(200);const reduced=await page.locator('#main [data-extension-target]').evaluate(el=>el.presentationStats().frames);await page.waitForTimeout(350);assert.equal(await page.locator('#main [data-extension-target]').evaluate(el=>el.presentationStats().frames),reduced,'reduced motion does not animate');await page.screenshot({path:tmpdir()+'/liucang-extension-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  const isolated=await browser.newContext();const other=await isolated.newPage();await other.goto(base);await other.locator('.app-masthead').waitFor();
  assert.equal(await other.evaluate(async()=> (await fetch('/api/presentation/prepare?target=home')).status),409);
  assert.deepEqual(await other.evaluate(async()=> (await(await fetch('/api/preferences')).json()).presentationPreferences),{});await isolated.close();
  assert.deepEqual(await page.evaluate(async()=> (await fetch('/api/items')).json()),original);
  await page.goto(base+'/docs');await page.getByText('交互展示扩展（已实现）',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: explicit selection, animation/pause, item navigation, spring reader, restore, lifecycle cleanup, revocation, network denial, runaway termination, mobile/reduced-motion, account isolation, original data and docs');
}finally{await browser?.close();server.kill();}
