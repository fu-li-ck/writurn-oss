import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CAPABILITIES, bundledListings } from '../public/capabilities.js';
import { companionPlan } from '../public/plugin-companions.js';
import { manifest } from './manifest.mjs';
import { digest } from './store.mjs';

// Only packages named in the release inventory may provide official features.
// Imported manifests never enter this catalog, even when they use the same name.
export function loadPluginCatalog(root) {
  const official = Array.from(bundledListings, ([url, options]) => {
    const file = url.slice('/plugins/'.length);
    const spec = manifest(JSON.parse(readFileSync(resolve(root, 'plugins', file), 'utf8')));
    return { file, spec, ...options };
  });
  const byId = new Map(official.map(entry => [entry.spec.id, entry]));
  if (byId.size !== official.length) throw new Error('官方目录中有重复的插件 ID');
  for (const [key, capability] of Object.entries(CAPABILITIES)) {
    const provider = byId.get(capability.id);
    if (provider?.file !== capability.file || !provider.spec.contributes.some(c => c.capability === key))
      throw new Error('官方目录缺少能力提供者 ' + key);
  }
  const specs = official.map(entry => entry.spec);
  const catalog = official.map(({ file, spec, group, entry, location, legacy = false }) => ({
    id: spec.id, name: spec.name, description: spec.description, version: spec.version, group, entry, location,
    revision: digest(JSON.stringify(spec)), manifestUrl: '/plugins/' + file, legacy,
    tool: spec.contributes.some(entry => entry.contract === 'host.capability@1'),
    companions: companionPlan(spec, [], specs).install,
  }));
  const catalogFor = installed => catalog.filter(entry => !entry.legacy || installed.some(p => p.id === entry.id));
  return { official, catalogFor, officialIds: new Set(byId.keys()), officialFiles: new Set(official.map(entry => entry.file)) };
}
