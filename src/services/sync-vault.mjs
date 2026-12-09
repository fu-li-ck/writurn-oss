import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { seal,unseal } from './lan-sync.mjs';

export function syncVault(path) {
  let key;
  if(path){
    try{key=readFileSync(path);}catch(error){
      if(error.code!=='ENOENT')throw error;
      mkdirSync(dirname(path),{recursive:true});
      try{writeFileSync(path,randomBytes(32),{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw error;}
      key=readFileSync(path);
    }
  }else key=randomBytes(32);
  if(key.length!==32)throw new Error('本机同步密钥无效，请恢复原密钥文件');
  return {lock:value=>JSON.stringify(seal(key,value)),unlock:value=>unseal(key,JSON.parse(value))};
}
