import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';

test('desktop restores a closed writing window while its help window remains open',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'huiwrite-window-test-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const windows=[],app=Object.assign(new EventEmitter(),{setName(){},setAppUserModelId(){},setPath(){},requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve(),quit(){}});
  const browserSession={setPermissionRequestHandler(){}};
  class Window extends EventEmitter {
    static getAllWindows(){return windows.filter(win=>!win.destroyed);}
    constructor(options){super();this.options=options;this.destroyed=false;this.urls=[];this.styles=[];this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){},insertCSS:async css=>{this.styles.push(css);},session:browserSession});windows.push(this);}
    setMenuBarVisibility(value){this.menuVisible=value;}
    setTitleBarOverlay(value){this.overlay=value;}
    isDestroyed(){return this.destroyed;}
    loadURL(url){assert.equal(this.destroyed,false,'must never load a destroyed window');this.urls.push(url);return Promise.resolve();}
    isMinimized(){assert.equal(this.destroyed,false);return false;}
    show(){assert.equal(this.destroyed,false);}
    focus(){assert.equal(this.destroyed,false);}
    close(){this.destroyed=true;this.emit('closed');}
  }
  let menu,confirmation=0;
  const backend=Object.assign(new EventEmitter(),{stderr:new EventEmitter(),kill(){}});
  const electron={app,BrowserWindow:Window,Menu:{buildFromTemplate:value=>value,setApplicationMenu:value=>menu=value},dialog:{showErrorBox:(_title,error)=>{throw Error(error);},showMessageBoxSync:()=>confirmation,showMessageBox(){}},shell:{},session:{defaultSession:browserSession},utilityProcess:{fork(){setImmediate(()=>backend.emit('message',{url:'http://127.0.0.1:49731'}));return backend;}}};
  const nativeRequire=createRequire(import.meta.url);
  runInNewContext(readFileSync(new URL('../desktop/main.cjs',import.meta.url),'utf8'),{require:name=>name==='electron'?electron:nativeRequire(name),__dirname:resolve('desktop'),process:{env:{HUIWRITE_PORTABLE_DIR:directory},execPath:process.execPath},URL,setTimeout,clearTimeout});
  for(let turn=0;!menu&&turn<10;turn++)await new Promise(resolve=>setImmediate(resolve));
  assert.ok(menu);assert.equal(windows.length,1);
  assert.equal(windows[0].options.titleBarStyle,'hidden');assert.equal(windows[0].options.titleBarOverlay.height,36);assert.equal(windows[0].menuVisible,false);
  windows[0].webContents.emit('dom-ready');assert.ok(windows[0].styles[0].includes('-webkit-app-region: drag'));
  windows[0].webContents.emit('ipc-message',{},'huiwrite:window-colors',{color:'#222222',symbolColor:'#fefefe'});assert.equal(windows[0].overlay.color,'#222222');
  windows[0].webContents.emit('ipc-message',{},'huiwrite:window-colors',{color:'red',symbolColor:'#ffffff'});assert.equal(windows[0].overlay.color,'#222222');
  menu.find(item=>item.label==='帮助').submenu[0].click();assert.equal(windows.length,2);
  windows[0].close();app.emit('second-instance');assert.equal(windows.length,3);
  assert.deepEqual(windows[2].urls,['http://127.0.0.1:49731/writing']);
  windows[2].close();menu[0].submenu[0].click();assert.equal(windows.length,4);
  assert.equal(windows[3].urls.length,1,'restoration should not issue two competing loads');
  let leaving=false;windows[3].webContents.emit('will-prevent-unload',{preventDefault(){leaving=true;}});assert.equal(leaving,false);
  confirmation=1;windows[3].webContents.emit('will-prevent-unload',{preventDefault(){leaving=true;}});assert.equal(leaving,true);
});
