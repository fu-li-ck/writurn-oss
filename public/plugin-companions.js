import { CAPABILITIES, COMPANIONS } from './capabilities.js';
import { COLLECTION_TYPE, HOST_CAPABILITY, declarations } from './plugin-contracts.js';
import { catalogForType } from './catalog-contract.js';
import { requirementMatches } from './plugin-dependencies.js';

export function companionRequirements(plugin) {
  if(plugin.requires!==undefined)return plugin.requires;
  const names=new Set(COMPANIONS[plugin.id]||[]);
  for(const entry of declarations(plugin))if(entry.contract===COLLECTION_TYPE){
    const kind=catalogForType({...entry,key:`${plugin.id}/${entry.id}`})?.kind;
    if(kind)for(const name of COMPANIONS[{book:'liucang-books',film:'liucang-films',music:'liucang-music'}[kind]]||[])names.add(name);
    if(entry.writing)names.add('documents');
  }
  return [...names].map(capability=>({contract:HOST_CAPABILITY,capability,optional:true}));
}

// Planning is read-only. Only unambiguous bundled providers may be proposed for
// installation; disabled existing providers never get silently re-enabled.
export function companionPlan(plugin, installed, official) {
  const install=new Map(),existing=new Map(),unresolved=[],visited=new Set();
  const matches=(p,req)=>declarations(p).some(e=>requirementMatches({...e,plugin:p.id},req));
  function visit(p) {
    if(visited.has(p.id))return;visited.add(p.id);
    for(const requirement of companionRequirements(p)){
      const local=installed.filter(candidate=>candidate.id!==p.id&&matches(candidate,requirement));
      if(local.length){
        for(const candidate of local){
          existing.set(candidate.id,{id:candidate.id,name:candidate.name,enabled:Boolean(candidate.enabled)});
          if(candidate.enabled)visit(candidate);
        }
        continue;
      }
      const candidates=official.filter(candidate=>candidate.id!==p.id&&candidate.id!==plugin.id&&matches(candidate,requirement));
      if(candidates.length!==1){unresolved.push({consumer:p.id,requirement,reason:candidates.length?'ambiguous':'missing',candidates:candidates.map(c=>c.id)});continue;}
      const candidate=candidates[0];install.set(candidate.id,{id:candidate.id,name:candidate.name});visit(candidate);
    }
  }
  visit(plugin);return {install:[...install.values()].sort((a,b)=>a.id.localeCompare(b.id)),existing:[...existing.values()],unresolved};
}
