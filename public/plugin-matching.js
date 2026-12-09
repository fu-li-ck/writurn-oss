import { COLLECTION_TYPE } from './plugin-contracts.js';
import { catalogForType } from './catalog-contract.js';
import { requirementMatches } from './plugin-dependencies.js';

// Explicit semantic selectors; titles, translated labels and installation order
// never determine compatibility. Trusted host executors remain host-owned.
export function contributionMatches(record, selector = {}) {
  if (!requirementMatches(record,{contract:record.contract,...selector})) return false;
  if(selector.role&&!record.fields?.some(f=>f.kind==='select'&&f.role===selector.role))return false;
  if(selector.kind&&(record.contract!==COLLECTION_TYPE||catalogForType(record)?.kind!==selector.kind))return false;
  if(selector.formats&&!selector.formats.every(format=>record.formats?.includes(format)))return false;
  return true;
}

export function selectContribution(candidates, preferred = []) {
  const skipped=[];
  for(const key of preferred.filter(Boolean)) {
    const record=candidates.find(c=>c.key===key);
    if(record)return {status:'selected',record,candidates,skipped};
    skipped.push(key);
  }
  if(candidates.length===1)return {status:'selected',record:candidates[0],candidates,skipped};
  return {status:candidates.length?'ambiguous':'unavailable',candidates,skipped};
}
