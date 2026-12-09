import { DOCUMENT_FORMATS, PLAIN_TEXT } from './document-format.js';
import { dependencyState } from './plugin-dependencies.js';
import { contributionMatches, selectContribution } from './plugin-matching.js';
import { COLLECTION_TYPE, DOCUMENT_EDITOR, GROUPED_VIEW, THEME, declarations } from './plugin-contracts.js';
export * from './plugin-contracts.js';

export const DEFAULT_EDITOR_SCOPE = '*';
export const BASIC_EDITOR = Object.freeze({
  key: 'core/basic', name: '基础编辑器', formats: Object.keys(DOCUMENT_FORMATS), defaultFormat: PLAIN_TEXT, rows: 4, snippets: [],
});

export function editorChoices(registry) {
  return [BASIC_EDITOR, ...registry.list(DOCUMENT_EDITOR)];
}

export function resolveEditor(registry, preferences, type, format, override = '') {
  const editors = editorChoices(registry);
  let unavailable = '';
  for (const key of new Set([override, preferences[type], preferences[DEFAULT_EDITOR_SCOPE], BASIC_EDITOR.key])) {
    if (!key) continue;
    const editor = editors.find(entry => entry.key === key);
    if (editor && (!format || editor.formats.includes(format))) return { editor, unavailable };
    unavailable ||= registry.get(DOCUMENT_EDITOR, key, true)?.name || key;
  }
  return { editor: BASIC_EDITOR, unavailable };
}

export function pluginRegistry(plugins) {
  const dependencies = dependencyState(plugins, declarations);
  const { ready, waiting: waitingPlugins } = dependencies;
  const records = plugins.flatMap(plugin => declarations(plugin).map(entry => ({
    ...entry, key: `${plugin.id}/${entry.id}`, plugin: plugin.id, enabled: ready.has(plugin.id),
  })));
  const contracts = new Map();
  for (const record of records) {
    if (!contracts.has(record.contract)) contracts.set(record.contract, new Map());
    contracts.get(record.contract).set(record.key, record);
  }
  const list = (contract, includeDisabled = false) => {
    const matches = Array.from(contracts.get(contract)?.values() || []);
    return includeDisabled ? matches : matches.filter(record => record.enabled);
  };
  const get = (contract, key, includeDisabled = false) => {
    const record = contracts.get(contract)?.get(key);
    return includeDisabled || record?.enabled ? record : undefined;
  };
  const match = (contract, selector = {}, includeDisabled = false) => list(contract, includeDisabled)
    .filter(record=>contributionMatches(record,selector));
  const resolve = (contract, {preferred=[],...selector} = {}) => selectContribution(match(contract,selector),preferred);

  const types = list(COLLECTION_TYPE);
  const groupedViews = [];
  const waitingViews = [];
  for (const view of list(GROUPED_VIEW)) {
    const targets = [];
    for (const type of view.requires ? match(COLLECTION_TYPE,{role:view.requires.role}) : types) {
      const field = view.requires
        ? type.fields.find(field => field.kind === 'select' && field.role === view.requires.role)
        : type.key === `${view.plugin}/${view.type}` && type.fields.find(field => field.kind === 'select' && field.id === view.groupBy);
      if (!field) continue;
      targets.push({
        key: view.requires ? `${view.key}:${type.key}` : view.key,
        name: view.requires ? `${view.name} · ${type.name}` : view.name,
        provider: view.key, type: type.key, field,
      });
    }
    if (targets.length) groupedViews.push(...targets);
    else waitingViews.push(view);
  }
  const explain = id => dependencies.states.find(state=>state.plugin===id) || {plugin:id,status:'missing',requirements:[],cycle:[]};
  const inspect = () => ({version:1,plugins:dependencies.states,cycles:dependencies.cycles,
    contributions:records.map(({key,plugin,contract,enabled})=>({key,plugin,contract,enabled})),
    bindings:groupedViews.map(v=>({provider:v.provider,type:v.type,field:v.field.id})),
    waitingViews:waitingViews.map(v=>({key:v.key,role:v.requires?.role}))});
  return { list, get, match, resolve, explain, inspect, groupedViews, waitingViews, waitingPlugins };
}

export function groupByField(items, field) {
  const buckets = new Map(field.options.map(option => [option.id, { name: option.name, items: [] }]));
  const ungrouped = { name: '未分组', items: [] };
  for (const item of items) (buckets.get(item.fields[field.id]) ?? ungrouped).items.push(item);
  return [...buckets.values(), ungrouped];
}
