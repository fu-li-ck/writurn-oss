const {app,BrowserWindow,Menu,dialog,shell,utilityProcess,session}=require('electron');
const {join,dirname}=require('node:path');
const {mkdirSync,readFileSync,writeFileSync,existsSync,appendFileSync}=require('node:fs');
const {randomBytes,createHash}=require('node:crypto');
const {hostname,userInfo}=require('node:os');
const base=process.env.HUIWRITE_PORTABLE_DIR||dirname(process.execPath),data=join(base,'data'),profile=join(base,'profile');
mkdirSync(data,{recursive:true});mkdirSync(profile,{recursive:true});mkdirSync(join(profile,'browser'),{recursive:true});
app.setName('回写 Writurn');app.setAppUserModelId('cn.huiwrite.desktop');app.setPath('userData',profile);app.setPath('sessionData',join(profile,'browser'));
let backend,origin,mainWindow,quitting=false;
const windowChrome=readFileSync(join(__dirname,'window-chrome.css'),'utf8');
function external(value){try{const u=new URL(value);if(['https:','http:'].includes(u.protocol))void shell.openExternal(u.href);}catch{}}
function secureWindow(url,main=false){
  const win=new BrowserWindow({width:1320,height:900,minWidth:360,minHeight:500,title:'回写 Writurn',show:true,backgroundColor:'#f6f5f0',titleBarStyle:'hidden',titleBarOverlay:{color:'#f6f5f0',symbolColor:'#292b27',height:36},autoHideMenuBar:true,icon:join(__dirname,'../public/assets/huiwrite-icon-512.png'),webPreferences:{preload:join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,spellcheck:false}});
  win.setMenuBarVisibility(false);
  win.webContents.on('dom-ready',()=>{void win.webContents.insertCSS(windowChrome).catch(()=>{});});
  win.webContents.on('ipc-message',(_event,channel,colors)=>{
    if(channel!=='huiwrite:window-colors'||!colors||!/^#[0-9a-f]{6}$/i.test(colors.color)||!/^#[0-9a-f]{6}$/i.test(colors.symbolColor))return;
    win.setTitleBarOverlay({color:colors.color,symbolColor:colors.symbolColor});
  });
  win.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith(origin+'/'))secureWindow(url);else external(url);return {action:'deny'};});
  win.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==origin){event.preventDefault();external(url);}});
  win.webContents.on('will-prevent-unload',event=>{if(dialog.showMessageBoxSync(win,{type:'question',buttons:['继续编辑','仍然离开'],defaultId:0,cancelId:0,title:'还有未保存的内容',message:'当前文字或编排尚未保存。仍然离开当前页面吗？'})===1)event.preventDefault();});
  win.webContents.on('did-fail-load',(_event,code,message,_url,isMainFrame)=>{if(isMainFrame&&code!==-3)dialog.showErrorBox('页面未能打开',message);});
  void win.loadURL(url).catch(()=>{});if(main){mainWindow=win;win.on('closed',()=>{if(mainWindow===win)mainWindow=undefined;});}return win;
}
function desk(navigate=false){if(!origin)return;const existing=mainWindow&&!mainWindow.isDestroyed(),win=existing?mainWindow:secureWindow(origin+'/writing',true);if(navigate&&existing)void win.loadURL(origin+'/writing').catch(()=>{});if(win.isMinimized())win.restore();win.show();win.focus();return win;}
function menu(){Menu.setApplicationMenu(Menu.buildFromTemplate([
  {label:'回写',submenu:[{label:'我的书桌',click:()=>desk(true)},{label:'打开数据文件夹',click:()=>shell.openPath(data)},{type:'separator'},{role:'quit',label:'退出回写'}]},
  {label:'编辑',submenu:[{role:'undo',label:'撤销'},{role:'redo',label:'重做'},{type:'separator'},{role:'cut',label:'剪切'},{role:'copy',label:'复制'},{role:'paste',label:'粘贴'},{role:'selectAll',label:'全选'}]},
  {label:'查看',submenu:[{role:'reload',label:'重新加载'},{role:'resetZoom',label:'实际大小'},{role:'zoomIn',label:'放大'},{role:'zoomOut',label:'缩小'},{type:'separator'},{role:'togglefullscreen',label:'全屏'}]},
  {label:'帮助',submenu:[{label:'使用与开发者文档',click:()=>secureWindow(origin+'/docs')},{label:'关于回写 Writurn',click:()=>dialog.showMessageBox(desk(),{title:'回写 Writurn',message:'回写 Writurn · 收藏与写作',detail:'Windows 免安装版\n文稿与收藏保存在本应用旁的 data 文件夹。迁移或备份前请退出应用，并保留整个 data 文件夹。'})}]}
]));for(const win of BrowserWindow.getAllWindows())win.setMenuBarVisibility(false);}
async function initialSession(browserSession){
  const flag=join(profile,'migration-opened.json'),migration=join(base,'migration.json');
  const device=createHash('sha256').update(hostname()+'\n'+userInfo().username).digest('hex');
  if(!existsSync(migration))return;
  try{if(JSON.parse(readFileSync(flag,'utf8')).device===device)return;}catch{}
  const {primaryOwner}=JSON.parse(readFileSync(migration,'utf8'));if(!primaryOwner)return;
  const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(join(data,'collections.sqlite'));
  try{
    if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(primaryOwner))throw Error('迁移账户不存在');
    const key=randomBytes(32).toString('base64url'),expires=new Date(Date.now()+180*86400000).toISOString();
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(key).digest('hex'),primaryOwner,expires);
    await browserSession.cookies.set({url:origin,name:'liucang_session',value:key,httpOnly:true,sameSite:'strict',expirationDate:Date.now()/1000+180*86400});
    await browserSession.cookies.flushStore();writeFileSync(flag,JSON.stringify({opened:new Date().toISOString(),device}));
  }finally{db.close();}
}
if(!app.requestSingleInstanceLock())app.quit();else{
  app.on('second-instance',()=>desk());
  app.whenReady().then(async()=>{
    let port=49731;try{port=JSON.parse(readFileSync(join(profile,'server.json'),'utf8')).port||port;}catch{}
    backend=utilityProcess.fork(join(__dirname,'server.cjs'),[],{cwd:join(__dirname,'..'),env:{...process.env,LIUCANG_DB:join(data,'collections.sqlite'),LIUCANG_HOST:'127.0.0.1',LIUCANG_PORT:String(port),LIUCANG_ALLOWED_HOSTS:'127.0.0.1',LIUCANG_SECURE_COOKIE:'0'},stdio:'pipe',serviceName:'回写本地数据'});
    backend.stderr.on('data',value=>appendFileSync(join(data,'app.log'),value));
    const result=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('本地数据服务启动超时')),45000);backend.once('message',value=>{clearTimeout(timer);value.error?reject(Error(value.error)):resolve(value);});backend.once('exit',code=>{clearTimeout(timer);reject(Error('本地数据服务已退出（'+code+'）'));});});
    origin=result.url;writeFileSync(join(profile,'server.json'),JSON.stringify({port:Number(new URL(origin).port)}));
    await initialSession(session.defaultSession);
    secureWindow(origin+'/writing',true);menu();
    mainWindow.webContents.session.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
    backend.on('exit',()=>{if(!quitting){dialog.showErrorBox('本地数据服务已停止','请关闭回写后重新打开。已有保存的数据保留。');app.quit();}});
  }).catch(error=>{dialog.showErrorBox('回写未能启动',error.message+'\n请确认整个应用已解压到可以写入的普通文件夹。');app.quit();});
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',()=>{quitting=true;});
  app.on('will-quit',()=>backend?.kill());
}
