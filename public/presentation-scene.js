// Pure output boundary shared by the renderer and tests. No plugin HTML or URLs.
const colors = new Set(['background','surface','text','accent','muted','line','tint','none']);
export const paint = value => value === 'none' ? 'none' : colors.has(value) ? `var(--${value})` : value;
function ensure(ok, message) { if (!ok) throw new Error(message); }
export function validateScene(value, allowedIds = []) {
  ensure(value && typeof value === 'object' && !Array.isArray(value), '扩展画面格式无效');
  ensure(JSON.stringify(value).length <= 100000, '扩展输出过大');
  ensure(Array.isArray(value.nodes) && value.nodes.length <= 160, '扩展最多绘制 160 个节点');
  const number = (v, min, max, fallback) => { const result = v ?? fallback; ensure(Number.isFinite(result) && result >= min && result <= max, '扩展绘图数值超出范围'); return result; };
  const color = (v, fallback) => { const result = v ?? fallback; ensure(typeof result === 'string' && (colors.has(result) || /^#[0-9a-f]{6}$/i.test(result)), '扩展颜色无效'); return result; };
  const text = (v, max = 4000) => { ensure(typeof v === 'string' && v.length <= max, '扩展文字过长或无效'); return v; };
  const ids = new Set(allowedIds);
  const nodes = value.nodes.map(node => {
    ensure(node && ['rect','circle','text','image','line'].includes(node.kind), '扩展包含不支持的绘图节点');
    const out = {kind:node.kind,x:number(node.x,-1000,2000,0),y:number(node.y,-1000,2000,0),fill:color(node.fill,'text'),stroke:color(node.stroke,'none'),opacity:number(node.opacity,0,1,1),rotate:number(node.rotate,-360,360,0)};
    if (['rect','image'].includes(node.kind)) { out.width = number(node.width,1,2000,100); out.height = number(node.height,1,2000,100); out.radius = number(node.radius,0,200,0); }
    if (node.kind === 'circle') out.radius = number(node.radius,1,1000,10);
    if (node.kind === 'line') { out.x2=number(node.x2,-1000,2000,0); out.y2=number(node.y2,-1000,2000,0); }
    if (node.kind === 'text') { out.text=text(node.text); out.size=number(node.size,8,100,24); out.font=['serif','sans','italic'].includes(node.font) ? node.font : 'serif'; }
    if (node.kind === 'image') { ensure(ids.has(node.imageId),'扩展引用了未授权图片'); out.imageId=node.imageId; }
    if (node.action !== undefined) out.action = text(node.action,80);
    if (node.itemId !== undefined) { ensure(ids.has(node.itemId),'扩展引用了未授权收藏'); out.itemId=node.itemId; }
    if (node.label !== undefined) out.label=text(node.label,150);
    return out;
  });
  const state = value.state ?? null;
  ensure(JSON.stringify(state).length <= 32768, '扩展状态过大');
  ensure(value.animate === undefined || typeof value.animate === 'boolean', '扩展动画标记无效');
  return {nodes,state,animate:value.animate === true,background:color(value.background,'background'),height:number(value.height,240,1000,600)};
}

export function projectPresentation(target, items, document, quote) {
  if (target === 'reader') return {document:{id:document.id,title:document.title.slice(0,150),text:document.text.slice(0,80000)},truncated:document.text.length>80000};
  return {items:items.slice(0,60).map(item=>({id:item.id,title:item.title.slice(0,150),category:item.category.slice(0,48),hasCover:Boolean(item.cover)})),total:items.length,
    quote:{text:(quote?.text || '').slice(0,1200),author:(quote?.author || '').slice(0,100)}};
}
