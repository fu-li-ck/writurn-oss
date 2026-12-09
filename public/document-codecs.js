import { DOCUMENT_FORMATS, MAX_BODY_LENGTH, MARKDOWN, parseDocumentImage } from './document-format.js';

export function encodeMarkdownDocument(snapshot) {
  return '---\nliucang_document: 1\ntitle: '+JSON.stringify(snapshot.title||'未命名文稿')+'\nformat: '+JSON.stringify(snapshot.format||MARKDOWN)+'\n---\n'+snapshot.body;
}
export function decodeMarkdownDocument(text) {
  text=text.replace(/^\uFEFF/,'');
  if(text.includes('\0'))throw Error('文件含有无法作为正文使用的二进制数据');
  const header=/^---\r?\nliucang_document: 1\r?\ntitle: ([^\r\n]+)\r?\nformat: ([^\r\n]+)\r?\n---\r?\n/.exec(text);
  if(header){let title,format;try{title=JSON.parse(header[1]);format=JSON.parse(header[2]);}catch{throw Error('Markdown 文稿信息损坏，请检查文件头');}return validateDocumentSnapshot({schema:'liucang.document@1',title,format,body:text.slice(header[0].length)});}
  return validateDocumentSnapshot({schema:'liucang.document@1',title:/^#\s+([^\r\n]+)/m.exec(text)?.[1]||'',format:MARKDOWN,body:text.replace(/\r\n?/g,'\n')});
}

const codecs=new Map();
export function validateDocumentSnapshot(value) {
  if(value?.schema!=='liucang.document@1'||!Object.hasOwn(DOCUMENT_FORMATS,value.format)||typeof value.body!=='string'||value.body.length>MAX_BODY_LENGTH||typeof value.title!=='string'||value.title.length>300)throw new Error('不是受支持的留藏文稿数据');
  return {title:value.title,body:value.body,format:value.format,warnings:[]};
}
export function registerDocumentCodec(id,codec) {
  if(!/^[a-z][a-z0-9-]{1,40}$/.test(id)||codecs.has(id)||typeof codec.name!=='string'||!/^\.[a-z0-9]{1,12}$/.test(codec.extension)||(!codec.decode&&!codec.encode))throw new Error('无效或重复的文稿转换器');
  for(const method of ['decode','encode'])if(codec[method]!==undefined&&typeof codec[method]!=='function')throw new Error('转换器需要函数');
  codecs.set(id,codec);return ()=>codecs.delete(id);
}
export const documentCodecs=()=>[...codecs].map(([id,codec])=>({id,...codec}));
registerDocumentCodec('liucang-json',{name:'留藏文稿 JSON',extension:'.json',decode:async file=>validateDocumentSnapshot(JSON.parse(await file.text())),encode:async snapshot=>new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'})});
for(const extension of ['.md','.markdown'])registerDocumentCodec('markdown'+(extension==='.md'?'':'-long'),{name:'Markdown',extension,decode:async file=>{const bytes=new Uint8Array(await file.arrayBuffer());const bom=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':null;let text;try{text=new TextDecoder(bom||'utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('gb18030',{fatal:true}).decode(bytes);}return decodeMarkdownDocument(text);}});
export async function decodeDocumentFile(file) {
  const codec=documentCodecs().find(c=>c.decode&&file.name.toLowerCase().endsWith(c.extension));
  if(!codec)return null;
  const result=await codec.decode(file);
  const checked=validateDocumentSnapshot({schema:'liucang.document@1',...result});
  return {...checked,warnings:Array.isArray(result.warnings)?result.warnings.slice(0,30).map(String):[],images:Array.isArray(result.images)?result.images:[]};
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

// PNGs are compressed already. Store each one directly in a UTF-8 ZIP entry.
export async function imageArchive(files) {
  if (files.length > 65535) throw new Error('页面过多，无法写入一个 ZIP 文件。');
  const output = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const { name, blob } of files) {
    const filename = new TextEncoder().encode(name);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    const local = new Uint8Array(30 + filename.length);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true); header.setUint16(4, 20, true); header.setUint16(6, 0x800, true);
    header.setUint32(14, crc ^ 0xffffffff, true); header.setUint32(18, bytes.length, true); header.setUint32(22, bytes.length, true);
    header.setUint16(26, filename.length, true); local.set(filename, 30);
    const central = new Uint8Array(46 + filename.length);
    const entry = new DataView(central.buffer);
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true);
    central.set(local.subarray(4, 30), 6); entry.setUint32(42, offset, true); central.set(filename, 46);
    output.push(local, blob); directory.push(central);
    offset += local.length + bytes.length; directorySize += central.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true); end.setUint32(16, offset, true);
  return new Blob([...output, ...directory, end.buffer], { type: 'application/zip' });
}

export async function markdownBundle(snapshot) {
  const files=[],paths=new Map();let total=0;
  for(const line of (snapshot.format===MARKDOWN?snapshot.body:'').split(/\r?\n/)) {
    const image=parseDocumentImage(line);if(!image||paths.has(image.url))continue;
    const response=await fetch(image.url,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('图片未能读取，未生成不完整的图文包');
    const blob=await response.blob(),extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[blob.type.split(';')[0]];
    if(!extension)throw Error('图文包仅支持 PNG、JPEG、WebP 图片');
    total+=blob.size;if(total>9*1024*1024||files.length>=20)throw Error('图文包图片合计最多 9 MB、20 张，请分章节导出');
    const name=`assets/image-${files.length+1}.${extension}`;paths.set(image.url,name);files.push({name,blob});
  }
  const body=snapshot.body.split('\n').map(line=>{const image=parseDocumentImage(line);return image&&paths.has(image.url)?line.replace(image.url,paths.get(image.url)):line;}).join('\n');
  files.unshift({name:'document.md',blob:new Blob([encodeMarkdownDocument({...snapshot,body})],{type:'text/markdown'})});
  return imageArchive(files);
}

export function readStoredArchive(bytes) {
  if(bytes.length>10*1024*1024)throw Error('图文包最多 10 MB');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),files=new Map();let end=bytes.length-22;
  for(;end>=Math.max(0,bytes.length-65557);end--)if(view.getUint32(end,true)===0x06054b50)break;
  if(end<0||end<bytes.length-65557)throw Error('图文包 ZIP 结构损坏');
  const count=view.getUint16(end+10,true);let at=view.getUint32(end+16,true),total=0;
  if(count>64)throw Error('图文包文件过多');
  for(let i=0;i<count;i++) {
    if(at+46>bytes.length||view.getUint32(at,true)!==0x02014b50)throw Error('图文包目录损坏');
    const method=view.getUint16(at+10,true),size=view.getUint32(at+24,true),length=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true),offset=view.getUint32(at+42,true);
    const name=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(at+46,at+46+length));
    if(method!==0||view.getUint16(at+8,true)&1)throw Error('请使用留藏导出的图文包；其他 ZIP 请先解压后导入 Markdown');
    if(!/^(?:document\.md|assets\/image-\d+\.(?:png|jpg|webp))$/.test(name)||files.has(name))throw Error('图文包文件名不受支持');
    if(offset+30>bytes.length||view.getUint32(offset,true)!==0x04034b50)throw Error('图文包文件损坏');
    const start=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true);total+=size;
    if(start+size>bytes.length||total>10*1024*1024)throw Error('图文包数据长度无效');
    const data=bytes.slice(start,start+size);let crc=0xffffffff;for(const byte of data)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    if((crc^0xffffffff)>>>0!==view.getUint32(at+16,true))throw Error('图文包校验失败');
    files.set(name,data);at+=46+length+extra+comment;
  }
  return files;
}

registerDocumentCodec('markdown-bundle',{name:'Markdown 图文包',extension:'.zip',decode:async file=>{
  const files=readStoredArchive(new Uint8Array(await file.arrayBuffer()));if(!files.has('document.md'))throw Error('图文包缺少 document.md');
  const result=decodeMarkdownDocument(new TextDecoder('utf-8',{fatal:true}).decode(files.get('document.md'))),images=[],tokens=new Map();
  if(result.format===MARKDOWN)result.body=result.body.split('\n').map(line=>line.replace(/(!\[(?:\\.|[^\]\\])*\]\()(assets\/image-\d+\.(png|jpg|webp))(?=[\s)])/g,(_,prefix,path,extension)=>{if(tokens.has(path))return prefix+tokens.get(path);if(images.length>=20)throw Error('一次最多导入 20 张插图');const bytes=files.get(path);if(!bytes)throw Error('图文包缺少插图：'+path);const token='liucang-attachment-'+images.length;tokens.set(path,token);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);images.push({token,image:`data:image/${extension==='jpg'?'jpeg':extension};base64,${btoa(binary)}`});return prefix+token;})).join('\n');
  return {...result,images,warnings:images.length?[`${images.length} 张插图将在确认导入时存入本机`]:[]};
}});
