import { emptyRoom } from './room-scene.js';

export const roomCapacity = kind => kind === 'books' ? 8 : kind === 'films' ? 3 : 4;
export const roomOrders = { living: '正在读、看、听的优先', recent: '最近收藏优先', covers: '有封面的优先' };
export const roomStatuses = { '': '全部状态', active: '正在读 / 看 / 听', done: '已读 / 已看 / 已听', queued: '想读 / 想看 / 想听', none: '未设置状态' };
export function roomKind(item) {
  const type = item.type?.split('/').at(-1);
  if (type === 'book' || item.category === '书籍') return 'books';
  if (type === 'film' || item.category === '电影') return 'films';
  if (type === 'music' || item.category === '音乐') return 'music';
  if (type === 'essay' || ['随笔', '想法', '日记'].includes(item.category)) return 'notes';
  return '';
}
export function roomCandidates(items, { kind = '', status = '', tag = '', query = '', order = 'living' } = {}) {
  const byDate = (a,b) => String(b.recorded || b.created || '').localeCompare(String(a.recorded || a.created || ''));
  return items.filter(item => !item.demo && (!kind || roomKind(item) === kind) && (!status || item.status === status) &&
    (!tag || item.tags?.includes(tag)) && (!query || item.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())))
    .sort((a,b) => (order === 'living' ? Number(b.status === 'active') - Number(a.status === 'active') : 0) ||
      (order !== 'recent' ? Number(Boolean(b.cover)) - Number(Boolean(a.cover)) : 0) || byDate(a,b) || a.id.localeCompare(b.id));
}
export function arrangeRoom(items, { base, ...filters } = {}) {
  const scene = emptyRoom();
  if (base) for (const key of ['title','subtitle','theme']) scene[key] = base[key];
  if(base?.appearance)scene.appearance=structuredClone(base.appearance);
  if(base?.fixtures)scene.fixtures=structuredClone(base.fixtures);
  if(base?.decor)scene.decor=structuredClone(base.decor);
  for (const f of scene.furniture) f.items = roomCandidates(items, { ...filters, kind: f.kind }).slice(0,roomCapacity(f.kind)).map(item=>item.id);
  return scene;
}
