import { COLLECTION_TYPE, HOST_CAPABILITY, PAGE_LAYOUT, declarations } from './plugin-contracts.js';
import { catalogForType } from './catalog-contract.js';

// Pure authoring helper; the server still validates the result before installation.
export function createPluginVariant(source, { id, name = `我的${source.name.slice(0,46)}` }) {
  if(!id||id===source.id)throw new Error('变体需要独立 ID');
  if(declarations(source).some(e=>e.contract===HOST_CAPABILITY))throw new Error('宿主执行器不能复制为自定义实现；请声明依赖。');
  const {enabled,revision,...base}=structuredClone(source);
  const draft={...base,id,name,version:'1.0.0',derivedFrom:{id:source.id,version:source.version}};
  if(draft.contributes)draft.contributes=draft.contributes.map(entry=>{
    if(entry.contract===COLLECTION_TYPE&&!entry.catalog) {
      const catalog=catalogForType({...entry,key:`${source.id}/${entry.id}`});
      if(catalog)return {...entry,catalog};
    }
    if(entry.contract===PAGE_LAYOUT&&entry.target.type?.startsWith(`${source.id}/`))return {...entry,target:{...entry.target,type:id+entry.target.type.slice(source.id.length)}};
    return entry;
  });
  return draft;
}
