import { escapeHtml as escape } from './document-format.js';

export async function mountCloudSync(root,{request,refresh,notify,previewConnections=false}) {
  root.innerHTML='<p role="status">正在读取同步设置…</p>';
  let settings;
  try {settings=await request('/api/cloud-sync/settings');}catch(error){root.textContent=error.message;return;}
  if(!root.isConnected)return;
  root.innerHTML=`<p>选择 WebDAV、百度网盘或阿里云盘。百度／阿里可使用客户端同步目录，或配置自有开发者应用后浏览器授权直连。各设备使用同一网盘目录和同步加密口令；普通分享链接不能作为同步地址。</p>
    <p class="muted">开启自动同步后，收藏、修改、删除、草稿、插件和个人设置会自动交换；并发修改保留版本供选择。登录、分享权限、API 密钥与同步连接配置保留在本机。下方手动快照仍只接收新增内容。</p>
    <form data-cloud-form><label>网盘类型<select name="provider"><option value="webdav">通用 WebDAV</option><option value="baidu">百度网盘</option><option value="aliyun">阿里云盘</option></select></label>
    <section data-provider-panel hidden><label>接入方式<select name="mode"><option value="folder">客户端同步目录（简单）</option><option value="native">官方接口直连（需开发者应用）</option></select></label>
    <div data-folder-panel><p>先在网盘客户端登录，并配置一个可双向同步到其他电脑的专用目录。留藏只读写该目录内的加密交换文件，不需要网盘密码。目录是留藏服务所在电脑的路径。</p><label>同步目录绝对路径<input name="folder" placeholder="D:/网盘同步空间/留藏同步" autocomplete="off"></label><label class="checkbox"><input type="checkbox" name="bidirectional">已确认该目录在各设备自动上传和下载，不是仅备份上传</label><p class="muted">客户端必须保持运行。阿里云盘的单向备份目录只能上传，不能代替双向同步；没有双向工具时请选择官方直连。</p></div>
    <div data-native-panel hidden><p>使用自己的开发者应用，先填写应用信息，再点击浏览器授权。令牌与应用密钥在本机加密保存并自动续期，不使用公共测试密钥。</p><p>请在开放平台登记回调地址：<code data-callback></code></p><label>应用 ID / AppKey<input name="clientId" autocomplete="off"></label><label>应用密钥 / SecretKey<input name="clientSecret" type="password" autocomplete="off"></label><label data-app-name>百度应用目录名称<input name="appName" placeholder="与开放平台的应用目录名称一致"></label><div class="agent-actions"><button type="button" class="button secondary" data-cloud="authorize">浏览器授权</button><button type="button" class="button quiet" data-cloud="disconnect">解除本机授权</button></div><p data-native-status></p><a data-auth-link hidden target="_blank" rel="noopener noreferrer">打开官方授权页</a></div></section>
    <section data-webdav-panel><label>WebDAV 目录地址<input name="url" type="url" required maxlength="1000" value="${escape(settings.url)}" placeholder="https://dav.example.com/liucang/" autocomplete="off"></label>
    <label>用户名<input name="username" required maxlength="200" value="${escape(settings.username)}" autocomplete="off"></label>
    <label>网盘授权密码<input name="password" type="password" maxlength="4096" autocomplete="off" placeholder="使用网盘提供的 WebDAV 密码或应用密码"></label>
    </section><label>同步加密口令<input name="passphrase" type="password" minlength="12" maxlength="256" autocomplete="off" placeholder="至少 12 个字符，多台设备保持一致"></label>
    <p class="muted">保存目录只保存地址和用户名。开启自动同步将把两种密码加密保存在本机，以便后台运行；停用自动同步会清除已保存凭据。忘记同步口令将无法解密网盘内容。</p>
    <div data-webdav-only class="agent-actions"><button class="button secondary" type="button" data-cloud="save">保存目录设置</button><button class="button secondary" type="button" data-cloud="list">测试连接并列出快照</button><button class="button primary" type="button" data-cloud="upload">上传本机加密快照</button></div>
    <fieldset><legend>自动同步</legend><label>同步间隔（秒）<input name="interval" type="number" value="60" min="30" max="3600"></label><div class="agent-actions"><button class="button primary" type="button" data-cloud="auto-enable">开启／更新自动同步</button><button class="button secondary" type="button" data-cloud="auto-stop">停用自动同步并清除凭据</button><button class="button secondary" type="button" data-cloud="now">立即同步</button></div><p data-auto-status role="status"></p><p class="muted">多台设备使用同一专用目录和口令。服务运行时自动同步，浏览器可关闭；服务关闭期间不运行。重连后会继续处理离线修改。首次同步会合并两端已有内容，同名作品不会按标题去重。修改口令前请先停止其他设备，并在新目录重新配置。</p></fieldset>
    <section data-webdav-snapshots><label>选择网盘快照<select name="name"><option value="">先列出快照</option></select></label><button class="button secondary" type="button" data-cloud="preview">下载并预览</button></section>
    </form><section data-auto-conflicts></section><p data-cloud-status role="status"></p><section data-cloud-preview hidden><h3>接收预览</h3><p data-cloud-summary></p><ul data-cloud-conflicts></ul><p class="muted">确认后仅添加缺失数据；冲突保留本机内容。重复接收不会重复写入，同名作品不会按名称合并。确认时再次核对本机数据。</p><button type="button" class="button primary" data-cloud="commit">确认接收新增内容</button></section>`;
  const form=root.querySelector('form'),status=root.querySelector('[data-cloud-status]'),panel=root.querySelector('[data-cloud-preview]');
  let previewId='',busy=false,lastConflicts='',intervalInitialized=false,autoTicket=0;
  const updateProvider=()=>{
    const webdav=form.elements.provider.value==='webdav',native=form.elements.mode.value==='native';
    root.querySelector('[data-provider-panel]').hidden=webdav;
    for(const selector of ['[data-webdav-panel]','[data-webdav-only]','[data-webdav-snapshots]'])root.querySelector(selector).hidden=!webdav;
    root.querySelector('[data-folder-panel]').hidden=native;root.querySelector('[data-native-panel]').hidden=!native;
    root.querySelector('[data-app-name]').hidden=form.elements.provider.value!=='baidu';
    root.querySelector('[data-callback]').textContent=location.origin+'/cloud-sync/oauth/callback';
  };
  form.elements.provider.onchange=updateProvider;form.elements.mode.onchange=updateProvider;updateProvider();
  if(previewConnections) {
    root.insertAdjacentHTML('afterbegin','<p role="note">面试空间可以查看三种网盘的连接和同步设置。实际连接请在自己的电脑上运行回写。</p>');
    for(const control of root.querySelectorAll('button,input,select')) {
      if(control!==form.elements.provider && control!==form.elements.mode) control.disabled=true;
    }
    form.onsubmit=event=>event.preventDefault();
    return;
  }

  const updateAuto=async()=>{
    const ticket=++autoTicket;
    const value=await request('/api/cloud-sync/auto');
    const {connections}=await request('/api/cloud-sync/native');
    if(!root.isConnected||ticket!==autoTicket)return;
    root.querySelector('[data-native-status]').textContent=connections.map(c=>`${c.provider==='baidu'?'百度网盘':'阿里云盘'}：${c.connected?'已授权':'未授权'}`).join(' · ');
    root.querySelector('[data-auto-status]').textContent=`${value.active?'自动同步已开启':'自动同步已停用'} · ${value.busy?'正在同步 · ':''}${value.last?'最近成功：'+new Date(value.last).toLocaleString():'尚无成功记录'}${value.error?' · '+value.error:''} · ${value.conflicts.length} 处冲突`;
    if(!intervalInitialized){form.elements.interval.value=value.interval;if(['baidu','aliyun'].includes(value.provider)){form.elements.provider.value=value.provider;form.elements.mode.value=value.mode||'folder';form.elements.folder.value=value.folder||'';updateProvider();}intervalInitialized=true;}
    const signature=JSON.stringify(value.conflicts);
    if(signature===lastConflicts)return;lastConflicts=signature;
    root.querySelector('[data-auto-conflicts]').innerHTML=value.conflicts.length?`<h3>待处理冲突</h3><p>两个设备同时修改了同一记录。所有版本均保留，选择一个版本后会在下次同步传播。片段最多显示 2000 字符。</p>`+value.conflicts.map(c=>`<details><summary>${escape(c.title)} · ${escape(c.table)}</summary>${c.versions.map((v,i)=>`<article><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${escape(v.summary)}</pre><button class="button secondary" type="button" data-cloud="resolve" data-record="${escape(c.id)}" data-token="${escape(v.token)}">采用版本 ${i+1}${v.deleted?'（删除）':''}</button></article>`).join('')}</details>`).join(''):'';
  };
  await updateAuto().catch(error=>{status.textContent=error.message;});
  const poll=setInterval(()=>{if(!root.isConnected){clearInterval(poll);return;}if(!busy)void updateAuto().catch(()=>{});},5000);

  form.onsubmit=event=>{event.preventDefault();event.stopPropagation();};
  form.oninput=()=>{previewId='';panel.hidden=true;};
  root.onclick=async event=>{
    const operation=event.target.closest('[data-cloud]')?.dataset.cloud;
    if(!operation || busy)return;
    const webdav=form.elements.provider.value==='webdav';
    if(webdav && ['save','list','upload','preview','auto-enable'].includes(operation) && !['url','username'].every(k=>form.elements[k].reportValidity()))return;
    if(webdav && ['list','upload','preview','auto-enable'].includes(operation)&&!form.elements.password.value){status.textContent='请填写网盘授权密码';return;}
    if(['upload','preview','auto-enable'].includes(operation)&&!form.elements.passphrase.reportValidity())return;
    if(['upload','preview','auto-enable'].includes(operation)&&form.elements.passphrase.value.length<12){status.textContent='同步加密口令至少需要 12 个字符';return;}
    if(operation==='preview'&&!form.elements.name.value){status.textContent='请先列出并选择快照';return;}
    if(operation==='commit'&&!previewId){status.textContent='请先重新预览';return;}
    busy=true;++autoTicket;const controls=[...root.querySelectorAll('button,input,select')].map(el=>[el,el.disabled]);controls.forEach(([el])=>{el.disabled=true;});
    status.textContent='正在处理，请稍候…';
    const data=Object.fromEntries([...form.elements].filter(el=>el.name).map(el=>[el.name,el.type==='checkbox'?el.checked:el.value]));
    try {
      if(operation==='authorize') {
        const result=await request('/api/cloud-sync/native','POST',{provider:data.provider,clientId:data.clientId,clientSecret:data.clientSecret,appName:data.appName});
        const link=root.querySelector('[data-auth-link]');link.href=result.url;link.hidden=false;
        status.textContent='点击「打开官方授权页」完成登录，然后返回开启自动同步';form.elements.clientSecret.value='';
      }
      if(operation==='disconnect') {await request('/api/cloud-sync/native','DELETE',{provider:data.provider});await updateAuto();status.textContent='已移除本机授权；如需撤销平台权限，请在网盘授权管理中解除';}
      if(operation==='auto-enable') {await request('/api/cloud-sync/auto','PUT',{...data,active:true,interval:Number(data.interval)});await updateAuto();status.textContent='已开启后台自动同步，两种密码已在本机加密保存';}
      if(operation==='auto-stop') {await request('/api/cloud-sync/auto','PUT',{active:false});await updateAuto();status.textContent='已停用自动同步并清除保存的凭据';}
      if(operation==='now') {const result=await request('/api/cloud-sync/now','POST',{});await refresh();await updateAuto();status.textContent=`同步完成，${result.conflicts} 处冲突待处理。重新打开相关页面可查看同步内容。`;}
      if(operation==='resolve') {
        const button=event.target.closest('[data-record]');
        await request('/api/cloud-sync/resolve','POST',{id:button.dataset.record,token:button.dataset.token});await refresh();await updateAuto();status.textContent='冲突已处理，选择的版本将在下次同步传播';
      }
      if(operation==='save') {await request('/api/cloud-sync/settings','PUT',{url:data.url,username:data.username});status.textContent='已保存目录和用户名，密码未保存';}
      if(operation==='list') {
        const {files}=await request('/api/cloud-sync/list','POST',{url:data.url,username:data.username,password:data.password});
        form.elements.name.innerHTML=files.map(file=>`<option value="${escape(file.name)}">${escape(new Date(file.created).toLocaleString())} · ${escape(file.name)}</option>`).join('') || '<option value="">暂无快照</option>';
        previewId='';panel.hidden=true;status.textContent=`连接成功，找到 ${files.length} 个快照`;
      }
      if(operation==='upload') {
        const result=await request('/api/cloud-sync/upload','POST',data);
        const option=document.createElement('option');option.value=result.name;option.textContent=result.name;form.elements.name.prepend(option);form.elements.name.value=result.name;
        previewId='';panel.hidden=true;status.textContent='已上传独立加密快照；旧快照保留，可在其他实例读取。';
      }
      if(operation==='preview') {
        previewId='';panel.hidden=true;
        const result=await request('/api/cloud-sync/preview','POST',data);previewId=result.id;
        root.querySelector('[data-cloud-summary]').textContent=`快照包含 ${result.items} 条收藏。可新增 ${result.added} 条数据记录（含附件和关联），${result.conflicts.length} 处冲突。`;
        root.querySelector('[data-cloud-conflicts]').innerHTML=result.conflicts.slice(0,100).map(entry=>`<li>${escape(entry.title)} · ${escape(entry.table)}</li>`).join('');
        panel.hidden=false;status.textContent='预览完成，尚未写入；预览 10 分钟内有效';
      }
      if(operation==='commit') {
        const result=await request('/api/cloud-sync/commit','POST',{id:previewId});previewId='';panel.hidden=true;
        await refresh();status.textContent=`已接收 ${result.added} 条数据记录，保留 ${result.conflicts} 处本机冲突`;notify('网盘新增内容已接收');
      }
    }catch(error){status.textContent=error.message;}
    finally{busy=false;for(const [el,disabled] of controls)if(el.isConnected)el.disabled=disabled;}
  };
}
