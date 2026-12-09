import { randomBytes, createHash,randomUUID } from 'node:crypto';
import { check,string } from '../manifest.mjs';
import { latestJournals } from './sync-folder.mjs';

export const NATIVE_DRIVES={baidu:{name:'百度网盘',authorize:'https://openapi.baidu.com/oauth/2.0/authorize',token:'https://openapi.baidu.com/oauth/2.0/token',scope:'basic,netdisk'},aliyun:{name:'阿里云盘',authorize:'https://openapi.alipan.com/oauth/authorize',token:'https://openapi.alipan.com/oauth/access_token',scope:'user:base,file:all:read,file:all:write'}};
export async function driveRequest(url,{method='POST',body,token,raw=false,form=false,headers={},redirects=0}={}) {
  const target=new URL(url);
  check(target.protocol==='https:'&&(!target.port||target.port==='443')&&!target.username&&!target.password&&/^(?:.*\.)?(?:baidu\.com|baidupcs\.com|alipan\.com|aliyundrive\.com|aliyundrive\.net|aliyundrive\.cloud|aliyuncs\.com)$/.test(target.hostname),'网盘返回了不支持的资源地址');
  let response;
  try { response=await fetch(url,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body instanceof FormData?{}:{'Content-Type':body instanceof Blob?'application/octet-stream':form?'application/x-www-form-urlencoded':'application/json'}),...headers},body:body===undefined?undefined:(body instanceof FormData||body instanceof Blob)?body:form?new URLSearchParams(body):JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(45000)});
  } catch { check(false,'网盘连接失败或超时，请检查网络后重试',502); }
  if([301,302,303,307,308].includes(response.status)&&method==='GET'&&!token&&redirects<5) {
    await response.body?.cancel();return driveRequest(new URL(response.headers.get('location'),target).href,{method,raw,headers,redirects:redirects+1});
  }
  check(response.ok,`网盘请求失败（HTTP ${response.status}），请检查授权、应用权限与服务状态`,502);
  const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;check(size<=64*1024*1024,'网盘响应超过 64 MB');chunks.push(chunk);}const text=Buffer.concat(chunks).toString('utf8');
  if(raw)return text;
  let result;try{result=JSON.parse(text);}catch{check(false,'网盘返回了无效 JSON',502);}
  check(!result.error&&!result.code&&(!result.errno||result.errno===0),'网盘拒绝请求，请核对应用权限、目录与授权状态',502);return result;
}

