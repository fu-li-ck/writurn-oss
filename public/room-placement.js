// Optional placements keep older rooms unchanged. Coordinates here are room units.
export const roomFixtures = {
  sofa: { name: '沙发', x: -.5, y: .065, z: .64, size: [2.26, 1.06, 1.12] },
  table: { name: '茶几', x: 1.38, y: .065, z: 1.62, size: [.86, .60, .86] },
  lamp: { name: '落地灯', x: -2.09, y: .038, z: .35, size: [.73, 2.12, .73] },
  pendant: { name: '吊灯', x: 1.55, y: 3.25, z: .25, size: [.96, 1.15, .96] },
  plant: { name: '绿植', x: 3.63, y: 1.56, z: -2.19, size: [.44, .93, .44] },
};
export const fixtureKey = id => id?.startsWith('fixture-') && Object.hasOwn(roomFixtures,id.slice(8)) ? id.slice(8) : '';
export function fixturePosition(scene,key) { const d=roomFixtures[key]; return {x:d.x,y:d.y,z:d.z,...scene.fixtures?.[key]}; }
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
export function furniturePosition(f) {
  const w=f.width/100,x=(f.x+f.width/2)/100-5.12;
  if(f.kind==='notes')return {x:4.92,y:3.52-(f.y-40)/370*1.37,z:-2.22+w/2+(f.x-20)/(984-f.width)*(5.4-w)};
  if(['books','music'].includes(f.kind)){const rest=f.kind==='books'?273:365;return {x:f.kind==='books'?clamp(x-.32,-4.75+w*.38,4.75-w*.38):clamp(x,-4.78+w/2,4.78-w/2),y:.04,z:f.y<rest?-1.92+(f.y-40)/(rest-40)*.27:-1.65+(f.y-rest)/170};}
  const imageH=((w-.13-.096)/3-.048)*1.45;
  return {x,y:Math.max((510-f.y)/120,1.16+imageH+.048),z:-2.32};
}
const box=(x,y,z,w,h,d)=>({min:[x-w/2,y,z-d/2],max:[x+w/2,y+h,z+d/2]});
export function placementBoxes(scene) {
  const result={};
  for(const [key,d] of Object.entries(roomFixtures)){const p=fixturePosition(scene,key);result['fixture-'+key]=box(p.x,p.y,p.z,...d.size);}
  for(const f of scene.furniture){const p=furniturePosition(f),w=f.width/100;
    result[f.id]=f.kind==='books'?box(p.x,p.y,p.z,w*.76+.06,3.04,.56):f.kind==='music'?box(p.x,p.y,p.z,w+.05,.95,.60):f.kind==='notes'?box(p.x-.02,p.y-1.45,p.z,.09,1.45,w):box(p.x,p.y-((w-.226)/3-.048)*1.45-.048,p.z+.02,w,((w-.226)/3-.048)*1.45+.048,.06);
  }
  for(const d of scene.decor||[]){const width=d.width*(Math.abs(Math.cos(d.rotation*Math.PI/180))+Math.abs(Math.sin(d.rotation*Math.PI/180)));result['decor-'+d.id]=box(d.x,0,d.z,width,d.width,width);}
  return result;
}
const overlap=(a,b)=>[0,1,2].reduce((volume,i)=>volume*Math.max(0,Math.min(a.max[i],b.max[i])-Math.max(a.min[i],b.min[i])-.015),1);
function outside(b,sideWall=false){return Math.max(0,-4.81-b.min[0])+(sideWall?0:Math.max(0,b.max[0]-4.81))+Math.max(0,-2.36-b.min[2])+Math.max(0,b.max[2]-3.32)+Math.max(0,-.01-b.min[1])+Math.max(0,b.max[1]-4.42);}
export function placementProblem(scene,id,patch,measured={}) {
  const key=fixtureKey(id),f=scene.furniture.find(f=>f.id===id),d=scene.decor?.find(d=>'decor-'+d.id===id);
  if(!key&&!f&&!d)return '没有找到这件家具';
  const next=structuredClone(scene);
  if(key){next.fixtures??={};next.fixtures[key]={...fixturePosition(scene,key),...patch};}
  else Object.assign(f?next.furniture.find(f=>f.id===id):next.decor.find(v=>v.id===d.id),patch);
  const defaults=placementBoxes(scene),before={...defaults,...measured},old=before[id];let candidate=placementBoxes(next)[id];
  if(measured[id]&&!d&&!patch.width){
    const from=key?fixturePosition(scene,key):furniturePosition(f),to=key?fixturePosition(next,key):furniturePosition({...f,...patch});
    const ratio=!key&&patch.width?patch.width/f.width:1,axis=f?.kind==='notes'?2:0;
    candidate={min:[],max:[]};
    for(let i=0;i<3;i++){const k=['x','y','z'][i],scale=i===axis?ratio:1;for(const edge of ['min','max'])candidate[edge][i]=to[k]+(old[edge][i]-from[k])*scale;}
  }
  if(outside(candidate,f?.kind==='notes')>outside(old,f?.kind==='notes')+.001)return '这里超出房间边界，请向房间内移动';
  for(const [other,bounds] of Object.entries(before)){
    if(other===id)continue;
    const volume=overlap(candidate,bounds);
    // Existing layouts are never relocated on load; allow separating old overlaps.
    if(volume>overlap(old,bounds)+.00001){const otherKey=fixtureKey(other),otherF=scene.furniture.find(f=>f.id===other);const name=otherKey?roomFixtures[otherKey].name:({books:'书架',films:'海报墙',music:'唱片架',notes:'手记板'})[otherF?.kind]||'自定义家具';return `这里会与${name}重叠，请换一个位置`;}
  }
  return '';
}
