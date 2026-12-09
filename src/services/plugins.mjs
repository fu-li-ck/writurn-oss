import { digest } from '../store.mjs';
import { check, manifest } from '../manifest.mjs';
import { bindingImpact, reviewPlugin, storedDataIssues } from '../plugin-review.mjs';
import { PAGE_LAYOUT, pluginRegistry } from '../../public/plugin-platform.js';
import { layoutDependencies } from '../../public/page-layout.js';
import { activationChanges, requirementMatches } from '../../public/plugin-dependencies.js';
import { companionPlan, companionRequirements } from '../../public/plugin-companions.js';
import { declarations } from '../../public/plugin-contracts.js';
import { createPluginSnapshots } from './plugin-snapshots.mjs';
import { createPluginVersions, pluginDataRows } from './plugin-versions.mjs';

export const OFFICIAL_ID_MESSAGE = '这个 ID 由留藏官方插件使用，请在插件中心创建变体或为自己的清单指定独立 ID';

// Account-local lifecycle service. Routes, UI and authoring previews share this
// boundary; dependencies are computed, never written back to user manifests.
export function createPlugins({db,official,references=[]}) {
  const officialIds=new Set(official.map(entry=>entry.spec.id));
  const snapshot = createPluginSnapshots(db);
  const plugins = owner => snapshot(owner).plugins;
  const registryFor = owner => snapshot(owner).registry;
  const versions = createPluginVersions({ db, official, snapshot });
  const insert = db.prepare('INSERT INTO plugins VALUES (?,?,?,1) ON CONFLICT(owner,id) DO NOTHING');
  function insertCompatible(owner, spec) {
    const issues = storedDataIssues(null, spec, pluginDataRows(db, owner, spec.id));
    check(!issues.length, issues[0]?.message || '已有收藏与清单不兼容', 409);
    check(insert.run(owner,spec.id,JSON.stringify(spec)).changes, '已安装同 ID 的插件，可以编辑已有清单', 409);
  }
  function applyCompanions(owner, plan) {
    for (const { id } of plan.install) insertCompatible(owner, official.find(entry => entry.spec.id === id).spec);
  }
  function review(owner,body,editId,installed=plugins(owner)) {
    const compared=body.references??[];
    check(Array.isArray(compared)&&compared.length<=8,'一次最多对照 8 份清单');
    const current=editId?installed.find(p=>p.id===editId):null;
    if(editId){check(current,'插件不存在',404);check(!officialIds.has(editId),'官方清单由留藏维护，请创建可编辑的变体',409);check(current.revision===body.revision,'插件清单已经更新，请关闭后重新打开清单',409);}
    if(officialIds.has(body.draft?.id))return {compatible:false,bundledReferences:[],diagnostics:[{severity:'error',code:'official-id-reserved',path:'/draft/id',message:OFFICIAL_ID_MESSAGE+'。',hint:'使用「创建变体」可保留来源版本，并生成独立 ID。'}]};
    const key = editId || body.draft?.id;
    const rows = typeof key === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(key) ? pluginDataRows(db, owner, key) : [];
    const baseline=body.includeBundled===true?[...official.filter(e=>e.spec.id!==editId),...references]:[];
    return {...reviewPlugin(body.draft,[...compared,...baseline.map(e=>e.spec)],installed,current,rows),bundledReferences:baseline.map(e=>e.file)};
  }
  function install(owner,input,withCompanions=false,expectedRevision) {
    const spec=manifest(input),serialized=JSON.stringify(spec);db.exec('BEGIN IMMEDIATE');
    try {
      if (expectedRevision !== undefined) check(expectedRevision === snapshot(owner).revision, '插件组合已经改变，请重新查看安装建议', 409);
      // Plan against exactly the state previewed before adding the root package.
      const extras = withCompanions ? companions(owner,spec.id) : null;
      insertCompatible(owner,spec);
      if(extras)applyCompanions(owner,extras);
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    return {plugin:{...spec,enabled:true,revision:digest(serialized)}};
  }
  function update(owner,id,body) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result=review(owner,{...body,references:[]},id),impact=bindingImpact(result.diagnostics);
      if(result.compatible&&impact.length&&body.confirmedImpact!==JSON.stringify(impact)){result.compatible=false;result.error='这次修改会改变现有视图绑定，请检查后确认。';}
      if(result.compatible){const {enabled,...spec}=result.plugin;versions.replace(owner,id,JSON.stringify(spec));}
      db.exec('COMMIT');return result;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function plan(owner,id,enabled) {
    check(typeof enabled==='boolean','请选择启用状态');
    const account=snapshot(owner), installed=account.plugins;
    check(installed.some(p=>p.id===id),'插件不存在',404);
    const before=account.registry,after=pluginRegistry(installed.map(p=>p.id===id?{...p,enabled}:p));
    const lostBindings=before.groupedViews.filter(v=>!after.groupedViews.some(next=>next.key===v.key)).map(v=>({provider:v.provider,type:v.type}));
    const fallbackLayouts=before.list(PAGE_LAYOUT).filter(l=>!layoutDependencies(before,l).length&&
      (!after.get(PAGE_LAYOUT,l.key)||layoutDependencies(after,l).length)).map(l=>l.key);
    const { plugins: states, cycles } = after.inspect();
    return {...activationChanges(before.inspect().plugins,states,cycles,id,enabled),lostBindings,fallbackLayouts,revision:account.revision};
  }
  function setEnabled(owner,id,body) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const preview=plan(owner,id,body.enabled);
      if(body.revision!==undefined)check(body.revision===preview.revision,'插件组合已经改变，请重新查看启停影响',409);
      db.prepare('UPDATE plugins SET enabled=? WHERE owner=? AND id=?').run(Number(body.enabled),owner,id);
      db.exec('COMMIT');return preview;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function inspect(owner) {
    const account=snapshot(owner);
    return {...account.registry.inspect(),revision:account.revision};
  }
  function companions(owner,id) {
    const account=snapshot(owner), installed=account.plugins,source=installed.find(p=>p.id===id)||official.find(e=>e.spec.id===id)?.spec;
    check(source,'插件不存在',404);
    const offers = declarations(source).map(entry => ({ ...entry, plugin: id }));
    const related = [];
    for (const consumer of installed.filter(p => p.id !== id)) {
      const matched = companionRequirements(consumer).filter(req => offers.some(entry => requirementMatches(entry,req)));
      if (matched.length) related.push({ id: consumer.id, name: consumer.name, required: matched.some(req => !req.optional) });
    }
    return {...companionPlan(source,installed,official.map(e=>e.spec)),related,revision:account.revision};
  }
  function installCompanions(owner,id,body) {
    db.exec('BEGIN IMMEDIATE');
    try {
      check(plugins(owner).some(p=>p.id===id),'请先安装此插件',404);
      const plan=companions(owner,id);
      check(body.revision===plan.revision,'插件组合已经改变，请重新查看工具建议',409);
      applyCompanions(owner,plan);db.exec('COMMIT');return plan;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  return {plugins,registryFor,versions,review,install,update,plan,setEnabled,inspect,companions,installCompanions};
}