export function createNativeDrives({db,vault,enabled,request=driveRequest}) {
  db.exec('CREATE TABLE IF NOT EXISTS cloud_oauth(owner TEXT NOT NULL,provider TEXT NOT NULL,secret TEXT NOT NULL,PRIMARY KEY(owner,provider))');
  const pending=new Map(),refreshing=new Map();
  const load=(owner,provider)=>{const row=db.prepare('SELECT secret FROM cloud_oauth WHERE owner=? AND provider=?').get(owner,provider);check(row,'请先通过浏览器授权网盘',409);return vault.unlock(row.secret);};
  const save=(owner,provider,value)=>db.prepare('INSERT INTO cloud_oauth VALUES(?,?,?) ON CONFLICT(owner,provider) DO UPDATE SET secret=excluded.secret').run(owner,provider,vault.lock(value));
  async function exchange(provider,config,grant) {
    const result=await request(NATIVE_DRIVES[provider].token,{form:provider==='baidu',body:{client_id:config.clientId,client_secret:config.clientSecret,...grant}});
    check(typeof result.access_token==='string'&&typeof (result.refresh_token||config.refresh_token)==='string','授权未返回可续期凭据',502);
    return {...config,...result,expires:Date.now()+(Number(result.expires_in)||3600)*1000};
  }
  async function access(owner,provider) {
    const value=load(owner,provider);if(value.expires>Date.now()+120000)return value;
    const key=owner+provider;if(refreshing.has(key))return refreshing.get(key);
    const promise=exchange(provider,value,{grant_type:'refresh_token',refresh_token:value.refresh_token}).then(next=>{
      enabled(owner);check(load(owner,provider).connectionId===value.connectionId,'授权已改变，请重新同步',409);save(owner,provider,next);return next;
    }).finally(()=>refreshing.delete(key));refreshing.set(key,promise);return promise;
  }
  return {
    status:owner=>{enabled(owner);return Object.keys(NATIVE_DRIVES).map(provider=>{const exists=db.prepare('SELECT 1 FROM cloud_oauth WHERE owner=? AND provider=?').get(owner,provider);return {provider,connected:Boolean(exists),...(exists?{connectionId:load(owner,provider).connectionId}:{})};});},
    begin:(owner,input,origin)=>{
      enabled(owner);const spec=NATIVE_DRIVES[input.provider];check(spec,'请选择有效网盘');
      const clientId=string(input.clientId,200,'应用 ID',true),clientSecret=string(input.clientSecret,500,'应用密钥',true);
      const appName=input.provider==='baidu'?string(input.appName,100,'百度应用目录名称',true):'';
      check(!/[\\/\r\n]/.test(appName),'百度应用名称无效');
      const redirect=origin+'/cloud-sync/oauth/callback',state=randomBytes(32).toString('hex');
      for(const [id,entry] of pending)if(entry.expires<Date.now()||entry.owner===owner)pending.delete(id);
      check(pending.size<100,'授权请求过多',429);
      pending.set(state,{owner,provider:input.provider,config:{clientId,clientSecret,appName},redirect,expires:Date.now()+600000});
      const url=new URL(spec.authorize);for(const [key,value] of Object.entries({response_type:'code',client_id:clientId,redirect_uri:redirect,scope:spec.scope,state}))url.searchParams.set(key,value);
      return {url:url.href,redirect};
    },
    callback:async params=>{
      const entry=pending.get(params.state);check(entry&&entry.expires>Date.now(),'授权已过期，请重新发起',409);pending.delete(params.state);enabled(entry.owner);
      check(!params.error&&typeof params.code==='string'&&params.code.length<4000,'授权未完成，请重新尝试');
      const value=await exchange(entry.provider,entry.config,{grant_type:'authorization_code',code:params.code,redirect_uri:entry.redirect});enabled(entry.owner);save(entry.owner,entry.provider,{...value,connectionId:randomUUID()});return {connected:true};
    },
    disconnect:(owner,provider)=>{enabled(owner);check(NATIVE_DRIVES[provider],'网盘无效');db.prepare('DELETE FROM cloud_oauth WHERE owner=? AND provider=?').run(owner,provider);for(const [id,p] of pending)if(p.owner===owner&&p.provider===provider)pending.delete(id);return {};},
    store:async(owner,provider)=>{
      enabled(owner);const auth=await access(owner,provider);
      const call=(path,body)=>request('https://openapi.alipan.com'+path,{body,token:auth.access_token});
      if(provider==='aliyun') {
        const info=await call('/adrive/v1.0/user/getDriveInfo',{}),drive_id=info.default_drive_id||info.resource_drive_id||info.backup_drive_id;check(drive_id,'无法读取阿里云盘空间');
        let folder,rootMarker='',rootCount=0;
        do {const list=await call('/adrive/v1.0/openFile/list',{drive_id,parent_file_id:'root',limit:100,marker:rootMarker});folder=list.items?.find(i=>i.name==='留藏同步'&&i.type==='folder');rootMarker=list.next_marker;rootCount+=(list.items||[]).length;check(rootCount<=10000,'根目录文件过多，请整理后重试');}while(!folder&&rootMarker);
        folder ||= await call('/adrive/v1.0/openFile/create',{drive_id,parent_file_id:'root',name:'留藏同步',type:'folder',check_name_mode:'refuse'});
        check(folder.file_id,'无法创建同步目录');
        return {
          list:async()=>{let marker='',files=[];do{const result=await call('/adrive/v1.0/openFile/list',{drive_id,parent_file_id:folder.file_id,limit:100,marker});files.push(...(result.items||[]).filter(i=>i.type==='file'&&(!i.status||i.status==='available')).map(i=>({name:i.name,id:i.file_id})));marker=result.next_marker;check(files.length<=10000,'同步历史文件过多');}while(marker);return latestJournals(files);},
          read:async file=>{const value=await call('/adrive/v1.0/openFile/getDownloadUrl',{drive_id,file_id:file.id});return request(value.url,{method:'GET',raw:true});},
          write:async(name,text)=>{
            const bytes=Buffer.from(text),created=await call('/adrive/v1.0/openFile/create',{drive_id,parent_file_id:folder.file_id,name,type:'file',check_name_mode:'refuse',size:bytes.length,part_info_list:[{part_number:1}]});
            check(created.part_info_list?.[0]?.upload_url,'网盘未返回上传地址',502);
            await request(created.part_info_list[0].upload_url,{method:'PUT',body:new Blob([bytes]),raw:true});
            await call('/adrive/v1.0/openFile/complete',{drive_id,file_id:created.file_id,upload_id:created.upload_id});
          }
        };
      }
      const base='/apps/'+auth.appName;
      const api=async(method,params={},post)=>{const url=new URL('https://pan.baidu.com/rest/2.0/xpan/'+(method==='filemetas'?'multimedia':'file'));url.search=new URLSearchParams({method,access_token:auth.access_token,...params}).toString();return request(url.href,{method:post?'POST':'GET',form:true,body:post,headers:{'User-Agent':'pan.baidu.com'}});};
      return {
        list:async()=>{const files=[];let start=0;while(true){const value=await api('list',{dir:base,start:String(start),limit:'1000'});files.push(...(value.list||[]).map(i=>({name:i.server_filename,id:i.fs_id,path:i.path})));check(files.length<=10000,'同步历史文件过多');if((value.list||[]).length<1000)break;start+=1000;}return latestJournals(files);},
        read:async file=>{const value=await api('filemetas',{fsids:JSON.stringify([file.id]),dlink:'1'});const link=new URL(value.list?.[0]?.dlink);link.searchParams.set('access_token',auth.access_token);return request(link.href,{method:'GET',raw:true,headers:{'User-Agent':'pan.baidu.com'}});},
        write:async(name,text)=>{
          const bytes=Buffer.from(text),blocks=[];for(let start=0;start<bytes.length;start+=4194304)blocks.push(bytes.subarray(start,start+4194304));
          const block_list=JSON.stringify(blocks.map(b=>createHash('md5').update(b).digest('hex'))),path=base+'/'+name;
          const result=await api('precreate',{}, {path,size:String(bytes.length),isdir:'0',autoinit:'1',rtype:'0',block_list});
          if(result.return_type!==2)for(const part of result.block_list||blocks.map((_,i)=>i)){
            const url=new URL('https://d.pcs.baidu.com/rest/2.0/pcs/superfile2');url.search=new URLSearchParams({method:'upload',access_token:auth.access_token,type:'tmpfile',path,uploadid:result.uploadid,partseq:String(part)}).toString();
            const data=new FormData();data.set('file',new Blob([blocks[part]]),'part');await request(url.href,{body:data});
          }
          await api('create',{}, {path,size:String(bytes.length),isdir:'0',rtype:'0',block_list,uploadid:result.uploadid||''});
        }
      };
    }
  };
}
