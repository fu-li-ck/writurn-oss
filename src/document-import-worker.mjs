import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort, workerData } from 'node:worker_threads';
import { MARKDOWN, MAX_BODY_LENGTH, PLAIN_TEXT, makeDocumentLink } from '../public/document-format.js';
import { decodeMarkdownDocument } from '../public/document-codecs.js';

const { kind, bytes } = workerData;
const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const warnings = [];
const images=[];let documentTitle='';

class DocumentError extends Error {}

function textualFile() {
  const bom = buffer.subarray(0, 2).toString('hex');
  if (bom === 'fffe' || bom === 'feff') return new TextDecoder(bom === 'fffe' ? 'utf-16le' : 'utf-16be', { fatal: true }).decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('gb18030', { fatal: true }).decode(bytes); }
}

function wordMarkdown(node) {
  if (node.nodeName === '#text') return node.value;
  const children = node.childNodes ?? [];
  const text = children.map(wordMarkdown).join('');
  const wrap = (before, after = before) => text.trim() ? (text.match(/^\s*/)?.[0]||'')+before+text.trim()+after+(text.match(/\s*$/)?.[0]||'') : text;
  switch (node.tagName) {
    case 'img': {
      const alt=node.attrs.find(attr=>attr.name==='alt')?.value||'',formula=/^LaTeX\[(block|inline)\]: ([\s\S]*)$/.exec(alt);
      if(formula)return formula[1]==='block'?'\n\n$$\n'+formula[2]+'\n$$\n\n':'$'+formula[2]+'$';
      const src=node.attrs.find(attr=>attr.name==='src')?.value||'';
      return /^liucang-attachment-\d+$/.test(src)?'\n\n!['+alt.replace(/[\[\]\\]/g,'\\$&')+']('+src+')\n\n':'';
    }
    case 'h1': if(node.attrs?.some(attr=>attr.name==='class'&&attr.value==='document-title')){documentTitle=text.trim().slice(0,150);return '';}
      return `# ${text.trim()}\n\n`;
    case 'p': return text.trim() + '\n\n';
    case 'h2': return `## ${text.trim()}\n\n`;
    case 'h3': case 'h4': case 'h5': case 'h6': return `### ${text.trim()}\n\n`;
    case 'br': return '\n';
    case 'strong': case 'b': return wrap('**');
    case 'em': case 'i': return wrap('*');
    case 'blockquote': return text.trim().split('\n').map(line => `> ${line}`).join('\n') + '\n\n';
    case 'a': {const link=makeDocumentLink(text, node.attrs.find(attr => attr.name === 'href')?.value || '');return link?(text.match(/^\s*/)?.[0]||'')+link+(text.match(/\s*$/)?.[0]||''):text;}
    case 'ul': case 'ol': return children.filter(child => child.tagName === 'li').map((child, index) =>
      `${node.tagName === 'ol' ? `${index + 1}.` : '-'} ${wordMarkdown(child).trim().replace(/\n+/g, ' ')}`).join('\n') + '\n\n';
    case 'tr': return children.map(child => wordMarkdown(child).trim().replace(/\n+/g, ' ')).filter(Boolean).join(' ｜ ') + '\n';
    case 'table': return text.trim() + '\n\n';
    default: return text;
  }
}

