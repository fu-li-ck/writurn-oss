import {cp,mkdir,readFile,writeFile,rename,stat,readdir,realpath} from 'node:fs/promises';
import {existsSync,createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire,isBuiltin} from 'node:module';
import {dirname,join,resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {DatabaseSync,backup} from 'node:sqlite';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2);
const option=(key,fallback)=>{const at=args.indexOf(key);return at<0?fallback:args[at+1];};
const output=resolve(option('--output',join(root,'dist','回写-Windows-x64-20261130'))),runtime=resolve(option('--runtime',join(process.env.TEMP,'huiwrite-desktop-runtime','electron-v45.5.0-win32-x64.zip')));
const includeData=args.includes('--include-data'),sourceData=resolve(option('--data',join(root,'data','collections.sqlite')));
if(process.platform!=='win32')throw Error('Windows 版本请在 Windows 构建');
if(existsSync(output)||existsSync(output+'.zip'))throw Error('输出已存在，请选择新的 --output，避免覆盖已有应用或数据');
const hashFile=async file=>{const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');};
if(await hashFile(runtime)!=='20155c8b8aa5b1f575f3757bdf21490e0bac2f19a65a26ce9ba99bcf9f2c69bd')throw Error('Electron 运行时 SHA256 不匹配');
await mkdir(output,{recursive:true});
const run=(file,params)=>{const r=spawnSync(file,params,{cwd:root,windowsHide:true,encoding:'utf8'});if(r.status!==0)throw Error(r.stderr||r.stdout||file+' failed');};
run('tar',['-xf',runtime,'-C',output]);
await rename(join(output,'electron.exe'),join(output,'回写.exe'));
run('powershell',['-NoProfile','-File',join(root,'scripts','set-windows-icon.ps1'),'-Executable',join(output,'回写.exe'),'-Icon',join(root,'public','assets','huiwrite.ico')]);
const app=join(output,'resources','app');await mkdir(app,{recursive:true});
for(const folder of ['src','public','plugins','examples','extensions','assets','desktop'])await cp(join(root,folder),join(app,folder),{recursive:true});
const spec=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
await writeFile(join(app,'package.json'),JSON.stringify({...spec,name:'huiwrite-desktop',productName:'回写 Writurn',main:'desktop/main.cjs'},null,2));
// Materialize package dependencies instead of shipping pnpm junctions that break on another PC.
async function copyPackage(name,from,target,ancestors=new Map()){
  const require=createRequire(join(from,'package.json'));
  const directory=(require.resolve.paths(name+'/package.json')||[]).map(path=>join(path,name)).find(path=>existsSync(join(path,'package.json')));
  if(!directory){if(isBuiltin(name))return;throw Error('缺少依赖 '+name);}
  const actual=await realpath(directory),pkg=JSON.parse(await readFile(join(actual,'package.json'),'utf8'));
  if(ancestors.get(name)===pkg.version)return;
  const destination=join(target,'node_modules',name);if(existsSync(destination))return;
  await cp(actual,destination,{recursive:true,dereference:true,filter:path=>path===actual||!path.slice(actual.length+1).split(/[\\/]/).includes('node_modules')});
  const next=new Map(ancestors);next.set(name,pkg.version);
  for(const dep of Object.keys(pkg.dependencies||{}))await copyPackage(dep,actual,destination,next);
  for(const dep of Object.keys(pkg.optionalDependencies||{})){
    try{await copyPackage(dep,actual,destination,next);}catch(error){if(!error.message.startsWith('缺少依赖 '))throw error;}
  }
}
for(const name of Object.keys(spec.dependencies))await copyPackage(name,root,app);
await mkdir(join(output,'data'),{recursive:true});
let migration={included:false};
if(includeData){
  const source=new DatabaseSync(sourceData,{readOnly:true});let destination;
  try{
    source.exec('BEGIN');const tables=source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row=>row.name);
    const counts=Object.fromEntries(tables.map(table=>[table,source.prepare('SELECT count(*) AS n FROM "'+table.replaceAll('"','""')+'"').get().n]));
    const database=join(output,'data','collections.sqlite');await backup(source,database);destination=new DatabaseSync(database);
    for(const [table,n] of Object.entries(counts))if(destination.prepare('SELECT count(*) AS n FROM "'+table.replaceAll('"','""')+'"').get().n!==n)throw Error('数据迁移数量不一致：'+table);
    if(destination.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||destination.prepare('PRAGMA foreign_key_check').all().length)throw Error('数据完整性检查失败');
    const primary=destination.prepare('SELECT u.id,count(i.id) AS n FROM users u LEFT JOIN items i ON i.owner=u.id AND i.demo=0 GROUP BY u.id ORDER BY n DESC,u.id LIMIT 1').get();
    destination.prepare('DELETE FROM sessions').run();destination.prepare('UPDATE cloud_auto SET active=0').run();
    migration={included:true,created:new Date().toISOString(),primaryOwner:primary?.id,counts,sourceDatabase:basename(sourceData),notes:['原电脑数据库未修改','会话不复制；首次启动进入收藏数量最多的迁移账户','自动网盘同步在副本中暂停，可自行配置后启用']};
    destination.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  }finally{destination?.close();source.exec('COMMIT');source.close();}
  if(existsSync(sourceData+'.sync-key'))await cp(sourceData+'.sync-key',join(output,'data','collections.sqlite.sync-key'));
  await writeFile(join(output,'migration.json'),JSON.stringify(migration,null,2));
}
const instructions=`回写 Writurn · Windows 10／11 64 位免安装版\r\n\r\n1. 将整个压缩包解压到自己的电脑，例如桌面的“回写”文件夹。\r\n2. 双击“回写.exe”，无需安装 Node.js。不要在压缩包内部直接运行。\r\n3. ${includeData?'首次启动会进入你迁移的主要收藏账户，收藏、文稿、自动草稿、图片和插件设置已经带入。其他账户仍可用原用户名和密码登录。':'新版本从空白体验空间开始，可以创建自己的账户。'}\r\n4. 新文字保存在程序旁的 data 文件夹；窗口关闭后本地服务也会退出。\r\n5. 备份或再次迁移前先退出回写，再复制整个文件夹，至少保留完整 data 文件夹。请勿只复制 exe。\r\n6. 两台电脑的本地副本各自独立，不会自动互相更新；需要同步时在插件中心按需设置。\r\n7. 原网页版浏览器里的主题、字号、临时布局等本机缓存不迁移；已保存到数据库的草稿和设置保留。\r\n8. 阅读、写作和已有材料可离线使用，联网检索、外部图片和 Agent 等仍需网络及自己的服务。\r\n\r\n这是尚未进行代码签名的个人便携版本。${includeData?'此包包含你的私人收藏与文稿，请仅拷贝到自己的设备。':''}\r\n`;
await writeFile(join(output,'先读我.txt'),'\ufeff'+instructions);
await writeFile(join(output,'构建信息.json'),JSON.stringify({application:'回写 Writurn',version:spec.version,electron:'45.5.0',platform:'win32-x64',built:new Date().toISOString(),dataIncluded:includeData},null,2));
run('tar',['-a','-cf',output+'.zip','-C',dirname(output),basename(output)]);
console.log(JSON.stringify({folder:output,archive:output+'.zip',bytes:(await stat(output+'.zip')).size,migration:includeData?migration.counts:undefined}));
