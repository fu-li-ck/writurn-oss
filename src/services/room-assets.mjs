import { createHash, randomUUID } from 'node:crypto';
import { check, string } from '../manifest.mjs';

function imagePixels(bytes){
  let w=0,h=0;
  if(bytes.length>=24&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'){w=bytes.readUInt32BE(16);h=bytes.readUInt32BE(20);}
  else if(bytes.length>=30&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'){
    const kind=bytes.toString('ascii',12,16);
    if(kind==='VP8X'){w=bytes.readUIntLE(24,3)+1;h=bytes.readUIntLE(27,3)+1;}
    if(kind==='VP8 '){w=bytes.readUInt16LE(26)&16383;h=bytes.readUInt16LE(28)&16383;}
    if(kind==='VP8L'){const bits=bytes.readUInt32LE(21);w=(bits&16383)+1;h=((bits>>>14)&16383)+1;}
  }else if(bytes[0]===255&&bytes[1]===216){let p=2;while(p+8<bytes.length){if(bytes[p++]!==255)break;while(bytes[p]===255)p++;const marker=bytes[p++];if(marker===217||marker===218)break;const size=bytes.readUInt16BE(p);if(size<2||p+size>bytes.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){h=bytes.readUInt16BE(p+3);w=bytes.readUInt16BE(p+5);break;}p+=size;}}
  check(w>0&&h>0&&w<=4096&&h<=4096,'图片无法读取或超过 4096 像素，请缩小后导入');return w*h;
}
export function validateRoomModel(bytes) {
  check(bytes.length>=28 && bytes.readUInt32LE(0)===0x46546c67 && bytes.readUInt32LE(4)===2 && bytes.readUInt32LE(8)===bytes.length,'请选择完整的 glTF 2.0 GLB 文件');
  const length=bytes.readUInt32LE(12);
  check(bytes.readUInt32LE(16)===0x4e4f534a && length<=1_000_000 && 20+length+8<=bytes.length,'模型描述无效或过大');
  let doc;try{doc=JSON.parse(bytes.toString('utf8',20,20+length));}catch{check(false,'模型描述无法读取');}
  const bin=20+length;
  check(bytes.readUInt32LE(bin+4)===0x004e4942 && bin+8+bytes.readUInt32LE(bin)===bytes.length,'模型需要内嵌二进制资源');
  check(doc.asset?.version==='2.0' && (doc.buffers?.length===1) && !doc.buffers[0].uri && doc.buffers[0].byteLength<=bytes.readUInt32LE(bin),'模型必须自包含，不能引用外部文件');
  check(!(doc.extensionsRequired?.length) && !(doc.animations?.length) && !(doc.skins?.length),'暂不支持压缩扩展、动画或骨骼，请导出普通静态 GLB');
  check((doc.extensionsUsed||[]).every(e=>['KHR_materials_ior','KHR_materials_specular','KHR_materials_unlit','KHR_texture_transform'].includes(e)),'模型扩展暂不支持，请使用基础 PBR 材质导出');
  check((doc.nodes?.length||0)<=256 && (doc.meshes?.length||0)<=64 && (doc.images?.length||0)<=16 && (doc.materials?.length||0)<=32,'模型结构过大，请精简后再导入');
  for(const view of doc.bufferViews||[])check((view.buffer??0)===0 && Number.isInteger(view.byteLength) && view.byteLength>0 && Number.isInteger(view.byteOffset??0) && (view.byteOffset??0)>=0 && (view.byteOffset??0)+view.byteLength<=doc.buffers[0].byteLength,'模型缓冲区越界');
  let pixels=0;for(const image of doc.images||[]){check(!image.uri && doc.bufferViews?.[image.bufferView] && ['image/png','image/jpeg','image/webp'].includes(image.mimeType),'模型图片必须内嵌为 PNG、JPG 或 WebP');const view=doc.bufferViews[image.bufferView],start=bin+8+(view.byteOffset||0);pixels+=imagePixels(bytes.subarray(start,start+view.byteLength));}check(pixels<=24_000_000,'模型贴图总像素过多，请使用 1K 或 2K 贴图');
  let vertices=0;
  for(const mesh of doc.meshes||[])for(const p of mesh.primitives||[]){
    check(!p.extensions && (p.mode??4)===4 && !p.targets,'请导出无压缩的静态三角网格');
    const a=doc.accessors?.[p.attributes?.POSITION];check(a && Number.isInteger(a.count) && a.count>0 && a.count<=150000,'模型顶点数量无效');vertices+=a.count;
  }
  check(vertices>0 && vertices<=150000,'模型最多允许 15 万顶点，请先简化');
  let drawnVertices=0;for(const node of doc.nodes||[])if(node.mesh!==undefined){check(doc.meshes?.[node.mesh],'模型网格引用无效');for(const p of doc.meshes[node.mesh].primitives)drawnVertices+=doc.accessors[p.attributes.POSITION].count;}check(drawnVertices<=150000,'模型重复实例的顶点过多，请先精简');
  const visiting=new Set(),done=new Set();let instances=0;
  const parents=new Set();for(const node of doc.nodes||[])for(const child of node.children||[]){check(!parents.has(child),'模型节点不能重复挂载');parents.add(child);}
  for(const scene of doc.scenes||[])check(new Set(scene.nodes).size===scene.nodes.length&&scene.nodes.every(i=>!parents.has(i)),'模型场景根节点无效');
  function visit(i){check(Number.isInteger(i)&&doc.nodes?.[i]&&!visiting.has(i),'模型节点存在循环或无效引用');if(done.has(i))return;visiting.add(i);check(++instances<=256,'模型节点过多');for(const child of doc.nodes[i].children||[])visit(child);visiting.delete(i);done.add(i);}
  for(let i=0;i<(doc.nodes?.length||0);i++)visit(i);
  return {vertices};
}

export function createRoomAssets({db,enabled,picture}) {
  db.exec('CREATE TABLE IF NOT EXISTS room_assets (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, kind TEXT NOT NULL, mime TEXT NOT NULL, digest TEXT NOT NULL, bytes BLOB NOT NULL, created TEXT NOT NULL, UNIQUE(owner,digest))');
  const metadata=row=>({id:row.id,name:row.name,kind:row.kind,url:'/api/room-assets/'+row.id,bytes:row.size});
  function list(owner){return db.prepare('SELECT id,name,kind,length(bytes) AS size FROM room_assets WHERE owner=? ORDER BY created DESC').all(owner).map(metadata);}
  function upload(owner,body){enabled(owner);const name=string(body.name,100,'资源名',true);let mime,bytes,kind;
    if(body.kind==='model'){check(typeof body.data==='string'&&/^[a-zA-Z0-9+/=]+$/.test(body.data),'模型编码无效');bytes=Buffer.from(body.data,'base64');check(bytes.length<=12_000_000,'模型需小于 12 MB');validateRoomModel(bytes);mime='model/gltf-binary';kind='model';}
    else{[mime,bytes]=picture(body.data,6_000_000,'图片需小于 6 MB');check(bytes,'请选择图片');imagePixels(bytes);kind='image';}
    const digest=createHash('sha256').update(bytes).digest('hex'),old=db.prepare('SELECT id,name,kind,length(bytes) AS size FROM room_assets WHERE owner=? AND digest=?').get(owner,digest);if(old)return metadata(old);
    const total=db.prepare('SELECT count(*) AS count,coalesce(sum(length(bytes)),0) AS size FROM room_assets WHERE owner=?').get(owner);check(total.count<60&&total.size+bytes.length<=200_000_000,'房间资源上限为 60 个、200 MB');
    const id=randomUUID();db.prepare('INSERT INTO room_assets VALUES(?,?,?,?,?,?,?,?)').run(id,owner,name,kind,mime,digest,bytes,new Date().toISOString());return {id,name,kind,url:'/api/room-assets/'+id,bytes:bytes.length};
  }
  function get(owner,id){const asset=db.prepare('SELECT * FROM room_assets WHERE id=? AND owner=?').get(id,owner);check(asset,'房间资源不存在',404);return asset;}
  function remove(owner,id){enabled(owner);get(owner,id);db.prepare('DELETE FROM room_assets WHERE id=? AND owner=?').run(id,owner);}
  return {list,upload,get,remove,has:(owner,id,kind)=>Boolean(db.prepare('SELECT 1 FROM room_assets WHERE id=? AND owner=? AND kind=?').get(id,owner,kind))};
}