async function wordDocument() {
  if (buffer.subarray(0, 4).toString('hex') !== '504b0304') throw new DocumentError('这不是有效的 Word .docx 文件');
  const [{ default: mammoth }, { parseFragment }] = await Promise.all([import('mammoth'), import('parse5')]);
  const result = await mammoth.convertToHtml({ buffer }, {
    includeEmbeddedStyleMap: false, externalFileAccess: false,
    styleMap:["p[style-name='Title'] => h1.document-title:fresh","p[style-name='Quote'] => blockquote:fresh","p[style-name='Caption'] => p.document-caption:fresh"],
    convertImage: mammoth.images.imgElement(async image=>{
      if(/^LaTeX\[(block|inline)\]: /.test(image.altText||''))return {src:'liucang-formula'};
      if(!['image/png','image/jpeg','image/webp'].includes(image.contentType)||images.length>=20){warnings.push('部分 Word 图片格式不支持或超过 20 张，请手动添加。');return {src:'liucang-unavailable'};}
      const data=await image.read('base64');if(data.length>7*1024*1024){warnings.push('部分 Word 图片超过 5 MB，未导入。');return {src:'liucang-unavailable'};}
      const token='liucang-attachment-'+images.length;images.push({token,image:'data:'+image.contentType+';base64,'+data});return {src:token};
    }),
  });
  if (result.messages.length) warnings.push('有部分 Word 元素需要在预览中核对。');
  const tree=parseFragment(result.value);
  const descendants=node=>[node,...(node.childNodes||[]).flatMap(descendants)];
  const text=node=>node.nodeName==='#text'?node.value:(node.childNodes||[]).map(text).join('');
  function mergeCaptions(parent){
    const children=parent.childNodes||[];
    for(let index=0;index<children.length;index++){
      const caption=children[index];
      if(caption.attrs?.some(attr=>attr.name==='class'&&attr.value==='document-caption')){
        const previous=children.slice(0,index).reverse().find(node=>node.tagName),pictures=previous?descendants(previous).filter(node=>node.tagName==='img'&&node.attrs.some(attr=>attr.name==='src'&&/^liucang-attachment-/.test(attr.value))):[];
        if(pictures.length===1&&text(caption).trim()){pictures[0].attrs=pictures[0].attrs.filter(attr=>attr.name!=='alt');pictures[0].attrs.push({name:'alt',value:text(caption).trim().replace(/\s+/g,' ')});caption.childNodes=[];}
      }
      mergeCaptions(caption);
    }
  }
  mergeCaptions(tree);return wordMarkdown(tree);
}

function pdfPageText(items) {
  const lines = [];
  let line = '';
  let previous;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    if (previous && Math.abs(previous.transform[5] - item.transform[5]) > (item.height || previous.height || 10) * .7) {
      if (line.trim()) lines.push(line.trim());
      line = '';
    }
    line += item.str;
    if (item.hasEOL) {
      if (line.trim()) lines.push(line.trim());
      line = '';
    }
    previous = item;
  }
  if (line.trim()) lines.push(line.trim());
  return lines.join('\n');
}

async function pdfDocument() {
  if (!buffer.subarray(0, 1024).includes('%PDF-')) throw new DocumentError('这不是有效的 PDF 文件');
  const { getDocument, VerbosityLevel } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const assets = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')));
  const task = getDocument({ data: bytes, cMapUrl: `${assets}/cmaps/`, standardFontDataUrl: `${assets}/standard_fonts/`,
    useWorkerFetch: false, useSystemFonts: false, enableXfa: false, isEvalSupported: false, useWasm: false, verbosity: VerbosityLevel.ERRORS });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 150) throw new DocumentError('一次最多读取 150 页 PDF，请拆分文件后导入');
    const texts = [];
    let length = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const text = pdfPageText((await page.getTextContent()).items);
      if (text) { texts.push(text); length += text.length + 2; }
      page.cleanup();
      if (length > MAX_BODY_LENGTH) throw new DocumentError(`正文最多 ${MAX_BODY_LENGTH.toLocaleString('zh-CN')} 字符，请拆分文件后导入`);
    }
    if (!texts.length) throw new DocumentError('PDF 没有可提取的文字。请对扫描件做 OCR 后再导入。');
    if (texts.length < pdf.numPages) warnings.push(`${pdf.numPages - texts.length} 页没有可提取的文字。`);
    warnings.push('PDF 按文字顺序提取，多栏版面可能需要手动调整。');
    return texts.join('\n\n');
  } catch (error) {
    if (error.name === 'PasswordException') throw new DocumentError('请先移除 PDF 的打开密码，再导入');
    throw error;
  } finally { await task.destroy(); }
}

try {
  const content = kind === 'docx' ? await wordDocument() : kind === 'pdf' ? await pdfDocument() : textualFile();
  if (content.includes('\0')) throw new DocumentError('文件含有无法作为正文使用的二进制数据');
  const markdown=['md','markdown'].includes(kind)?decodeMarkdownDocument(content):null;
  const body = markdown?markdown.body:content.replace(/\r\n?/g, '\n').trim();
  if (!body) throw new DocumentError('文稿没有可导入的文字');
  if (body.length > MAX_BODY_LENGTH) throw new DocumentError(`正文最多 ${MAX_BODY_LENGTH.toLocaleString('zh-CN')} 字符，请拆分文件后导入`);
  const format = ['docx', 'md', 'markdown'].includes(kind) ? MARKDOWN : PLAIN_TEXT;
  parentPort.postMessage({ body, format:markdown?.format||format,title:markdown?.title||documentTitle, warnings,images });
} catch (error) {
  parentPort.postMessage({ error: error instanceof DocumentError ? error.message : '无法读取文稿，请检查格式或重新导出后重试' });
}
