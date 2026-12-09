import {renderWritingDocument,escapeHtml as xml} from './document-format.js';
import {imageArchive} from './document-codecs.js';
import {renderDocumentMath,mathExportStyles} from './document-math.js';

const run=(text,style='')=>`<w:r>${style?'<w:rPr>'+style+'</w:rPr>':''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
const para=(text,style='Normal',extra='')=>`<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${text}</w:p>`;
const blobURL=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
async function formulaImage(source,display) {
  const host=document.createElement('div');host.style.cssText=`position:fixed;left:-10000px;top:0;width:600px;background:white;color:black;font-size:${display?22:16}px;padding:4px;`;host.innerHTML=renderDocumentMath(source,display);document.body.append(host);
  try {
    const node=host.firstElementChild;node.style.display=display?'block':'inline-block';node.getBoundingClientRect();await document.fonts.ready;
    const rect=node.getBoundingClientRect(),width=Math.ceil(rect.width)+8,height=Math.ceil(rect.height)+8;
    if(width>4000||height>4000)throw Error('公式过大，请拆分后再导出 Word');
    const clone=node.cloneNode(true),originals=[node,...node.querySelectorAll('*')],copies=[clone,...clone.querySelectorAll('*')];
    originals.forEach((original,index)=>{const style=getComputedStyle(original);copies[index].setAttribute('style',[...style].map(key=>`${key}:${style.getPropertyValue(key)}`).join(';'));});
    clone.setAttribute('xmlns','http://www.w3.org/1999/xhtml');const style=document.createElement('style');style.textContent=await mathExportStyles();clone.prepend(style);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="4" y="4" width="${width-8}" height="${height-8}">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
    const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await image.decode();
    const canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=height*2;canvas.getContext('2d').drawImage(image,0,0,width*2,height*2);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=1;return {blob,width,height};
  }finally{host.remove();}
}

export async function createWordDocument(snapshot) {
  const root=document.createElement('div');root.innerHTML=renderWritingDocument(snapshot.body,snapshot.format);
  const files=[],rels=[],warnings=new Set(),lists=[];let drawing=0,link=0;
  const relation=(id,type,target,external=false)=>rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${xml(target)}"${external?' TargetMode="External"':''}/>`);
  async function imageRun(node,math=false,maxWidth=600) {
    try {
      let blob,width,height,alt=node.getAttribute('alt')||'';
      if(math){const source=node.dataset.mathSource,display=node.classList.contains('document-math-block');({blob,width,height}=await formulaImage(source,display));alt=`LaTeX[${display?'block':'inline'}]: ${source}`;warnings.add('Word 中公式以清晰图片保留，LaTeX 原式写入图片替代说明；文字和标题可编辑。');}
      else {const response=await fetch(node.src,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error();blob=await response.blob();const image=new Image(),url=URL.createObjectURL(blob);try{image.src=url;await image.decode();width=image.naturalWidth;height=image.naturalHeight;if(blob.type==='image/webp'){const canvas=document.createElement('canvas');const scale=Math.min(1,1600/width,2000/height);canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=1;}}finally{URL.revokeObjectURL(url);}}
      const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[blob.type.split(';')[0]];if(!extension||blob.size>5*1024*1024)throw Error();
      if(files.length>=100)throw Error('图片过多');const id=++drawing,name=`media/image-${id}.${extension}`,scale=Math.min(1,maxWidth/width,850/height);width=Math.round(width*scale*9525);height=Math.round(height*scale*9525);
      files.push({name:'word/'+name,blob});relation('image'+id,'image',name);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${width}" cy="${height}"/><wp:docPr id="${id}" name="Image ${id}" descr="${xml(alt).replace(/\n/g,'&#10;')}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Image ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="image${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }catch{warnings.add('部分图片或公式未能嵌入 Word，已保留说明或原式，请核对。');return run(math?'LaTeX: '+node.dataset.mathSource:'[图片未嵌入：'+(node.alt||node.src)+']');}
  }
  async function inline(node,style='') {
    if(node.nodeType===3)return node.textContent.split('\n').map(text=>run(text,style)).join('<w:r><w:br/></w:r>');
    if(node.nodeType!==1)return '';
    if(node.classList.contains('document-math'))return imageRun(node,true);
    if(node.tagName==='IMG')return imageRun(node);
    if(node.tagName==='BR')return '<w:r><w:br/></w:r>';
    if(node.tagName==='STRONG')style+='<w:b/>';if(node.tagName==='EM')style+='<w:i/>';if(node.tagName==='MARK')style+='<w:highlight w:val="yellow"/>';
    if(node.tagName==='A')style+='<w:u w:val="single"/>';
    if(node.tagName==='CODE')style+='<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>';
    let text='';for(const child of node.childNodes)text+=await inline(child,style);
    if(node.tagName==='A'){const href=node.getAttribute('href');try{const address=new URL(href,location.origin);if(!['http:','https:'].includes(address.protocol))return text;const id='link'+(++link);relation(id,'hyperlink',address.href,true);return `<w:hyperlink r:id="${id}">${text}</w:hyperlink>`;}catch{return text;}}
    return text;
  }
  const blocks=[];
  async function block(node){
    if(node.classList.contains('document-math-block')){blocks.push(para(await imageRun(node,true),'Normal','<w:jc w:val="center"/>'));return;}
    if(node.tagName==='FIGURE'){const image=node.querySelector('img');if(image){const width=Number(/image-width-(\d+)/.exec(node.className)?.[1]||100),align=node.classList.contains('image-align-left')?'left':node.classList.contains('image-align-right')?'right':'center';blocks.push(para(await imageRun(image,false,600*width/100),'Normal','<w:jc w:val="'+align+'"/><w:keepNext/>'));}const caption=node.querySelector('figcaption');if(caption)blocks.push(para(await inline(caption),'Caption'));return;}
    if(['UL','OL'].includes(node.tagName)){const id=lists.length+1;lists.push({id,ordered:node.tagName==='OL'});for(const child of node.children)blocks.push(para(await inline(child),'Normal',`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`));return;}
    if(['P','BLOCKQUOTE','H2','H3','H4'].includes(node.tagName)){blocks.push(para(await inline(node),/^H/.test(node.tagName)?'Heading'+(Number(node.tagName[1])-1):node.tagName==='BLOCKQUOTE'?'Quote':'Normal'));return;}
    for(const child of node.children)await block(child);
  }
  // Title is a real Word style, not part of the source body.
  blocks.push(para(run(snapshot.title||'未命名文稿'),'Title'));
  for(const [index,node] of [...(root.querySelector(':scope > .document-layout')||root).children].entries()){if(index===0&&/^H[234]$/.test(node.tagName)&&node.textContent.trim()===snapshot.title)continue;await block(node);}
  const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const styles=`<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="宋体"/><w:sz w:val="23"/><w:color w:val="000000"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${[['Normal',23],['Title',40],['Heading1',32],['Heading2',28],['Heading3',25],['Quote',23],['Caption',20]].map(([id,size])=>`<w:style w:type="paragraph" w:styleId="${id}"${id==='Normal'?' w:default="1"':''}><w:name w:val="${id.replace('Heading','Heading ')}"/>${id==='Normal'?'':'<w:basedOn w:val="Normal"/>'}<w:pPr>${id.startsWith('Heading')?`<w:keepNext/><w:outlineLvl w:val="${Number(id.slice(-1))-1}"/><w:spacing w:before="220" w:after="100"/>`:id==='Title'?'<w:spacing w:after="260"/>':id==='Quote'?'<w:ind w:left="360" w:right="180"/>':id==='Caption'?'<w:jc w:val="center"/>':''}</w:pPr><w:rPr><w:sz w:val="${size}"/><w:color w:val="000000"/>${id.startsWith('Heading')||id==='Title'?'<w:b/>':''}</w:rPr></w:style>`).join('')}</w:styles>`;
  relation('styles','styles','styles.xml');relation('numbering','numbering','numbering.xml');
  const numbering=`<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${[0,1].map(id=>`<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${id===0?'bullet':'decimal'}"/><w:lvlText w:val="${id===0?'•':'%1.'}"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="420"/></w:tabs><w:ind w:left="420" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum>`).join('')}${lists.map(list=>`<w:num w:numId="${list.id}"><w:abstractNumId w:val="${list.ordered?1:0}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
  const documentXML=header+`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${blocks.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
  const contents=`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="webp" ContentType="image/webp"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`;
  const entries={'[Content_Types].xml':contents,'_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="document" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':documentXML,'word/styles.xml':styles,'word/numbering.xml':numbering,'word/_rels/document.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels.join('')+'</Relationships>'};
  for(const [name,value] of Object.entries(entries))files.unshift({name,blob:new Blob([value],{type:'application/xml'})});
  return {blob:new Blob([await imageArchive(files)],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),warnings:[...warnings]};
}
