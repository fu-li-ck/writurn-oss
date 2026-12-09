import katex from './vendor/katex/katex.js';

const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cache=new Map();
export const MATH_SOURCE_LIMIT=4000;

export function renderDocumentMath(source,display=false) {
  const key=(display?'block:':'inline:')+source;
  if(cache.has(key))return cache.get(key);
  const tag=display?'div':'span',kind=display?'document-math-block':'document-math-inline';
  let output;
  try {
    if(!source.trim()||source.length>MATH_SOURCE_LIMIT)throw new Error('limit');
    const math=katex.renderToString(source,{displayMode:display,output:'htmlAndMathml',throwOnError:true,trust:false,strict:'error',maxExpand:200,maxSize:20,macros:{}});
    output=`<${tag} class="document-math ${kind}" data-math-source="${escape(source)}">${math}</${tag}>`;
  } catch {
    output=`<${tag} class="document-math ${kind} document-math-error" data-math-source="${escape(source)}"><code>${escape(source)}</code><small>公式未能排版，请检查 LaTeX 语法（最多 ${MATH_SOURCE_LIMIT} 字符）。</small></${tag}>`;
  }
  if(cache.size>=128)cache.delete(cache.keys().next().value);
  cache.set(key,output);return output;
}

// Delimiters occupy their own line, or enclose one complete standalone line.
// An unfinished fence stays ordinary text, so following prose is never swallowed.
export function documentMathRanges(source) {
  const ranges=[],lines=String(source).matchAll(/[^\n]*(?:\n|$)/g);let open;
  for(const line of lines) {
    if(!line[0])continue;
    const text=line[0].replace(/\r?\n$/,'').trim(),start=line.index,end=start+line[0].replace(/\r?\n$/,'').length;
    if(open) {
      if(text===open.close){ranges.push({start:open.start,end,source:source.slice(open.content,start).trim()});open=null;}
      continue;
    }
    if(text==='$$'||text==='\\['){open={start,content:start+line[0].length,close:text==='$$'?'$$':'\\]'};continue;}
    const same=/^\$\$([\s\S]+)\$\$$/.exec(text)||/^\\\[([\s\S]+)\\\]$/.exec(text);
    if(same)ranges.push({start,end,source:same[1].trim()});
  }
  return ranges;
}

