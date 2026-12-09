import { documentCodecs, imageArchive, registerDocumentCodec, encodeMarkdownDocument, markdownBundle } from './document-codecs.js';
import { renderWritingDocument, documentColumns, MARKDOWN, escapeHtml as e } from './document-format.js';
import { mathExportStyles } from './document-math.js';

// Code-level extension point. Manifest plugins do not execute arbitrary codecs.
export const registerDocumentExporter=(id,exporter)=>registerDocumentCodec(id,exporter);
export const documentExportSnapshot = value => ({schema:'liucang.document@1',title:String(value.title||'未命名文稿'),body:String(value.body||''),format:value.format,columns:value.format===MARKDOWN ? documentColumns(value.body) : 1});
const save=(blob,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);};
const fileName=value=>value.replace(/[\\/:*?"<>|]/g,'-').slice(0,100);
const loadImage=src=>new Promise((resolve,reject)=>{const img=new Image(),timer=setTimeout(()=>reject(new Error('图片绘制超时，请减少单次导出页数')),15000);img.onload=()=>{clearTimeout(timer);resolve(img);};img.onerror=()=>{clearTimeout(timer);reject(new Error('图片无法渲染'));};img.src=src;});
const dataURL=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});

// Split DOM text with Range so emphasis and links survive page boundaries.
function cutText(node,count) {
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);let leaf,remaining=count;
  while ((leaf=walker.nextNode())) {if (remaining<=leaf.length) break;remaining-=leaf.length;}
  if(leaf && remaining>0 && /[\uD800-\uDBFF]/.test(leaf.data[remaining-1]) && /[\uDC00-\uDFFF]/.test(leaf.data[remaining]||''))remaining--;
  if (!leaf) return [node.cloneNode(true),null];
  const first=document.createRange(),last=document.createRange();first.selectNodeContents(node);last.selectNodeContents(node);
  const math=leaf.parentElement?.closest('.document-math');
  if(math){first.setEndBefore(math);last.setStartBefore(math);}
  else {first.setEnd(leaf,remaining);last.setStart(leaf,remaining);}
  const left=node.cloneNode(false),right=node.cloneNode(false);left.append(first.cloneContents());right.append(last.cloneContents());
  if (right.tagName==='P') right.classList.add('document-continuation');
  return [left,right];
}
async function embedImages(root, warnings) {
  const cache=new Map();
  for (const img of root.querySelectorAll('img')) {
    try {
      if (!cache.has(img.src)) cache.set(img.src,fetch(img.src,{signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok) throw Error();return r.blob();}).then(dataURL));
      img.src=await cache.get(img.src);img.removeAttribute('loading');await img.decode();
    } catch {
      warnings.add('部分图片未能读取，已在导出中保留文字占位。');
      const placeholder=document.createElement('p');placeholder.className='export-image-missing';placeholder.textContent=img.alt||'图片暂不可用';img.replaceWith(placeholder);
    }
  }
}
function newPage(snapshot,height,mobile) {
  const page=document.createElement('section');page.className='document-export-page';page.style.height=height+'px';
  if(mobile) page.classList.add('document-export-mobile');
  page.innerHTML=`<header>${e(snapshot.title)}</header><article class="formatted-text document-layout${!mobile && snapshot.columns===2 ? ' document-columns' : ''}"></article><footer></footer>`;
  return page;
}
export async function paginateDocument(snapshot,stage,{ratio='phone',size=18}={}) {
  const mobile=ratio!=='a4', height=mobile ? (ratio==='xhs' ? 960 : ratio==='tall'?1560:1280) : 1018, warnings=new Set();
  const source=document.createElement('div');source.innerHTML=renderWritingDocument(snapshot.body,snapshot.format);
  await embedImages(source,warnings);await document.fonts.ready;if(!stage.isConnected)throw new Error('已离开导出预览');
  const nodes=[...(source.querySelector(':scope > .document-layout') || source).children].map(n=>n.cloneNode(true));
  if (mobile && snapshot.title && nodes[0]?.textContent.trim() !== snapshot.title) {
    const title=document.createElement('h2');title.className='document-export-title';title.textContent=snapshot.title;nodes.unshift(title);
  }
  stage.replaceChildren();stage.style.setProperty('--export-size',size+'px');
  const pages=[];let page,body;
  const nextPage=()=>{if(pages.length>=80)throw new Error('超过 80 页，请分章节导出或调小字号');page=newPage(snapshot,height,mobile);stage.append(page);pages.push(page);body=page.querySelector('article');};
  nextPage();
  const fits=()=>body.offsetHeight<=height-126;
  while(nodes.length) {
    const node=nodes.shift();body.append(node);
    if(node.matches('.document-math')||node.querySelector('.document-math')) {
      node.getBoundingClientRect();await document.fonts.ready;
      if([...node.querySelectorAll('.document-math-block'),...(node.matches('.document-math-block')?[node]:[])].some(math=>math.scrollWidth>math.clientWidth+2))warnings.add('部分公式超出栏宽，请在源码中使用 aligned 拆行，或改用单栏后再导出。');
    }
    if(fits())continue;
    node.remove();
    if(node.classList.contains('document-section-lead') && node.children.length>1) {nodes.unshift(...node.children);continue;}
    const text=node.textContent;
    if(['P','BLOCKQUOTE'].includes(node.tagName) && text.length>30) {
      let low=0,high=text.length-1;
      while(low<high) {const mid=Math.ceil((low+high)/2),[part]=cutText(node,mid);body.append(part);const ok=fits();part.remove();if(ok)low=mid;else high=mid-1;}
      if(low>=20) {const boundary=text.slice(0,low).search(/[。！？.!?\n][^。！？.!?\n]*$/u);
        const end=boundary>=low*.85 ? boundary+1 : low;
        const [part,rest]=cutText(node,end);body.append(part);nodes.unshift(rest);nextPage();continue;}
    }
    if(['UL','OL'].includes(node.tagName) && node.children.length>1) {
      const entries=[...node.children];nodes.unshift(...entries.map((li,index)=>{const list=node.cloneNode(false);if(list.tagName==='OL')list.start=Number(node.getAttribute('start')||1)+index;list.append(li);return list;}));continue;
    }
    if(body.children.length) {
      const tail=body.lastElementChild;
      if(/^H[234]$/.test(tail.tagName)) {tail.remove();if(body.children.length){nextPage();nodes.unshift(tail,node);}else {body.append(tail,node);throw new Error('单个内容块过高，请拆成较短段落后导出');}}
      else {nextPage();nodes.unshift(node);}continue;
    }
    throw new Error('单个内容块过高，请拆成较短段落后导出');
  }
  if(pages.length>1 && !pages.at(-1).querySelector('article').children.length)pages.pop().remove();
  pages.forEach((node,index)=>node.querySelector('footer').textContent=`${String(index+1).padStart(2,'0')} / ${String(pages.length).padStart(2,'0')} · 留藏`);
  return {pages,height,warnings:[...warnings]};
}
async function pageCanvas(page,height) {
  const clone=page.cloneNode(true),originals=[page,...page.querySelectorAll('*')],clones=[clone,...clone.querySelectorAll('*')];
  originals.forEach((node,index)=>{const style=getComputedStyle(node);clones[index].setAttribute('style',[...style].map(key=>`${key}:${style.getPropertyValue(key)}`).join(';'));if(index>0&&!['IMG','HEADER','FOOTER'].includes(node.tagName)&&!node.closest('.document-math')){clones[index].style.height='auto';clones[index].style.blockSize='auto';}});
  clone.setAttribute('xmlns','http://www.w3.org/1999/xhtml');clone.style.margin='0';
  if(page.querySelector('.document-math')){const style=document.createElement('style');style.textContent=await mathExportStyles();clone.prepend(style);}
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="${height}"><foreignObject width="720" height="${height}">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
  const img=await loadImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=Math.round(height*1.5);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);return canvas;
}
export async function imagePDF(images,width=540,height=960) {
  const enc=new TextEncoder(),parts=[],offsets=[0];let length=0;
  const write=value=>{const bytes=typeof value==='string'?enc.encode(value):value;parts.push(bytes);length+=bytes.length;};
  const object=(id,value)=>{offsets[id]=length;write(`${id} 0 obj\n`);write(value);write('\nendobj\n');};
  write('%PDF-1.4\n');object(1,'<< /Type /Catalog /Pages 2 0 R >>');object(2,`<< /Type /Pages /Count ${images.length} /Kids [${images.map((_,i)=>(3+i*3)+' 0 R').join(' ')}] >>`);
  images.forEach((img,i)=>{
    const id=3+i*3,cmd=`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`;
    object(id,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${id+1} 0 R >> >> /Contents ${id+2} 0 R >>`);
    offsets[id+1]=length;write(`${id+1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`);write(img.bytes);write('\nendstream\nendobj\n');object(id+2,`<< /Length ${enc.encode(cmd).length} >>\nstream\n${cmd}\nendstream`);
  });
  const start=length;write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);for(const offset of offsets.slice(1))write(String(offset).padStart(10,'0')+' 00000 n \n');write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);return new Blob(parts,{type:'application/pdf'});
}
export async function mountDocumentExport(host,getDocument) {
  if(!document.querySelector('link[data-document-export-style]'))await new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/document-export.css';link.dataset.documentExportStyle='true';link.onload=resolve;link.onerror=()=>{link.remove();reject(new Error('导出样式未能加载，请重试'));};document.head.append(link);});
  host.innerHTML='<div class="writing-heading"><strong>文稿分页导出</strong><button type="button" class="button quiet" data-export-close>收起</button></div><div class="document-format-controls"><label>画幅<select data-export-ratio><option value="phone">手机竖屏 · 1080×1920</option><option value="tall">手机全面屏 · 1080×2340</option><option value="xhs">图文分享 · 1080×1440</option><option value="a4" selected>A4 竖版</option></select></label><label>字号<select data-export-size><option value="16">16</option><option value="18">18</option><option value="follow" selected>跟随正文</option><option value="20">20</option></select></label><button type="button" class="button secondary" data-export-build>生成预览</button><details class="action-fold document-formats"><summary>下载文稿格式</summary><div class="fold-content"><button type="button" class="button quiet" data-export-md>下载 Markdown</button><button type="button" class="button quiet" data-export-bundle>Markdown 与插图 ZIP</button><button type="button" class="button secondary" data-export-word>下载 Word DOCX</button><button type="button" class="button secondary" data-export-current>当前页 PNG</button><button type="button" class="button secondary" data-export-png>下载组图 ZIP</button><button type="button" class="button secondary" data-export-pdf>下载 PDF</button><button type="button" class="button quiet" data-export-json>开放数据 JSON</button><button type="button" class="button quiet" data-export-html>下载排版网页</button></div></details></div><p class="muted">手机尺寸自动采用单栏，标题与正文连续分页；可下载当前页或整套图片。A4 保留原稿栏数。Word 使用可编辑的 A4 正文，复杂公式以图片保留。</p><output data-export-status role="status"></output><div class="export-page-controls"><button type="button" class="button quiet" data-export-prev>上一页</button><span data-export-page></span><button type="button" class="button quiet" data-export-next>下一页</button></div><div class="export-preview-window"><div class="export-preview-scale"><div class="document-export-stage"></div></div></div>';
  for(const codec of documentCodecs().filter(c=>c.encode&&c.id!=='liucang-json'))host.querySelector('.document-formats .fold-content').insertAdjacentHTML('beforeend',`<button type="button" class="button secondary" data-export-codec="${e(codec.id)}">${e(codec.name)}</button>`);
  const stage=host.querySelector('.document-export-stage'),status=host.querySelector('[data-export-status]');let result,signature,selected=0,busy=false;
  const options=()=>({ratio:host.querySelector('[data-export-ratio]').value,size:host.querySelector('[data-export-size]').value==='follow' ? parseFloat(getComputedStyle(host.closest('form').querySelector('.writing-preview')).fontSize)||18 : Number(host.querySelector('[data-export-size]').value)});
  const current=()=>documentExportSnapshot(getDocument());
  const fit=()=>{if(!result)return;const scale=Math.min(1,host.querySelector('.export-preview-window').clientWidth/720);host.querySelector('.export-preview-scale').style.cssText=`width:${720*scale}px;height:${result.height*scale}px`;stage.style.transform=`scale(${scale})`;result.pages.forEach((p,i)=>p.hidden=i!==selected);host.querySelector('[data-export-page]').textContent=`${selected+1} / ${result.pages.length}`;};
  const observer=new ResizeObserver(fit);observer.observe(host);host.exportCleanup=()=>observer.disconnect();
  async function build(){const snapshot=current(),settings=options();status.textContent='正在读取图片与分页…';result=await paginateDocument(snapshot,stage,settings);signature=JSON.stringify([snapshot,settings]);selected=0;status.textContent=`共 ${result.pages.length} 页。${result.warnings.join('')}${signature!==JSON.stringify([current(),options()])?'正文已更新，下载时会重新分页。':''}`;fit();}
  host.onclick=async event=>{
    const button=event.target.closest('button');if(!button||busy)return;
    if(button.hasAttribute('data-export-close')){host.hidden=true;return;}
    if(button.hasAttribute('data-export-prev')||button.hasAttribute('data-export-next')){if(result){selected=Math.max(0,Math.min(result.pages.length-1,selected+(button.hasAttribute('data-export-next')?1:-1)));fit();}return;}
    busy=true;host.querySelectorAll('button,select').forEach(n=>n.disabled=true);
    try {
      const snapshot=current(),name=fileName(snapshot.title);
      if(button.hasAttribute('data-export-md')){save(new Blob([encodeMarkdownDocument(snapshot)],{type:'text/markdown;charset=utf-8'}),name+'.md');status.textContent='Markdown 已导出，保留标题、原稿、公式与栏数；图片仍为原网址。';return;}
      if(button.hasAttribute('data-export-bundle')){status.textContent='正在打包 Markdown 与插图…';save(await markdownBundle(snapshot),name+'-图文包.zip');status.textContent='图文包已导出，可重新导入，也可解压后在 Markdown 软件中打开。';return;}
      if(button.hasAttribute('data-export-word')){status.textContent='正在生成可编辑 Word…';const {createWordDocument}=await import('./document-word.js');const result=await createWordDocument(snapshot);save(result.blob,name+'.docx');status.textContent='Word 已导出。'+result.warnings.join('');return;}
      if(button.dataset.exportCodec){const codec=documentCodecs().find(c=>c.id===button.dataset.exportCodec);const blob=await codec.encode(snapshot,options());if(!(blob instanceof Blob))throw new Error('转换器需返回文件 Blob');save(blob,name+codec.extension);return;}
      if(button.hasAttribute('data-export-json')) {save(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}),name+'.json');return;}
      if(!result||signature!==JSON.stringify([snapshot,options()])||button.hasAttribute('data-export-build'))await build();
      if(button.hasAttribute('data-export-build'))return;
      if(button.hasAttribute('data-export-html')) {
        const styles=await Promise.all(['/styles.css','/writing-workspace.css','/document-export.css'].map(url=>fetch(url).then(r=>r.text())));
        if(result.pages.some(page=>page.querySelector('.document-math')))styles.push(await mathExportStyles());
        save(new Blob([`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(snapshot.title)}</title><style>${styles.join('\n')}body{margin:0;background:#eee}.document-export-page{margin:20px auto} @media print{body{background:white}.document-export-page{margin:0;break-after:page} @page{size:${options().ratio==='a4'?'A4':options().ratio==='xhs'?'180mm 240mm':options().ratio==='tall'?'180mm 390mm':'180mm 320mm'};margin:0}}</style><body style="--export-size:${options().size}px;--ui-font:${e(getComputedStyle(host).fontFamily)};--heading-font:${e(getComputedStyle(document.documentElement).getPropertyValue('--heading-font'))};--reading-line:${e(getComputedStyle(document.documentElement).getPropertyValue('--reading-line'))}">${result.pages.map(p=>{const clone=p.cloneNode(true);clone.hidden=false;for(const a of clone.querySelectorAll('a'))a.href=new URL(a.getAttribute('href'),location.origin).href;return clone.outerHTML;}).join('')}`],{type:'text/html;charset=utf-8'}),name+'.html');return;
      }
      if(button.hasAttribute('data-export-current')){const canvas=await pageCanvas(result.pages[selected],result.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=1;save(blob,name+'-'+String(selected+1).padStart(2,'0')+'.png');status.textContent='当前页已导出 PNG。';return;}
      const files=[],images=[];
      for(let i=0;i<result.pages.length;i++) {
        if(!host.isConnected)throw new Error('导出已结束');status.textContent=`正在绘制 ${i+1} / ${result.pages.length}…`;
        const page=result.pages[i];page.hidden=false;const canvas=await pageCanvas(page,result.height);page.hidden=i!==selected;
        if(button.hasAttribute('data-export-pdf'))images.push({width:canvas.width,height:canvas.height,bytes:new Uint8Array(await (await new Promise(r=>canvas.toBlob(r,'image/jpeg',.96))).arrayBuffer())});
        else files.push({name:`${name}-${String(i+1).padStart(2,'0')}.png`,blob:await new Promise(r=>canvas.toBlob(r,'image/png'))});canvas.width=canvas.height=1;
      }
      if(images.length)save(await imagePDF(images,options().ratio==='a4'?595.276:540,options().ratio==='a4'?841.89:result.height*.75),name+'.pdf');
      else save(await imageArchive(files),name+'-'+({phone:'手机竖版',xhs:'小红书',a4:'A4',tall:'手机全面屏'})[options().ratio]+'.zip');
      status.textContent=`已导出 ${result.pages.length} 页。${result.warnings.join('')}`;
    }catch(error){status.textContent=error.message;}finally{busy=false;host.querySelectorAll('button,select').forEach(n=>n.disabled=false);fit();}
  };
  host.onchange=event=>{
    if(event.target.matches('[data-export-ratio],[data-export-size]'))host.querySelector('[data-export-build]').click();
  };
  await host.onclick({target:host.querySelector('[data-export-build]')});
}
