import { ANNUAL_FORMATS, fitAnnualNotes, renderAnnualPage } from './annual-report.js';

let loading;
function loadWriter() {
  if (window.PptxGenJS) return Promise.resolve(window.PptxGenJS);
  return loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/vendor/pptxgenjs/pptxgen.bundle.js';
    script.onload = () => resolve(window.PptxGenJS);
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error('演示文稿模块加载失败，请重试。'));
    };
    document.head.append(script);
  });
}

const widthInches = 7.5;
const proofWidth = 390;
const inch = widthInches / proofWidth;

function color(value) {
  const rgba = value.match(/[\d.]+/g)?.map(Number);
  if (!rgba || rgba[3] === 0) return;
  return rgba.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
}

// Store individual images as Office-compatible PNGs, including the CSS crop.
function pictureData(image, box, style) {
  const sheet = document.createElement('canvas');
  const density = Math.min(3, 2048 / Math.max(box.width, box.height));
  sheet.width = Math.max(1, Math.round(box.width * density));
  sheet.height = Math.max(1, Math.round(box.height * density));
  const scale = (style.objectFit === 'cover' ? Math.max : Math.min)(
    sheet.width / image.naturalWidth, sheet.height / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  const [px, py] = style.objectPosition.split(' ').map(v => parseFloat(v) / 100);
  sheet.getContext('2d').drawImage(image, (sheet.width - w) * px, (sheet.height - h) * py, w, h);
  return sheet.toDataURL('image/png');
}

function addPageObjects(slide, root) {
  const origin = root.getBoundingClientRect();
  slide.background = {color: color(getComputedStyle(root).backgroundColor) || 'FFFFFF'};
  let missing = 0;
  for (const element of root.querySelectorAll('*')) {
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || element.tagName === 'AUDIO') continue;
    const frame = {x:(box.x-origin.x)*inch, y:(box.y-origin.y)*inch, w:box.width*inch, h:box.height*inch};
    const style = getComputedStyle(element);
    const fill = color(style.backgroundColor);
    if (fill) slide.addShape('rect', {...frame, rectRadius:0, line:{transparency:100}, fill:{color:fill}});
    for (const side of ['Top','Bottom','Left','Right']) {
      if (!parseFloat(style['border'+side+'Width'])) continue;
      const horizontal = side === 'Top' || side === 'Bottom';
      slide.addShape('line', {x:frame.x+(side==='Right'?frame.w:0), y:frame.y+(side==='Bottom'?frame.h:0),
        w:horizontal?frame.w:0, h:horizontal?0:frame.h,
        line:{color:color(style['border'+side+'Color']) || 'CCCCCC',width:parseFloat(style['border'+side+'Width'])*inch*72}});
    }
    if (element.tagName === 'IMG') {
      try {
        if (!element.naturalWidth) throw new Error('image');
        slide.addImage({...frame,data:pictureData(element,box,style),altText:element.alt || '封面'});
      } catch { missing++; }
      continue;
    }
    if (element.childElementCount || !element.textContent.trim()) continue;
    const fontSize = parseFloat(style.fontSize)*inch*72;
    const range = document.createRange();
    range.selectNodeContents(element);
    // Office measures CJK glyphs differently. Keep labels laid out on one line
    // in the proof from wrapping into the author or image below them.
    const singleLine = range.getClientRects().length === 1;
    const anchor = element.closest('a[href]');
    const hyperlink = anchor && /^https?:/i.test(anchor.getAttribute('href')) ? {url:anchor.href} : undefined;
    const serif = /Folio|Song|Serif|SimSun|宋体/i.test(style.fontFamily.replace(/sans-serif/gi,''));
    slide.addText(element.textContent, {...frame, fontFace:serif?'宋体':'微软雅黑', lang:'zh-CN',
      fontSize, color:color(style.color) || '222222', bold:Number(style.fontWeight)>=600,
      align:['right','center','justify'].includes(style.textAlign)?style.textAlign:'left',
      valign:'top', margin:0, wrap:!singleLine, paraSpaceAfter:0, fit:'shrink', hyperlink,
      objectName:element.closest('[data-annual-block]')?.getAttribute('aria-label') || '文字'});
  }
  return missing;
}

export async function annualPowerPoint(deck, context, format, progress) {
  const Writer = await loadWriter();
  const ppt = new Writer();
  const {width,height} = ANNUAL_FORMATS[format] || ANNUAL_FORMATS.xhs;
  ppt.defineLayout({name:'REPORT',width:widthInches,height:widthInches*height/width});
  ppt.layout='REPORT';
  ppt.title=context.title;
  ppt.author='留藏';
  const stage = document.createElement('div');
  stage.className='export-image-stage';
  stage.style.width=proofWidth+'px';
  document.body.append(stage);
  let missing=0;
  try {
    for (const [index,page] of deck.pages.entries()) {
      progress(index+1, deck.pages.length);
      stage.innerHTML=renderAnnualPage(page,deck,context,{mode:'web',format});
      await Promise.allSettled([...stage.querySelectorAll('img')].map(image=>image.decode()));
      await document.fonts.ready;
      fitAnnualNotes(stage);
      const slide=ppt.addSlide();
      missing+=addPageObjects(slide,stage.firstElementChild);
      const notes=page.blocks.filter(b=>b.type==='summary' && b.full?.trim()).map(b=>b.full);
      if (notes.length) slide.addNotes(notes.join('\n\n'));
    }
    return {blob:await ppt.write({outputType:'blob',compression:true}),missing};
  } finally { stage.remove(); }
}