export function openDocumentMathEditor({source='x^2',display=true,existing=false,owner,onApply,onDelete,onClose}) {
  const already=document.querySelector('dialog[data-math-editor]');
  if(already){already.querySelector('textarea').focus();return;}
  const previous=document.activeElement,editor=document.createElement('dialog');
  editor.className='math-editor';editor.dataset.mathEditor='true';editor.setAttribute('aria-labelledby','math-editor-title');
  if(owner){const style=getComputedStyle(owner);for(const key of ['--surface','--background','--text','--muted','--line','--accent','--on-accent','--danger','--tint','--ui-font','--heading-font'])editor.style.setProperty(key,style.getPropertyValue(key));editor.style.colorScheme=style.colorScheme;}
  editor.innerHTML=`<header class="math-editor-heading"><div><span class="math-editor-eyebrow">MATHEMATICS</span><h2 id="math-editor-title">${existing?'编辑公式':'插入公式'}</h2></div><button type="button" class="button quiet" data-math-close aria-label="关闭公式编辑器">✕</button></header>
    <div class="math-editor-body"><label class="math-editor-mode">显示方式<select data-math-mode><option value="block">独立公式</option><option value="inline">行内公式</option></select></label>
    <div class="math-editor-grid"><section><label for="math-editor-source">LaTeX</label><textarea id="math-editor-source" data-math-input maxlength="${MATH_SOURCE_LIMIT}" spellcheck="false" placeholder="例如 \\frac{a}{b}"></textarea><div class="math-editor-snippets" aria-label="常用公式"><button type="button" data-math-snippet="fraction">分式</button><button type="button" data-math-snippet="power">上下标</button><button type="button" data-math-snippet="root">根号</button><button type="button" data-math-snippet="aligned">多行排列</button></div></section>
    <section class="math-editor-result"><span>即时预览</span><div data-math-preview class="math-editor-preview" aria-label="公式预览"></div></section></div>
    <div class="math-editor-feedback"><p data-math-status role="status"></p><output data-math-count></output></div></div>
    <footer class="math-editor-footer"><button type="button" class="button quiet" data-math-delete ${existing?'':'hidden'}>删除公式</button><span>Ctrl / ⌘ ＋ Enter 确认</span><button type="button" class="button secondary" data-math-cancel>取消</button><button type="button" class="button primary" data-math-apply>${existing?'更新公式':'插入公式'}</button></footer>`;
  document.body.append(editor);
  const input=editor.querySelector('[data-math-input]'),mode=editor.querySelector('[data-math-mode]'),preview=editor.querySelector('[data-math-preview]'),status=editor.querySelector('[data-math-status]'),apply=editor.querySelector('[data-math-apply]');
  input.value=source;mode.value=display?'block':'inline';mode.disabled=existing;let frame,valid=false,busy=false;
  if(existing&&!display){const aligned=editor.querySelector('[data-math-snippet="aligned"]');aligned.disabled=true;aligned.title='行内公式保持单行';}
  function update() {
    if(frame)cancelAnimationFrame(frame);frame=null;
    preview.innerHTML=input.value.trim()?renderDocumentMath(input.value,mode.value==='block'):'<p class="muted">输入公式后在这里预览</p>';
    const multiline=mode.value==='inline'&&/[\r\n]/.test(input.value);
    valid=!!input.value.trim()&&input.value.length<=MATH_SOURCE_LIMIT&&!multiline&&!preview.querySelector('.document-math-error');
    status.textContent=multiline?'行内公式请写在一行，或改为「独立公式」。':!input.value.trim()?'只填写表达式，无需输入 $ 或 $$。':valid?'预览已更新；确认后才会修改文稿。':'请检查 LaTeX 命令、括号与长度，原稿尚未修改。';
    status.dataset.invalid=String(!valid&&!!input.value.trim());apply.disabled=busy||!valid;
    editor.querySelector('[data-math-count]').textContent=`${input.value.length} / ${MATH_SOURCE_LIMIT}`;
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  input.addEventListener('input',schedule);mode.addEventListener('change',update);
  async function commit(remove=false) {
    if(busy)return;update();if(!remove&&!valid)return;
    busy=true;apply.disabled=true;
    try {if(remove)await onDelete?.();else await onApply(input.value,mode.value==='block');editor.close(remove?'delete':'apply');}
    catch(error){status.textContent=error.message;status.dataset.invalid='true';busy=false;apply.disabled=!valid;}
  }
  editor.querySelector('[data-math-apply]').onclick=()=>commit();
  editor.querySelector('[data-math-delete]').onclick=()=>commit(true);
  for(const button of editor.querySelectorAll('[data-math-close],[data-math-cancel]'))button.onclick=()=>{if(!busy)editor.close('cancel');};
  const snippets={fraction:String.raw`\frac{a}{b}`,power:String.raw`x_i^2`,root:String.raw`\sqrt{x}`,aligned:String.raw`\begin{aligned}x &= 1 \\`+'\n'+String.raw`y &= 2\end{aligned}`};
  for(const button of editor.querySelectorAll('[data-math-snippet]'))button.onclick=()=>{const text=snippets[button.dataset.mathSnippet];if(input.value.length-input.selectionEnd+input.selectionStart+text.length>MATH_SOURCE_LIMIT)return;input.setRangeText(text,input.selectionStart,input.selectionEnd,'select');if(button.dataset.mathSnippet==='aligned')mode.value='block';input.focus();update();};
  editor.addEventListener('keydown',event=>{event.stopPropagation();if((event.ctrlKey||event.metaKey)&&['Enter','s'].includes(event.key)&&!event.isComposing){event.preventDefault();commit();}});
  editor.addEventListener('cancel',event=>{event.preventDefault();event.stopPropagation();if(!busy)editor.close('cancel');});
  const ownerClosed=()=>editor.close('cancel');owner?.addEventListener('close',ownerClosed);
  editor.addEventListener('close',()=>{if(frame)cancelAnimationFrame(frame);owner?.removeEventListener('close',ownerClosed);editor.remove();if(editor.returnValue==='cancel'&&previous?.isConnected)previous.focus({preventScroll:true});onClose?.(editor.returnValue);},{once:true});
  update();editor.showModal();input.focus();if(!existing)input.select();else input.setSelectionRange(input.value.length,input.value.length);
}

let exportStyles;
// Exported HTML and SVG rasterization need self-contained fonts, not CDN URLs.
export function mathExportStyles() {
  return exportStyles??=(async()=>{
    const response=await fetch('/vendor/katex/katex.min.css');if(!response.ok)throw new Error('公式样式读取失败');
    let css=await response.text();
    const paths=[...new Set([...css.matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)].map(match=>match[1]))];
    const embedded=await Promise.all(paths.map(async path=>{
      const response=await fetch('/vendor/katex/'+path);if(!response.ok)throw new Error('公式字体读取失败');
      const bytes=new Uint8Array(await response.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
      return [path,'data:font/woff2;base64,'+btoa(binary)];
    }));
    for(const [path,url] of embedded)css=css.replaceAll('url('+path+')','url('+url+')');
    return css;
  })().catch(error=>{exportStyles=null;throw error;});
}
