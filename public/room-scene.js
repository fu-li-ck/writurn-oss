import { roomPalette, roomDefinitions, roomBackdrop, roomFurnishings } from './room-art.js';
import { escapeHtml as esc } from './document-format.js';
export { ROOM_CONTRACT, ROOM_PLUGIN } from './plugin-contracts.js';
export const furnitureKinds = { books: '书架', films: '海报墙', music: '唱片架', notes: '手记板' };
export const roomThemes = { daylight: '午后 · 木屋日光', midnight: '夜读 · 琥珀灯火' };
export const emptyRoom = () => ({ version: 1, title: '一间自己的房间', subtitle: '把喜欢的事物，留在身边。', theme: 'daylight', furniture: [
  { id: 'books', kind: 'books', x: 68, y: 273, width: 300, items: [] },
  { id: 'films', kind: 'films', x: 350, y: 92, width: 290, items: [] },
  { id: 'music', kind: 'music', x: 704, y: 365, width: 200, items: [] },
  { id: 'notes', kind: 'notes', x: 720, y: 150, width: 190, items: [] },
] });
const short = (text, n) => Array.from(text || '').slice(0,n).join('');
// Quantize the cover into colour families. Avoid averaging text and artwork into grey.
export function coverTone(pixels) {
  const buckets=new Map();
  for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<128)continue;const rgb=[pixels[i],pixels[i+1],pixels[i+2]],key=rgb.map(v=>v>>5).join(',');const b=buckets.get(key)||{count:0,sum:[0,0,0]};b.count++;rgb.forEach((v,j)=>b.sum[j]+=v);buckets.set(key,b);}
  const best=[...buckets.values()].sort((a,b)=>b.count-a.count)[0];
  return best?'#'+best.sum.map(v=>Math.round(v/best.count).toString(16).padStart(2,'0')).join(''):'#b4a18a';
}
export function spineInk(color) {const rgb=color.slice(1).match(/../g).map(v=>parseInt(v,16));return rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>150?'#302b25':'#f4ecdc';}
export function roomSvg(scene, items, { selected = '', exporting = false } = {}) {
  const dark=scene.theme==='midnight';
  const c=roomPalette(dark);
  const objects=scene.furniture.map(f=>{
    const h=f.kind==='books'?245:f.kind==='films'?170:f.kind==='music'?150:145;
    const capacity=f.kind==='books'?8:f.kind==='films'?3:4;
    const columns=f.kind==='books'?4:f.kind==='notes'?2:capacity;
    const step=(f.width-24)/columns;
    const entries=f.items.slice(0,capacity).map((id,i)=>{
      const item=items.get(id),missing=!item;
      const x=12+(i%columns)*step+(f.kind==='films'?4.5:0);
      const w=step-9, ih=f.kind==='music'?w:f.kind==='notes'?46:f.kind==='books'?91:119;
      const y=f.kind==='books'?12+Math.floor(i/4)*110:f.kind==='music'?108-ih:f.kind==='notes'?9+Math.floor(i/2)*64:12;
      const title=item?.title||'收藏暂不可用';
      const cover=f.kind==='notes'?'':item?.cover;
      const attrs=exporting?'':`data-room-item="${esc(id)}" role="button" tabindex="0" aria-label="${esc(title)}"`;
      if(f.kind==='notes'){
        const margin=9,gap=7,cardW=(f.width-2*margin-gap)/2,cardH=(h-2*margin-gap)/2;
        const left=margin+(i%2)*(cardW+gap),top=margin+Math.floor(i/2)*(cardH+gap);
        return `<g transform="translate(${left} ${top})" ${attrs}><title>${esc(title)}</title><rect width="${cardW}" height="${cardH}" fill="#eee5d3"/><text x="${cardW/2}" y="${cardH/2+3}" text-anchor="middle" fill="#584b3c" font-size="10">${esc(short(title,Math.floor((cardW-8)/10)))}</text></g>`;
      }
      if(f.kind==='books') {
        const sw=Math.min(24,(f.width-36)/4-2),sx=16+(i%4)*(sw+2),sh=86+(i%3)*5,sy=111+Math.floor(i/4)*111-sh;
        const tone=/^#[0-9a-f]{6}$/i.test(item?.spineColor||'')?item.spineColor:'#b4a18a',ink=spineInk(tone);
        return `<g transform="translate(${sx} ${sy})" ${attrs} data-book-spine="true"><title>${esc(title)}</title><rect x="2" y="2" width="${sw}" height="${sh}" rx="1" fill="#21180f" opacity=".25"/><rect width="${sw}" height="${sh}" rx="1.5" fill="${tone}"/><rect width="${sw}" height="${sh}" rx="1.5" fill="url(#room-spine)"/><path d="M3 2v${sh-4}M${sw-3} 2v${sh-4}" stroke="${ink}" opacity=".18"/><path d="M4 13h${sw-8}M4 ${sh-16}h${sw-8}" stroke="${ink}" opacity=".4"/><text x="${sw/2}" y="24" fill="${ink}" font-size="${Math.min(8,sw-6)}" text-anchor="middle">${Array.from(short(title,7)).map((ch,j)=>`<tspan x="${sw/2}" dy="${j?8:0}">${esc(ch)}</tspan>`).join('')}</text></g>`;
      }
      return `<g transform="translate(${x} ${y})" ${attrs}><title>${esc(title)}</title><rect x="2" y="3" width="${w}" height="${ih}" fill="#000" opacity=".18"/><rect x="-3" y="-3" width="${w+6}" height="${ih+6}" fill="${f.kind==='films'?c.wood:c.paper}"/><rect width="${w}" height="${ih}" fill="${c.paper}"/>${cover?`<image href="${esc(cover)}" width="${w}" height="${ih}" preserveAspectRatio="xMidYMid meet"/>`:`<text x="${w/2}" y="${ih/2}" text-anchor="middle" fill="#584b3c" font-size="11">${esc(short(title,Math.max(3,Math.floor(w/12))))}</text>`}${f.kind==='music'?`<circle cx="${w/2}" cy="${ih/2}" r="${w*.12}" fill="#222" opacity=".8"/><circle cx="${w/2}" cy="${ih/2}" r="2" fill="${c.paper}"/>`:''}<text x="${w/2}" y="${ih+15}" text-anchor="middle" font-size="9" fill="${c.ink}">${esc(short(title,Math.floor(w/9)))}</text>${missing?'<title>原收藏已移除，布置仍保留占位</title>':''}</g>`;
    }).join('');
    const recordSamples=f.kind==='music'&&!f.items.length?['#b67654','#688579','#c7ac75'].map((tone,i)=>{
      const size=Math.min(36,f.width/4);
      return `<g transform="translate(${f.width/2+(i-1)*size*1.12} ${108-size/2})" ${exporting?'':'data-room-record role="button" tabindex="0" aria-label="装饰唱片"'}><circle cx="${size*.13}" r="${size*.47}" fill="#292d2b"/><rect x="${-size/2}" y="${-size/2}" width="${size*.84}" height="${size}" fill="${tone}"/></g>`;
    }).join(''):'';
    const noteScale=Math.min(.29,72/f.width);
    const noteX=941+(78-f.width*noteScale)*(f.x-20)/(984-f.width);
    const pose=f.kind==='books'?`translate(${f.x+30} ${f.y-77}) scale(.8 1.29)`:f.kind==='notes'?`translate(${noteX} ${f.y+18}) skewY(13) scale(${noteScale} .9)`:`translate(${f.x} ${f.y})`;
    return `<g transform="${pose}" ${exporting?'':`data-room-furniture="${esc(f.id)}"`}>${f.id===selected?`<rect x="-7" y="-7" width="${f.width+14}" height="${h+14}" rx="5" fill="none" stroke="${c.ink}" stroke-dasharray="4 5"/>`:''}
      ${f.kind==='books'?`<rect width="${f.width}" height="245" fill="url(#room-wood)" filter="url(#room-shadow)"/><path d="M0 0l8-7h${f.width}l-8 7ZM${f.width} 0l8-7v245l-8 7Z" fill="${c.wood}"/><rect x="9" y="7" width="${f.width-18}" height="218" fill="#302014" opacity=".38"/><path d="M9 7h${f.width-18}v7H16v211H9Z" fill="#20170e" opacity=".18"/><rect width="${f.width}" height="245" fill="url(#room-grain)"/><path d="M0 116H${f.width}M0 227H${f.width}" stroke="url(#room-wood)" stroke-width="10"/><path d="M18 245v17 M${f.width-18} 245v17" stroke="${c.wood}" stroke-width="8"/>`:f.kind==='music'?`<rect y="108" width="${f.width}" height="42" rx="2" fill="url(#room-wood)" filter="url(#room-shadow)"/><rect y="108" width="${f.width}" height="42" fill="url(#room-grain)"/><path d="M0 108l8-6h${f.width-8}l-8 6Z" fill="${c.wood}"/><path d="M7 115h${f.width-14}M${f.width/2} 115v29" stroke="${c.paper}" opacity=".18"/><circle cx="${f.width/4}" cy="126" r="2" fill="${c.paper}" opacity=".6"/><circle cx="${f.width*.75}" cy="126" r="2" fill="${c.paper}" opacity=".6"/><path d="M15 150v24 M${f.width-15} 150v24" stroke="${c.wood}" stroke-width="7"/>`:f.kind==='notes'?`<rect width="${f.width}" height="145" fill="${dark?'#657062':'#bcb096'}"/><path d="M0 0h${f.width}v145H0z" fill="none" stroke="${c.wood}" stroke-width="5" filter="url(#room-shadow)"/>`:''}
      ${entries}${recordSamples}${!f.items.length&&!recordSamples?`<text x="${f.width/2}" y="70" text-anchor="middle" font-size="13" fill="${c.ink}" opacity=".65">${furnitureKinds[f.kind]}</text>`:''}</g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 720" role="group" aria-label="${esc(scene.title)}" style="font-family:system-ui,sans-serif">${roomDefinitions(c,dark)}${roomBackdrop(c,dark)}
    ${objects}${roomFurnishings(c,dark,scene,selected,exporting)}<path d="M60 635H964" stroke="${c.ink}" opacity=".17"/><text x="62" y="668" fill="${c.ink}" font-size="23" font-family="serif">${esc(short(scene.title,32))}</text><text x="63" y="693" fill="${c.ink}" opacity=".7" font-size="11">${esc(short(scene.subtitle,65))}</text><text x="960" y="666" text-anchor="end" fill="${c.ink}" opacity=".6" font-size="10" letter-spacing="2">留 藏</text><text x="960" y="689" text-anchor="end" fill="${c.ink}" opacity=".45" font-size="8" letter-spacing="1.5">A ROOM OF MY OWN</text></svg>`;
}
