import { fitAnnualNotes, fitIssuePrint } from './annual-report.js';
import { posterGeometry } from './book-export.js';

const segmenter = new Intl.Segmenter();
const inset = (value, size) => parseFloat(value) * (value.endsWith('%') ? size / 100 : 1);

function gradient(ctx, { x, y, width, height }, angle) {
  const radians = angle * Math.PI / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const length = Math.abs(width * dx) + Math.abs(height * dy);
  const cx = x + width / 2;
  const cy = y + height / 2;
  return { length, fill: ctx.createLinearGradient(cx - dx * length / 2, cy - dy * length / 2,
    cx + dx * length / 2, cy + dy * length / 2) };
}

function rankingHeader(ctx, box, style) {
  const { x, y, width, height } = box;
  const color = style.backgroundColor;
  const accent = style.getPropertyValue('--accent-ink').trim();
  const base = gradient(ctx, box, 100).fill;
  base.addColorStop(.3, color);
  base.addColorStop(1, `color-mix(in srgb, ${color} 68%, ${accent})`);
  ctx.fillStyle = base;
  ctx.fillRect(x, y, width, height);
  const { fill, length } = gradient(ctx, box, 126);
  for (let offset = 0; offset + 30 < length; offset += 45) {
    fill.addColorStop((offset + 28) / length, '#fff0');
    fill.addColorStop((offset + 29) / length, '#ffffff12');
    fill.addColorStop((offset + 30) / length, '#fff0');
  }
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
}

function border(ctx, box, style) {
  const { x, y, width, height } = box;
  const [top, right, bottom, left] = ['Top', 'Right', 'Bottom', 'Left'].map(side => ({
    size: parseFloat(style[`border${side}Width`]) || 0, color: style[`border${side}Color`],
  }));
  for (const [edge, bx, by, bw, bh] of [
    [top, x, y, width, top.size], [right, x + width - right.size, y, right.size, height],
    [bottom, x, y + height - bottom.size, width, bottom.size], [left, x, y, left.size, height],
  ]) {
    if (!edge.size) continue;
    ctx.fillStyle = edge.color;
    ctx.fillRect(bx, by, bw, bh);
  }
}

function configureText(ctx, style) {
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.fillStyle = style.color;
  ctx.direction = style.direction;
  if ('letterSpacing' in ctx) ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
}

function textBaseline(ctx, text, y, height) {
  const metrics = ctx.measureText(text);
  const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
  const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
  return y + (height + ascent - descent) / 2;
}

function textLines(node, range) {
  const lines = [];
  for (const { segment, index } of segmenter.segment(node.data)) {
    range.setStart(node, index);
    range.setEnd(node, index + segment.length);
    const rect = range.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    let line = lines.at(-1);
    if (!line || Math.abs(line.y - rect.top) > 1 || rect.left - line.right > 2 && node.parentElement.classList.contains('issue-copy')) {
      line = { x: rect.left, y: rect.top, height: rect.height, text: '' };
      lines.push(line);
    }
    line.x = Math.min(line.x, rect.left);
    line.right = rect.right;
    line.text += segment;
  }
  return lines;
}

function drawCover(ctx, box, image) {
  const { x, y, width, height } = box;
  const { objectFit, objectPosition } = getComputedStyle(image);
  if (objectFit === 'contain') {
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const fittedWidth = image.naturalWidth * scale;
    const fittedHeight = image.naturalHeight * scale;
    const [left, top] = objectPosition.split(' ').map(value => value.endsWith('%') ? parseFloat(value) / 100 : 0.5);
    ctx.drawImage(image, x + (width - fittedWidth) * left, y + (height - fittedHeight) * top, fittedWidth, fittedHeight);
    return;
  }
  const ratio = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / ratio;
  const sourceHeight = height / ratio;
  ctx.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2,
    sourceWidth, sourceHeight, x, y, width, height);
}

