import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','src/server.mjs'],{cwd:root,env:{...process.env,LIUCANG_DB:':memory:',LIUCANG_PORT:'0'},windowsHide:true});
let errors='';child.stderr.on('data',data=>errors+=data);
const closed=once(child,'close');
let browser;
try {
 const base=await new Promise((resolve,reject)=>{let output='';child.stdout.on('data',data=>{output+=data;const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(match)resolve(match[0]);});child.once('exit',()=>reject(new Error(errors)));});
 browser=await chromium.launch({executablePath:process.env.LIUCANG_BROWSER || undefined,headless:true});
 const page=await browser.newPage({viewport:{width:1365,height:1000}});
 const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
 await page.route('**/room-placement.js',route=>route.abort());
 await page.goto(base);await page.locator('.app-masthead').waitFor();
 assert.deepEqual(await page.locator('.masthead-nav button:visible').allTextContents(),['全部收藏','随笔与写作','好友分享','收藏导出']);
 await page.evaluate(async()=>{const response=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'register',handle:'tools-browser',password:'test-tools-password'})});if(!response.ok)throw new Error(await response.text());});
 await page.reload();await page.locator('.masthead-tools [data-page="plugins"]').click();
 assert.equal(await page.locator('#search').count(),0);
 const search=page.locator('#plugin-search');
 const useIndex=page.locator('.hub-index');
 await useIndex.locator('input[value="写作与研究"]').check();
 assert.equal(await page.locator('.hub-group').count(),1);
 assert.match(await page.locator('.hub-group h2').innerText(),/写作与研究/);
 await search.fill('liucang-books');
 assert.equal(await page.locator('.hub-card').count(),0);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await useIndex.locator('select').inputValue(),'写作与研究');
 await useIndex.locator('select').selectOption('收藏与资料');
 assert.equal(await page.locator('.hub-card[data-plugin-id="liucang-books"]').count(),1);
 await page.setViewportSize({width:1365,height:1000});
 assert.equal(await useIndex.locator('input[value="收藏与资料"]').isChecked(),true);
 await useIndex.locator('input[value=""]').check();
 await search.fill('不存在的插件');
 assert.equal(await page.getByRole('heading',{name:'没有匹配的插件'}).count(),1);
 assert.equal(await search.evaluate(el=>el===document.activeElement),true);
 await page.getByRole('button',{name:'清除搜索'}).click();
 await page.screenshot({path:tmpdir()+'/liucang-hub-desktop.png'});
 await search.fill('liucang-books');
 const book=page.locator('.hub-card[data-plugin-id="liucang-books"]');
 assert.equal(await page.locator('.hub-card').count(),1);
 await book.getByRole('button',{name:'安装',exact:true}).click();
 await page.getByRole('checkbox',{name:'同时安装配套可选工具'}).uncheck();
 await page.locator('form[data-form="install-package"] button[type="submit"]').click();
 await page.waitForFunction(()=>!document.querySelector('#dialog').open);
 const packages=await page.evaluate(async()=> (await (await fetch('/api/plugins')).json()).plugins);
 assert.deepEqual(packages.map(p=>p.id),['liucang-books']);
 await book.getByRole('button',{name:'查看收藏'}).click();
 assert.equal(await page.locator('#main').getAttribute('data-page'),'library');
 assert.equal(await page.locator('.page-heading h1').innerText(),'书籍');
 await page.goBack();
 await book.locator('summary').click();
 await book.getByRole('button',{name:'停用',exact:true}).click();
 await page.getByRole('button',{name:'确认停用'}).click();
 await book.getByRole('button',{name:'启用',exact:true}).click();
 await book.getByRole('button',{name:'查看收藏'}).waitFor();
 await page.locator('.hub-tab[data-value="discover"]').click();
 assert.equal(await book.count(),0);
 await page.locator('.hub-dev > summary').click();
 await page.locator('[data-action="tool-example"]').click();
 await page.locator('form[data-form="plugin"] button[type="submit"]').click();
 await page.waitForFunction(()=>!document.querySelector('#dialog').open);
 await page.locator('[data-action="run-tool"]').click();
 await page.locator('textarea[name="input"]').fill('First   \n\n\nSecond');
 await page.getByRole('button',{name:'运行并预览'}).click();
 await page.locator('[data-tool-result]').waitFor({state:'visible'});
 assert.equal(await page.locator('textarea[name="output"]').inputValue(),'First\n\nSecond');
 await page.screenshot({path:tmpdir()+'/liucang-tools-desktop.png'});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:tmpdir()+'/liucang-tools-mobile.png'});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
 assert.equal(overflow,false);
 await page.locator('#dialog [data-action="close"]').click();

 const timed = {manifestVersion:2,id:'preview-test',name:'预览测试',version:'1.0.0',contributes:[{contract:'utility.script@1',id:'run',name:'输出测试',code:'await new Promise(resolve => setTimeout(resolve, 800)); return "<img src=x onerror=alert(1)>";'}]};
 await page.evaluate(async spec=>{const r=await fetch('/api/plugins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)});if(!r.ok)throw new Error(await r.text());},timed);
 await page.reload();
 await page.getByRole('button',{name:'更多导航'}).click();
 await page.locator('#sidebar [data-page="plugins"]').click();
 assert.equal(await page.locator('.masthead-tools [data-page="plugins"]').isVisible(),false);
 await page.screenshot({path:tmpdir()+'/liucang-hub-mobile.png'});
 await page.locator('.hub-dev > summary').click();
 const devBox=await page.locator('.hub-dev > .fold-content').boundingBox();
 assert.ok(devBox.x>=0 && devBox.x+devBox.width<=390);
 await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.locator('[data-action="run-tool"][data-key="preview-test/run"]').click();
 await page.getByRole('button',{name:'运行并预览'}).click();await page.locator('[data-tool-result]').waitFor({state:'visible'});
 assert.equal(await page.locator('[data-tool-result] img').count(),0);
 assert.equal(await page.locator('textarea[name="output"]').inputValue(),'<img src=x onerror=alert(1)>');
 await page.getByRole('button',{name:'运行并预览'}).click();
 await page.locator('iframe').waitFor({state:'attached'});
 await page.evaluate(async()=>{await fetch('/api/plugins/preview-test',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:false})});});
 await page.locator('form[data-form="script-tool"] .form-error').waitFor({state:'visible'});
 assert.match(await page.locator('.form-error:visible').innerText(),/停用/);
 assert.equal(await page.locator('[data-tool-result]').isVisible(),false);
 await page.locator('#dialog [data-action="close"]').click();
 await page.locator('[data-action="run-tool"][data-key="my-text-cleanup/paragraphs"]').click();
 await page.evaluate(async()=>{
   const plugin=(await (await fetch('/api/plugins')).json()).plugins.find(entry=>entry.id==='my-text-cleanup');
   const {enabled,revision,...draft}=plugin;draft.contributes[0].code='return "changed";';
   const response=await fetch('/api/plugins/my-text-cleanup',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({draft,revision})});
   if(!response.ok)throw new Error(await response.text());
 });
 await page.getByRole('button',{name:'运行并预览'}).click();
 await page.locator('form[data-form="script-tool"] .form-error').waitFor({state:'visible'});
 assert.match(await page.locator('.form-error:visible').innerText(),/已更新/);
 assert.equal(await page.locator('iframe').count(),0);
 await page.locator('#dialog [data-action="close"]').click();
 const scenarios = [
 ['JSON','return {length:input.length};','abc',true,'"length": 3'],
 ['unsafe output','return "<img src=x onerror=alert(1)>";','',true,'<img'],
 ['network',`await fetch('${base}/api/items', {credentials:'include'}); return 'leaked';`,'',false,''],
 ['module import',`await import('${base}/app.js'); return 'leaked';`,'',false,''],
 ['external network',`await fetch('https://example.com/'); return 'leaked';`,'',false,''],
 ['importScripts',`importScripts('${base}/app.js'); return 'leaked';`,'',false,''],
 ['cookies','return document.cookie;','',false,''],
 ['storage','await indexedDB.open("test"); return "opened";','',false,''],
 ['nested worker','new Worker("blob:test"); return "started";','',false,''],
 ['exception','throw new Error("expected failure");','',false,'expected failure'],
 ['oversize','return "x".repeat(200001);','',false,'20'],
 ['loop','while(true) {}','',false,''],
 ];
 const outcomes=[];
 for(const [name,code,input,ok,contains] of scenarios){
 const result=await page.evaluate(async ({code,input})=>{const {runIsolatedTool}=await import('/tool-runtime.js');try{return {ok:true,value:await runIsolatedTool({code},input)};}catch(error){return {ok:false,value:error.message}}},{code,input});
 assert.equal(result.ok,ok,name+': '+JSON.stringify(result));if(contains)assert.ok(result.value.includes(contains),name);
 outcomes.push({name,...result});
 }
 const cancel=await page.evaluate(async()=>{const {runIsolatedTool}=await import('/tool-runtime.js');const controller=new AbortController();const task=runIsolatedTool({code:'while(true){}'},'',controller.signal);setTimeout(()=>controller.abort(),200);try{await task;return 'bad'}catch(error){return error.name}});
 assert.equal(cancel,'AbortError');
 assert.equal(await page.locator('iframe').count(),0);
 assert.equal((await page.evaluate(async()=> (await (await fetch('/api/items')).json()).items)).length,0);
 assert.deepEqual(pageErrors,[]);
 assert.deepEqual(await page.locator('.masthead-nav button:visible').allTextContents(),['全部收藏','随笔与写作','好友分享','收藏导出']);
 await page.locator('.masthead-nav [data-page=people]').click();
 await page.getByRole('heading',{name:'好友分享',exact:true}).waitFor();
 for (const [key,heading] of [['settings','外观与阅读'],['api','数据与 API']]) {
   await page.getByRole('button',{name:'更多导航'}).click();
   await page.locator('#sidebar [data-page="'+key+'"]').click();
   await page.getByRole('heading',{name:heading,exact:true}).waitFor();
   assert.equal(await page.locator('#search').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.reload();
   await page.getByRole('heading',{name:heading,exact:true}).waitFor();
 }
 const shelfNav=page.locator('.masthead-nav [data-page=library]');
 await shelfNav.click();
 await page.locator('.shelf .tabs').getByRole('button',{name:'电影',exact:true}).waitFor();
 await page.locator('.shelf .tabs').getByRole('button',{name:'论文博客',exact:true}).click();
 await page.locator('.hub-card[data-plugin-id=liucang-articles] [data-action=install-official]').click();
 const packageForm=page.locator('form[data-form=install-package]');
 await packageForm.locator('button[type=submit]').click();
 await page.locator('.hub-card[data-plugin-id=liucang-articles]').getByRole('button',{name:'查看收藏'}).click();
 await page.getByRole('heading',{name:'论文博客',exact:true}).waitFor();
 await page.getByRole('button',{name:'检索与收录'}).click();
 await page.getByRole('button',{name:'检索学术资料'}).waitFor();
 await page.getByRole('button',{name:'返回收藏列表'}).click();
 assert.equal(await page.locator('.shelf .tab.selected').innerText(),'论文博客');
 const article=await page.request.post(base+'/api/items',{data:{title:'测试论文标题',type:'liucang-articles/article',body:'一段阅读笔记'}});
 assert.ok(article.ok());
 await page.reload();
 await page.locator('.shelf .tabs').getByRole('button',{name:'论文博客',exact:true}).click();
 await page.locator('#cards').getByText('测试论文标题',{exact:true}).first().waitFor();
 await page.locator('.masthead-nav [data-page=bookExport]').click();
 await page.locator('[data-action=enable-book-export]').click();
 const exportScope=page.locator('select[name=exportScope]');
 await exportScope.waitFor();
 assert.equal(await exportScope.inputValue(),'type:liucang-articles/article');
 assert.deepEqual(pageErrors,[]);
 await page.goto(base+'/docs');await page.getByRole('heading',{name:'开发者文档',exact:true}).waitFor();
 assert.ok(await page.getByText('发现插件与已安装',{exact:true}).isVisible());
 assert.ok(await page.getByText('离线工具的输入与输出',{exact:true}).isVisible());
 console.log(JSON.stringify({ui:'passed',mobile:'passed',isolation:outcomes,cancel,pageErrors,screenshots:['liucang-tools-desktop.png','liucang-tools-mobile.png']},null,2));
} finally {await browser?.close();child.kill();await closed;}
