import { declarations as defaultDeclarations } from './plugin-contracts.js';

export const requirementMatches = (entry, requirement) => entry.contract === requirement.contract &&
  (!requirement.plugin || entry.plugin === requirement.plugin) &&
  (!requirement.contribution || entry.id === requirement.contribution) &&
  (!requirement.capability || entry.capability === requirement.capability);

// Index once, then resolve a least fixed point: cycles cannot bootstrap themselves.
// Optional edges are reported but never participate in activation or cycle detection.
export function dependencyState(plugins, declarations = defaultDeclarations) {
  const packages = new Map(plugins.map(p => [p.id, p]));
  const index = new Map();
  for (const p of plugins) for (const entry of declarations(p)) {
    const record = { ...entry, plugin: p.id, key: `${p.id}/${entry.id}` };
    if (!index.has(entry.contract)) index.set(entry.contract, []);
    index.get(entry.contract).push(record);
  }
  for (const entries of index.values()) entries.sort((a,b)=>a.key.localeCompare(b.key));
  const candidates = req => (index.get(req.contract) || []).filter(entry=>requirementMatches(entry,req));
  const ready = new Set();
  const satisfied = req => candidates(req).some(entry=>ready.has(entry.plugin));
  let changed;
  do {
    changed = false;
    for (const p of plugins) if (p.enabled && !ready.has(p.id) &&
      (p.requires || []).every(req=>req.optional || satisfied(req))) {
      ready.add(p.id); changed = true;
    }
  } while (changed);

  const waiting = plugins.filter(p=>p.enabled&&!ready.has(p.id)).map(p=>({
    plugin:p.id, missing:(p.requires||[]).filter(req=>!req.optional&&!satisfied(req)),
  }));
  // SCCs identify actual cycles, rather than labeling all downstream consumers cyclic.
  let counter=0;const stack=[],onStack=new Set(),numbers=new Map(),low=new Map(),cycles=[];
  const edges = id => [...new Set((packages.get(id)?.requires||[]).filter(req=>!req.optional&&!satisfied(req))
    .flatMap(req=>candidates(req).filter(e=>packages.get(e.plugin)?.enabled&&!ready.has(e.plugin)).map(e=>e.plugin)))].sort();
  function visit(id) {
    numbers.set(id,counter);low.set(id,counter++);stack.push(id);onStack.add(id);
    for(const next of edges(id)) {
      if(!numbers.has(next)){visit(next);low.set(id,Math.min(low.get(id),low.get(next)));}
      else if(onStack.has(next))low.set(id,Math.min(low.get(id),numbers.get(next)));
    }
    if(low.get(id)!==numbers.get(id))return;
    const component=[];let node;do{node=stack.pop();onStack.delete(node);component.push(node);}while(node!==id);
    if(component.length>1||edges(id).includes(id))cycles.push(component.sort());
  }
  for(const {plugin} of waiting)if(!numbers.has(plugin))visit(plugin);
  const cycleFor = id => cycles.find(group=>group.includes(id)) || [];
  const requirements = p => (p.requires||[]).map(requirement=>{
    const all=candidates(requirement),active=all.filter(e=>ready.has(e.plugin));
    let status='ready';
    if(!active.length)status=!all.length?'missing':all.every(e=>!packages.get(e.plugin)?.enabled)?'disabled':
      cycleFor(p.id).length&&all.some(e=>cycleFor(p.id).includes(e.plugin))?'cycle':'blocked';
    return {requirement,status,candidates:all.map(e=>({key:e.key,plugin:e.plugin,enabled:Boolean(packages.get(e.plugin)?.enabled),ready:ready.has(e.plugin)})),providers:active.map(e=>e.key)};
  });
  const states=plugins.map(p=>({plugin:p.id,status:!p.enabled?'disabled':ready.has(p.id)?'ready':'waiting',
    cycle:cycleFor(p.id),requirements:requirements(p)}));
  const dependents = id => states.filter(p=>p.plugin!==id&&p.requirements.some(r=>r.candidates.some(e=>e.plugin===id))).map(p=>p.plugin);
  return {ready,waiting,states,cycles,dependents};
}

export function activationPlan(plugins, pluginId, enabled) {
  const before=dependencyState(plugins),after=dependencyState(plugins.map(p=>p.id===pluginId?{...p,enabled}:p));
  return activationChanges(before.states,after.states,after.cycles,pluginId,enabled);
}

export function activationChanges(previous, states, cycles, plugin, enabled) {
  const before = new Set(previous.filter(p => p.status === 'ready').map(p => p.plugin));
  const after = new Set(states.filter(p => p.status === 'ready').map(p => p.plugin));
  return { plugin, enabled, states, cycles,
    blocked: [...before].filter(id => id !== plugin && !after.has(id)),
    restored: [...after].filter(id => id !== plugin && !before.has(id)) };
}
