import { readdir, realpath, lstat, open, rename, unlink } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { randomUUID } from 'node:crypto';
import { check } from '../manifest.mjs';

export const JOURNAL_NAME=/^liucang-v1-([a-f0-9-]{36})-(\d{1,16})\.json$/;
export function latestJournals(files) {
  check(files.length<=10000,'同步目录文件过多，请归档历史文件后重试');
  const latest=new Map();
  for(const file of files){const match=JOURNAL_NAME.exec(file.name);if(!match)continue;const sequence=Number(match[2]);check(Number.isSafeInteger(sequence),'文件序号无效');if(sequence>(latest.get(match[1])?.sequence||-1))latest.set(match[1],{...file,sequence});}
  check(latest.size<=100,'同步设备数量超过上限');return [...latest.values()];
}
export async function folderStore(folder) {
  check(typeof folder==='string'&&isAbsolute(folder),'请选择留藏服务所在电脑上的绝对目录路径');
  check(!(await lstat(folder)).isSymbolicLink(),'同步目录不能是符号链接');
  const root=await realpath(folder);
  const pathFor=name=>{check(JOURNAL_NAME.test(name),'同步文件名无效');const path=join(root,name);check(!relative(root,path).startsWith('..'),'同步文件路径无效');return path;};
  return {root,
    list:async()=>latestJournals((await readdir(root,{withFileTypes:true})).filter(e=>e.isFile()).map(e=>({name:e.name}))),
    read:async file=>{
      const path=pathFor(file.name);check(!(await lstat(path)).isSymbolicLink(),'同步文件不能是符号链接');
      const handle=await open(path,'r');try{check((await handle.stat()).size<=64*1024*1024,'同步包超过 64 MB');return await handle.readFile('utf8');}finally{await handle.close();}
    },
    write:async(name,text)=>{
      const path=pathFor(name),temporary=join(root,'.liucang-'+randomUUID()+'.tmp');
      let handle;
      try{handle=await open(temporary,'wx',0o600);await handle.writeFile(text,'utf8');await handle.sync();await handle.close();handle=null;
        // The sequence is reserved before publishing, so this file is immutable.
        try{await lstat(path);check(false,'同名同步文件已存在');}catch(error){if(error.code!=='ENOENT')throw error;}
        await rename(temporary,path);
      }finally{await handle?.close();await unlink(temporary).catch(()=>{});}
    }
  };
}
