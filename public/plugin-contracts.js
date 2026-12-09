// Shared declaration protocol. This module has no UI or storage dependencies.
export const COLLECTION_TYPE = 'collection.type@1';
export const GROUPED_VIEW = 'collection.grouped-view@1';
export const THEME = 'appearance.theme@1';
export const PAGE_LAYOUT = 'appearance.layout@1';
export const DOCUMENT_EDITOR = 'document.editor@1';
export const SHARE_CARD = 'sharing.card@1';
export const BOOK_EXPORT = 'export.books@1';
export const COLLECTION_EXPORT = 'export.collections@1';
export const HOST_CAPABILITY = 'host.capability@1';
export const SCRIPT_TOOL = 'utility.script@1';
export const PRESENTATION_EXTENSION = 'presentation.extension@1';

export const ROOM_CONTRACT = 'collection.room@1';
export const ROOM_PLUGIN = 'liucang-room';

export const PLUGIN_PROTOCOL = Object.freeze({
  version:2,manifestVersions:[1,2],
  contracts:[COLLECTION_TYPE,GROUPED_VIEW,THEME,PAGE_LAYOUT,DOCUMENT_EDITOR,SHARE_CARD,BOOK_EXPORT,COLLECTION_EXPORT,HOST_CAPABILITY,SCRIPT_TOOL,ROOM_CONTRACT,PRESENTATION_EXTENSION],
  presentation:{apiVersions:[1],targets:['home','reader'],renderer:'validated-svg',execution:'isolated-worker',code:'AsyncFunction(input) -> frame',events:['start','activate','tick','resize','resume','motion'],input:['apiVersion','event','state','data','viewport','motion'],output:['nodes','state','animate','background','height'],nodeKinds:['rect','circle','text','image','line'],homeFields:['id','title','category','hasCover'],readerFields:['id','title','text'],stateCharacters:32768,outputCharacters:100000,maxTextCharacters:80000,maxHomeItems:60,permissions:['items.summary','document.text'],maxNodes:160,maxFps:24,fallback:'builtin'},
  dependencySelectors:['contract','plugin','contribution','capability','optional'],
  matchSelectors:['plugin','contribution','capability','role','kind','formats'],
  lifecycle:{catalog:'bundled',installPlan:'account-revision',updates:['bundled','custom-manifest'],
    restore:'previous-local-manifest',checks:['saved-items','saved-draft-fields','active-bindings'],apply:'preview-and-recheck'},
  rules:{contractVersions:'exact',optional:'non-blocking',ambiguous:'explicit-choice',nativeExecutors:'official-only',dataOwnership:'stable-type-id'},
});

export function declarations(plugin) {
  if (plugin.manifestVersion === 2) return plugin.contributes;
  return [['types', COLLECTION_TYPE], ['themes', THEME], ['views', GROUPED_VIEW]]
    .flatMap(([key, contract]) => (plugin[key] || []).map(entry => ({ ...entry, contract })));
}
