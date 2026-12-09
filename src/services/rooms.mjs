import { check, string } from '../manifest.mjs';
import { emptyRoom, furnitureKinds, roomThemes } from '../../public/room-scene.js';
import { roomFixtures } from '../../public/room-placement.js';
export function createRooms({db,owned,enabled,assets}) {
  db.exec('CREATE TABLE IF NOT EXISTS rooms (owner TEXT PRIMARY KEY REFERENCES users(id), revision INTEGER NOT NULL, scene TEXT NOT NULL)');
  function read(owner) { const row=db.prepare('SELECT revision,scene FROM rooms WHERE owner=?').get(owner);return row?{revision:row.revision,scene:JSON.parse(row.scene)}:{revision:0,scene:emptyRoom()}; }
  function save(owner,body) {
    enabled(owner);const current=read(owner);
    check(Number.isInteger(body.revision) && body.revision===current.revision,'房间已在其他窗口修改，请重新打开后布置',409);
    const input=body.scene;check(input?.version===1 && Object.hasOwn(roomThemes,input.theme),'房间版本或主题无效');
    check(Array.isArray(input.furniture) && input.furniture.length<=12,'最多放置 12 件家具');
    const seen=new Set();
    const furniture=input.furniture.map(f=>{
      check(f && typeof f==='object' && !Array.isArray(f),'家具数据无效');
      check(typeof f.id==='string' && /^[a-z0-9-]{1,48}$/.test(f.id) && !seen.has(f.id),'家具标识无效');seen.add(f.id);
      check(Object.hasOwn(furnitureKinds,f.kind),'家具类型不受支持');
      check(Number.isFinite(f.width) && f.width>=150 && f.width<=400 && Number.isFinite(f.x) && f.x>=20 && f.x+f.width<=1004 && Number.isFinite(f.y) && f.y>=40 && f.y<= (f.kind==='books'?330:410),'家具位置超出房间');
      const max=f.kind==='books'?8:f.kind==='films'?3:4;
      check(Array.isArray(f.items) && f.items.length<=max && new Set(f.items).size===f.items.length,'陈列数量超出家具容量或存在重复');
      for(const id of f.items)check(typeof id==='string' && (owned(owner,id) || current.scene.furniture.some(old=>old.items.includes(id))),'只能陈列自己的收藏',403);
      return {id:f.id,kind:f.kind,x:f.x,y:f.y,width:f.width,items:f.items};
    });
    const scene={version:1,title:string(input.title,60,'房间名',true),subtitle:string(input.subtitle,120,'题记'),theme:input.theme,furniture};
    if(input.fixtures!==undefined){
      check(input.fixtures&&typeof input.fixtures==='object'&&!Array.isArray(input.fixtures),'家具位置数据无效');
      const fixtures={};
      for(const [key,p] of Object.entries(input.fixtures)){
        check(Object.hasOwn(roomFixtures,key)&&p&&typeof p==='object'&&!Array.isArray(p),'基础家具类型不受支持');
        check(Number.isFinite(p.x)&&p.x>=-4.8&&p.x<=4.8&&Number.isFinite(p.z)&&p.z>=-2.4&&p.z<=3.3,'基础家具位置超出房间');
        const y=p.y??roomFixtures[key].y;
        check(Number.isFinite(y)&&(key==='plant'?y>=.04&&y<=2:y===roomFixtures[key].y),'基础家具高度无效');
        fixtures[key]={x:p.x,y,z:p.z};
      }
      scene.fixtures=fixtures;
    }
    if(input.appearance!==undefined){
      const a=input.appearance;check(a && a.version===1,'外观扩展版本不受支持');const appearance={version:1};
      for(const key of ['wall','floor','environment','chair','table','wallNormal','wallRoughness','floorNormal','floorRoughness'])if(a[key]){
        const kind=['chair','table'].includes(key)?'model':'image';check(typeof a[key]==='string'&&/^[a-f0-9-]{36}$/.test(a[key])&&(assets?.has(owner,a[key],kind)||current.scene.appearance?.[key]===a[key]),'只能使用自己导入且类型正确的资源',403);appearance[key]=a[key];
      }
      for(const [key,min,max] of [['wallRepeat',1,8],['floorRepeat',1,8],['environmentOffset',0,.8]])if(a[key]!==undefined){check(Number.isFinite(a[key])&&a[key]>=min&&a[key]<=max,'材质参数超出范围');appearance[key]=a[key];}
      scene.appearance=appearance;
    }
    if(input.decor!==undefined){check(Array.isArray(input.decor)&&input.decor.length<=8,'最多添加 8 件自定义家具');const ids=new Set();scene.decor=input.decor.map(d=>{
      check(d&&typeof d.id==='string'&&/^[a-f0-9-]{36}$/.test(d.id)&&!ids.has(d.id),'自定义家具标识无效');ids.add(d.id);
      check(typeof d.asset==='string'&&/^[a-f0-9-]{36}$/.test(d.asset)&&(assets?.has(owner,d.asset,'model')||current.scene.decor?.some(old=>old.id===d.id&&old.asset===d.asset)),'只能使用自己的家具模型',403);
      const result={id:d.id,asset:d.asset};for(const [key,min,max] of [['x',-4,4],['z',-1.8,2],['width',.2,2.5],['rotation',-180,180]]){check(Number.isFinite(d[key])&&d[key]>=min&&d[key]<=max,'自定义家具位置或尺寸无效');result[key]=d[key];}return result;
    });}
    const result=db.prepare('INSERT INTO rooms VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET revision=excluded.revision,scene=excluded.scene WHERE rooms.revision=?').run(owner,current.revision+1,JSON.stringify(scene),body.revision);
    check(result.changes,'房间已变化，请重新打开',409);return {revision:current.revision+1,scene};
  }
  return {read,save};
}
