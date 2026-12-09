import { isDeepStrictEqual } from 'node:util';
import { COLLECTION_TYPE, DOCUMENT_EDITOR, GROUPED_VIEW, PAGE_LAYOUT, declarations, pluginRegistry } from '../public/plugin-platform.js';
import { DOCUMENT_FORMATS } from '../public/document-format.js';
import { layoutDependencies } from '../public/page-layout.js';
import { fieldValues, manifest } from './manifest.mjs';

const issue = (severity, code, path, message, hint) => ({ severity, code, path, message, hint });
const packageId = key => key.split('/')[0];
export const bindingImpact = diagnostics => diagnostics.filter(issue => ['binding-removed', 'binding-changed', 'dependent-unavailable'].includes(issue.code));

function parse(input, path, diagnostics) {
  try { return manifest(input); }
  catch (error) {
    if (error.status !== 400) throw error;
    diagnostics.push(issue('error', 'invalid-manifest', path + (error.path || ''), error.message, '按宿主契约修正清单后重新检查。'));
    return null;
  }
}

export function storedDataIssues(current, draft, rows) {
  const diagnostics = [];
  if (!rows.length) return diagnostics;
  const before = pluginRegistry(current ? [current] : []);
  const after = pluginRegistry([draft]);
  const problems = new Map();
  for (const row of rows) {
    if (problems.has(row.type)) continue;
    const oldType = before.get(COLLECTION_TYPE, row.type, true);
    const newType = after.get(COLLECTION_TYPE, row.type, true);
    const saved = JSON.parse(row.fields);
    if (!newType) {
      problems.set(row.type, '新清单删除了此类型');
      continue;
    }
    const changed = Object.keys(saved).find(id => {
      const oldField = oldType?.fields.find(field => field.id === id);
      const newField = newType.fields.find(field => field.id === id);
      return !newField || (oldField && oldField.kind !== newField.kind);
    });
    if (changed) {
      problems.set(row.type, `已有值的字段 ${changed} 被删除或变更类型`);
      continue;
    }
    // A draft can legitimately be incomplete. Only protect values already typed
    // and validate choices whose definition actually changed.
    if (row.draft) {
      const invalidChoice = newType.fields.find(field => field.kind === 'select' && saved[field.id] &&
        (!oldType || oldType.fields.find(f => f.id === field.id)?.options?.some(option => option.id === saved[field.id])) &&
        !field.options.some(option => option.id === saved[field.id]));
      if (invalidChoice) problems.set(row.type, '草稿已选择的选项在新定义中不存在');
      continue;
    }
    try { fieldValues(saved, newType.fields); }
    catch (error) {
      if (error.status !== 400) throw error;
      problems.set(row.type, error.message);
    }
  }
  for (const [type, problem] of problems) {
    diagnostics.push(issue('error', 'stored-data-incompatible', draft.manifestVersion === 2 ? '/draft/contributes' : '/draft/types',
      `${type} 的收藏或草稿无法使用新定义。${problem}。`, '保留原类型、已有字段和使用过的选项，新增字段可先设为非必填。'));
  }
  return diagnostics;
}