function paintRanking(article, ctx, scale) {
  const snap = value => Math.round(value * scale) / scale;
  const manual = article.classList.contains('reading-export--manual');
  const origin = article.getBoundingClientRect();
  const range = document.createRange();
  const boxOf = element => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height };
  };
  function paint(element, clip) {
    const style = getComputedStyle(element);
    const box = boxOf(element);
    if (!box.width || !box.height) return;
    const jacket = element.matches('.reading-jacket');
    const image = element instanceof HTMLImageElement;
    const color = style.backgroundColor;
    if (jacket && style.boxShadow !== 'none') {
      ctx.fillStyle = '#25221522';
      ctx.fillRect(box.x + 2, box.y + 2, box.width, box.height);
    }
    if (element.matches('.reading-ranking-header') && style.backgroundImage !== 'none') rankingHeader(ctx, box, style);
    else if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') {
      ctx.fillStyle = color;
      if (element.matches('.reading-tier > header, .reading-boundary-top, .reading-boundary-bottom')) {
        const x = snap(box.x);
        const y = snap(box.y);
        ctx.fillRect(x, y, snap(box.x + box.width) - x, snap(box.y + box.height) - y);
      } else ctx.fillRect(box.x, box.y, box.width, box.height);
    }
    border(ctx, box, style);
    if (image) {
      drawCover(ctx, box, element);
      return;
    }
    const cover = jacket && element.querySelector('img');
    if (cover) {
      visit(cover);
      return;
    }
    if (jacket || element.matches('.reading-ranking-header h1, .reading-jacket-title, .reading-book-text h3, .annual-note-heading h3, .annual-note-heading small')) clip = box;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        visit(node, clip);
      } else if (node.nodeType === Node.TEXT_NODE && node.data.trim()) {
        for (const line of textLines(node, range)) {
          const y = line.y - origin.top;
          const x = line.x - origin.left;
          const text = line.text.replace(/[ \t\r\n\f]+/g, ' ');
          ctx.save();
          if (clip) {
            ctx.beginPath();
            ctx.rect(clip.x, clip.y, clip.width, clip.height);
            ctx.clip();
          }
          configureText(ctx, style);
          ctx.globalAlpha = Number(style.opacity);
          ctx.fillText(text, x, textBaseline(ctx, text, y, line.height));
          ctx.restore();
        }
      }
    }
    if (jacket) {
      const guide = getComputedStyle(element, '::after');
      const left = inset(guide.left, box.width);
      const top = inset(guide.top, box.height);
      const right = inset(guide.right, box.width);
      const bottom = inset(guide.bottom, box.height);
      ctx.strokeStyle = guide.borderTopColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(box.x + left + .5, box.y + top + .5, box.width - left - right - 1, box.height - top - bottom - 1);
    }
  }
  function visit(element, clip) {
    if (!element.matches('.annual-block, .annual-item-cover') &&
      (!manual || !element.matches('[data-poster-part], .reading-tier, .reading-boundary'))) {
      paint(element, clip);
      return;
    }
    const box = boxOf(element);
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
    paint(element, clip);
    ctx.restore();
  }
  visit(article);
}

async function encodeRanking(article, { width, height, scale }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('当前浏览器无法绘制榜单。');
  ctx.scale(scale, scale);
  paintRanking(article, ctx, scale);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('无法生成 PNG，请重试。');
  return blob;
}

export async function rankingImage(markup, poster) {
  const geometry = posterGeometry(poster);
  const stage = document.createElement('div');
  stage.className = 'export-image-stage';
  stage.inert = true;
  stage.setAttribute('aria-hidden', 'true');
  stage.style.width = `${geometry.cssWidth}px`;
  stage.innerHTML = markup;
  document.body.append(stage);
  try {
    const article = stage.firstElementChild;
    await document.fonts.ready;
    let missing = 0;
    await Promise.all([...article.querySelectorAll('img')].map(async image => {
      image.loading = 'eager';
      try { await image.decode(); }
      catch { missing++; image.remove(); }
    }));
    fitIssuePrint(article);
    fitAnnualNotes(article);
    const blob = await encodeRanking(article, geometry);
    return { blob, missing };
  } finally {
    stage.remove();
  }
}