export function reviewPlugin(draftInput, references, installed, current = null, rows = []) {
  const diagnostics = [];
  const draft = parse(draftInput, '/draft', diagnostics);
  if (!draft) return { diagnostics, compatible: false };

  if (current ? draft.id !== current.id : installed.some(plugin => plugin.id === draft.id)) {
    diagnostics.push(issue('error', 'package-id-conflict', '/draft/id', current ? '修改清单时插件 ID 必须保持原值。' : `已安装同 ID 的插件 ${draft.id}。`,
      current ? '恢复原插件 ID，或另存为新的插件。' : '修改 ID 以另行安装，或打开已安装插件的清单进行编辑。'));
    return { diagnostics, compatible: false };
  }
  const plugin = { ...draft, enabled: current?.enabled ?? true };
  diagnostics.push(...storedDataIssues(current, plugin, rows));

  const next = [...installed.filter(candidate => candidate.id !== draft.id), plugin];
  const live = pluginRegistry(next);
  const prior = pluginRegistry(installed);
  for (const view of prior.groupedViews) {
    const replacement = live.groupedViews.find(candidate => candidate.key === view.key);
    if (!replacement) diagnostics.push(issue('warning', 'binding-removed', '/draft', `保存后视图 ${view.provider} 将无法用于 ${view.type}。`, '保留旧视图与它要求的字段角色，可继续使用原绑定。'));
    else if (replacement.field.id !== view.field.id) diagnostics.push(issue('warning', 'binding-changed', '/draft',
      `视图 ${view.provider} 在 ${view.type} 上将由 ${view.field.id} 改用 ${replacement.field.id}。`, '已有档位仍在原字段。保留原字段角色，可以继续按原档位分组。'));
  }
  for (const view of live.waitingViews.filter(entry => entry.plugin === draft.id)) {
    if (!view.requires) continue;
    const index = draft.contributes?.findIndex(entry => entry.contract === GROUPED_VIEW && entry.id === view.id);
    diagnostics.push(issue('warning', 'waiting-for-provider', `/draft/contributes/${index}/requires/role`,
      `${view.name} 在当前账户等待 ${view.requires.role} 角色的选择字段。`, '启用兼容的收藏类型，或修正视图的角色。此状态允许保存。'));
  }
  for (const layout of prior.list(PAGE_LAYOUT)) {
    if (layoutDependencies(prior, layout).length) continue;
    const replacement = live.get(PAGE_LAYOUT, layout.key);
    if (!replacement || !isDeepStrictEqual(layout.target, replacement.target) || layoutDependencies(live, replacement).length) {
      diagnostics.push(issue('warning', 'binding-removed', '/draft', `保存后页面布局 ${layout.key} 可能无法用于原页面。`, '保留布局目标和所需字段，可继续使用原设置。'));
    }
  }

  const byId = new Map(next.map(entry => [entry.id, entry]));
  const compared = new Set();
  for (const [index, input] of references.entries()) {
    const path = `/references/${index}`;
    const reference = parse(input, path, diagnostics);
    if (!reference) continue;
    if (reference.id === draft.id && isDeepStrictEqual(draft, reference)) continue;
    const existing = byId.get(reference.id);
    if (reference.id === draft.id || (existing && !isDeepStrictEqual(manifestCopy(existing), reference))) {
      diagnostics.push(issue('error', 'reference-id-conflict', `${path}/id`, `对照清单 ${reference.id} 与另一份同 ID 的清单内容不同。`, '选择要对照的版本，或给独立插件使用不同 ID。'));
      continue;
    }
    compared.add(reference.id);
    byId.set(reference.id, { ...reference, enabled: true });
  }

  const scenario = pluginRegistry([...byId.values()].map(entry => entry.id === draft.id ? { ...entry, enabled: true } : entry));
  for (const waiting of live.waitingPlugins) {
    const owned = waiting.plugin === draft.id;
    if (!owned && prior.waitingPlugins.some(entry => entry.plugin === waiting.plugin)) continue;
    diagnostics.push(issue('warning', owned ? 'dependency-unavailable' : 'dependent-unavailable', '/draft/requires',
      `${waiting.plugin} 等待 ${waiting.missing.map(entry => [entry.contract,entry.plugin,entry.contribution,entry.capability].filter(Boolean).join(' / ')).join('、')}，当前不会运行。`,
      '启用提供相同版本契约的插件。循环依赖也会等待；先让底层提供者独立运行。'));
  }
  for (const waiting of scenario.waitingPlugins.filter(entry => entry.plugin === draft.id)) {
    diagnostics.push(issue('warning', 'reference-dependency-unavailable', '/draft/requires', '加入对照清单后，依赖仍未满足。',
      '核对契约版本、指定的插件 ID 和循环依赖。对照清单不会自动安装。'));
  }
  for(const dependency of live.explain(draft.id).requirements.filter(r=>r.requirement.optional&&r.status!=='ready')) {
    diagnostics.push(issue('info','optional-dependency-unavailable','/draft/requires',
      `可选能力 ${[dependency.requirement.contract,dependency.requirement.capability,dependency.requirement.contribution].filter(Boolean).join(' / ')} 尚未可用，不阻止插件启用。`,
      '可以从依赖与识别页面查看提供者，按需安装或启用。'));
  }
  const bindings = scenario.groupedViews.filter(view => {
    const [provider, target] = [packageId(view.provider), packageId(view.type)];
    return (provider === draft.id && target !== draft.id) || (target === draft.id && provider !== draft.id);
  }).map(view => ({ provider: view.provider, type: view.type, field: view.field.id, comparisonOnly: !live.groupedViews.some(entry => entry.key === view.key) }));

  for (const layout of scenario.list(PAGE_LAYOUT)) {
    const owned = layout.plugin === draft.id;
    const type = layout.target.type;
    if (!owned && (!type || packageId(type) !== draft.id)) continue;
    const installedLayout = live.get(PAGE_LAYOUT, layout.key);
    const currentIssues = layoutDependencies(live, layout);
    const comparedIssues = layoutDependencies(scenario, layout);
    const index = owned ? draft.contributes.findIndex(entry => entry.contract === PAGE_LAYOUT && entry.id === layout.id)
      : draft.contributes?.findIndex(entry => entry.contract === COLLECTION_TYPE && entry.id === type.split('/')[1]);
    const path = index >= 0 ? `/draft/contributes/${index}` : '/draft';
    const issues = comparedIssues.length ? comparedIssues : currentIssues;
    for (const issueDetails of issues) {
      diagnostics.push(issue('warning', issueDetails.code, owned ? path + issueDetails.path : path, issueDetails.message,
        '补齐相应的收藏类型或字段后可启用布局。页面会在缺少依赖时显示内置布局。'));
    }
    if (!comparedIssues.length) bindings.push({ provider: layout.key, type: type || layout.target.surface, layout: layout.target.surface,
      comparisonOnly: !installedLayout || currentIssues.length > 0 });
  }

  for (const editor of scenario.list(DOCUMENT_EDITOR)) {
    const targets = scenario.list(COLLECTION_TYPE).filter(type => type.writing &&
      (editor.plugin === draft.id ? type.plugin !== draft.id : type.plugin === draft.id));
    for (const type of targets) {
      bindings.push({ provider: editor.key, type: type.key, formats: editor.formats,
        comparisonOnly: !(live.get(DOCUMENT_EDITOR, editor.key) && live.get(COLLECTION_TYPE, type.key)) });
    }
    const lacks = Object.keys(DOCUMENT_FORMATS).filter(format => !editor.formats.includes(format));
    if (editor.plugin === draft.id && lacks.length) {
      const index = draft.contributes.findIndex(entry => entry.contract === DOCUMENT_EDITOR && entry.id === editor.id);
      diagnostics.push(issue('warning', 'editor-format-fallback', `/draft/contributes/${index}/formats`,
        `「${editor.name}」不支持${lacks.map(format => DOCUMENT_FORMATS[format]).join('、')}。这些正文会使用后备编辑器。`, '如果工具确实支持这些格式，请加入 formats。宿主会保留原文与原格式。'));
    }
  }

  for (const reference of compared) {
    const target = byId.get(reference);
    for (const [provider, consumer] of [[draft, target], [target, draft]]) {
      const views = declarations(provider).filter(entry => entry.contract === GROUPED_VIEW && entry.requires);
      const types = declarations(consumer).filter(entry => entry.contract === COLLECTION_TYPE);
      for (const view of views) {
        for (const type of types) {
          const matched = type.fields.some(field => field.kind === 'select' && field.role === view.requires.role);
          if (matched) continue;
          const index = draft.contributes?.findIndex(entry => entry === (provider === draft ? view : type));
          const path = draft.manifestVersion === 2 ? `/draft/contributes/${index}/${provider === draft ? 'requires/role' : 'fields'}` : '/draft/types';
          diagnostics.push(issue('warning', 'role-mismatch', path,
            `${provider.id}/${view.id} 需要 ${view.requires.role}，${consumer.id}/${type.id} 未声明该选择字段角色。`,
            '如果希望两者组合，在兼容的选择字段上声明相同角色，或将视图改为匹配实际角色。'));
        }
      }
    }
  }

  return { plugin, compatible: !diagnostics.some(entry => entry.severity === 'error'), diagnostics, bindings, runtime:live.inspect(), comparisonRuntime:scenario.inspect() };
}

function manifestCopy({ enabled, revision, ...source }) {
  return source;
}
