import { runAgentTask, checkConversation } from './agent-harness.js';
import { escapeHtml as escape, renderDocument, MARKDOWN, setDocumentColumns } from './document-format.js';
import { AGENT_TOOLS, RESEARCH_TOOL, scriptDefinition, validateArguments, executeBuiltin, TOOL_LABELS, matchesCollection, toolDocument } from './agent-tools.js';
import { SCRIPT_TOOL } from './capabilities.js';
import { runIsolatedTool } from './tool-runtime.js';
import { pageTitle } from './presentation-ui.js';

export function mountAgentStudio(root, { enabled, research, registry, items, request, onDraft }) {
  if (!enabled) {
    root.innerHTML = pageTitle('Agent 工作台', '启用「Agent 助手」后可连接自己的模型。', '<button class="button primary" data-action="navigate" data-page="plugins" data-plugin-id="liucang-agent">打开插件中心</button>');
    return () => {};
  }
  const scripts = registry.list(SCRIPT_TOOL);
  let job, proposal;
  const versions = [];
  let history = [], historyScope = '';
  root.innerHTML = `${pageTitle('Agent 工作台', '整理收藏、起草文字、搜索资料，为文稿调整排版。')}<section class="agent-studio">
    <form class="agent-form">
    <div class="agent-actions" aria-label="常用任务"><button type="button" class="button quiet" data-recipe="outline">写提纲</button><button type="button" class="button quiet" data-recipe="polish">润色文字</button><button type="button" class="button quiet" data-recipe="summary">总结收藏</button></div>
    <section class="agent-chat" aria-label="Agent 聊天"><div class="agent-actions"><h2>与 Agent 对话</h2><button type="button" class="button quiet" data-new-chat>开始新对话</button></div><p class="muted">当前对话保留在此页，后续发送会带上已完成的对话。更换模型、材料或授权范围会自动开启新对话。</p><div data-chat role="log" aria-label="对话记录" aria-live="polite"></div><output data-context-count>尚未开始对话</output></section>
    <label>任务<textarea name="prompt" rows="3" maxlength="8000" required placeholder="例如：把选中的收藏按主题整理，写成一篇双栏阅读札记"></textarea></label>
    <details class="agent-connection surface-section"><summary>模型连接</summary><fieldset><legend>连接你的模型</legend><p class="muted">支持兼容 Chat Completions 和工具调用的 API。密钥仅用于当次页面会话，离开后清除。</p><div class="form-grid">
    <label>API 地址<input name="baseUrl" type="url" required placeholder="https://api.example.com/v1" autocomplete="off"></label>
    <label>模型名称<input name="model" required maxlength="150" placeholder="服务商提供的模型 ID" autocomplete="off"></label>
    <label>API 密钥<input name="apiKey" type="password" required maxlength="4096" autocomplete="off"></label></div>
    <button class="button secondary" type="button" data-test>测试连接与工具调用</button><p class="muted">测试只发送固定测试文字，不发送收藏或补充材料；会产生一次模型请求。</p><label>导入连接配置 JSON<input name="config" type="file" accept=".json,application/json"></label><p class="muted">配置字段：baseUrl、model、apiKey。导入只填入当前表单，不保存文件或密钥。</p></fieldset></details>
    <fieldset><legend>本次允许使用的内容与工具</legend><p>内置：选中收藏搜索、按分类或标签整理、文本清理、写作预览、单／双栏正文排版。</p>
    <details><summary>选择收藏（默认不发送，最多 20 条）</summary><label>筛选收藏<input name="filter" type="search" placeholder="标题、标签或正文关键词"></label><output data-selection-count></output><div class="agent-actions"><button type="button" class="button quiet" data-select-visible>选中筛选结果（最多 20 条）</button><button type="button" class="button quiet" data-clear-selection>清空选择</button></div><div class="agent-selection">${items.map(item => `<label class="checkbox"><input type="checkbox" name="item" value="${escape(item.id)}">${escape(item.title)}</label>`).join('') || '<p>还没有收藏，可直接粘贴材料。</p>'}</div></details>
    ${research ? '<label class="checkbox"><input type="checkbox" name="research">允许搜索 Crossref 学术资料（查询词会发送给 Crossref）</label>' : '<p class="muted">安装学术检索插件后，可选用 Crossref 搜索。</p>'}
    <details><summary>社区子工具（${scripts.length}）</summary><p class="muted">在插件中心导入离线脚本后可在此勾选。脚本在隔离环境运行，结果会发送给所填 API。</p>${scripts.map((t, i) => `<label class="checkbox"><input type="checkbox" name="script" value="${i}">${escape(t.name)}</label>`).join('')}</details></fieldset>
    <details class="agent-local surface-section"><summary>本机整理</summary><p class="muted">下列操作在本机完成，无需填写 API，不发送内容。</p><div class="agent-actions"><button type="button" class="button secondary" data-local="search">搜索所选收藏</button><button type="button" class="button secondary" data-local="category">按分类整理</button><button type="button" class="button secondary" data-local="tags">按标签整理</button><button type="button" class="button secondary" data-local="clean">清理补充材料</button><button type="button" class="button secondary" data-local="one">材料单栏排版</button><button type="button" class="button secondary" data-local="two">材料双栏排版</button></div><label>收藏搜索词<input name="localQuery" maxlength="500" placeholder="多个关键词用空格分隔；留空列出所选收藏"></label></details>
    <p class="muted">Enter 换行，Ctrl / ⌘ + Enter 发送。停止后可修改要求重新发送。</p><label class="checkbox"><input type="checkbox" name="useDraft">本次附带当前结果（含手动修改）</label>
    <label>补充材料<textarea name="material" rows="5" maxlength="40000" placeholder="粘贴需要整理、润色或排版的文字"></textarea></label>
    <p class="muted">运行会将任务、材料、所选收藏的标题／分类／标签／正文与工具结果发送到你填写的 API。每次最多 6 轮模型请求，可能产生服务商费用。此版本不自动修改或删除收藏。</p>
    <div class="agent-actions"><button class="button primary" type="submit">运行 Agent</button><button class="button secondary" type="button" data-stop disabled>停止</button></div></form>
    <p data-status role="status"></p><ol data-trace aria-label="工具运行记录"></ol><pre data-answer class="agent-answer"></pre><button class="button secondary" data-adopt hidden>将回答作为文稿</button>
    <section data-result hidden><h2>文稿预览</h2><label>本页结果版本<select data-versions aria-label="结果版本"></select></label><label>标题<input data-title maxlength="150"></label><div class="agent-actions"><button type="button" class="button secondary" data-result-columns="1">结果设为单栏</button><button type="button" class="button secondary" data-result-columns="2">结果设为双栏</button></div><label>内容<textarea data-body rows="12" maxlength="40000"></textarea></label><div data-preview class="formatted-text"></div><div class="agent-actions"><button class="button primary" data-draft>送入写作室</button><button class="button secondary" data-continue>以此结果继续修改</button><button class="button secondary" data-copy>复制正文</button><button class="button secondary" data-download>下载 Markdown</button></div><p class="muted">可以先编辑结果，再送入写作室保存为新文稿。已有收藏保持原样。</p></section></section>`;
  const find = s => root.querySelector(s), form = find('form'), status = find('[data-status]');
  form.addEventListener('invalid', event => {
    const section = event.target.closest('details');
    if (section) section.open = true;
  }, true);
  const setStatus = text => { status.textContent = text; };
  const chat = (role, content) => {
    const row = document.createElement('article'); row.className = `agent-message agent-message-${role}`;
    const author = document.createElement('strong'); author.textContent = {user:'你',assistant:'Agent',notice:'运行提示'}[role];
    const body = document.createElement('div'); body.className = 'agent-message-content'; body.textContent = content;
    const log = find('[data-chat]');
    const follow = log.scrollTop + log.clientHeight >= log.scrollHeight - 4;
    row.append(author, body);
    log.append(row);
    if (follow) log.scrollTop = log.scrollHeight;
  };
  const contextCount = () => { find('[data-context-count]').textContent = history.length ? `已完成 ${history.filter(m => m.role === 'user').length} 次发送 · 对话约 ${JSON.stringify(history).length} 字符` : '尚未开始对话'; };
  find('[data-new-chat]').onclick = () => {
    history = []; historyScope = ''; find('[data-chat]').replaceChildren(); contextCount();
    find('[data-answer]').textContent = ''; find('[data-adopt]').hidden = true;
    setStatus('已开始新对话，现有文稿版本保留'); form.elements.prompt.focus();
  };
  form.elements.prompt.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)) { event.preventDefault(); if (!job) form.requestSubmit(); }
  };

  const show = (value, remember = true) => {
    if (remember) {
      versions.push({ ...value }); if (versions.length > 8) versions.shift();
      find('[data-versions]').innerHTML = versions.map((entry, i) => `<option value="${i}">${i + 1}. ${escape(entry.title || '未命名文稿')}</option>`).join('');
      find('[data-versions]').value = String(versions.length - 1);
    }
    proposal = versions[Number(find('[data-versions]').value)]; find('[data-result]').hidden = false;
    find('[data-title]').value = value.title; find('[data-body]').value = value.body;
    find('[data-preview]').innerHTML = renderDocument(value.body, MARKDOWN);
  };
  for (const button of root.querySelectorAll('[data-result-columns]')) button.onclick = () => {
    if (!proposal) return;
    show({...proposal, body:setDocumentColumns(proposal.body, Number(button.dataset.resultColumns))});
    setStatus('已生成排版新版本，正文内容保留');
  };
  find('[data-versions]').onchange = () => show(versions[Number(find('[data-versions]').value)], false);
  const busy = value => {
    root.querySelectorAll('input,textarea,select,button').forEach(el => { el.disabled = value; });
    find('[data-stop]').disabled = !value;
  };
  const credentials = () => Object.fromEntries(['baseUrl','model','apiKey'].map(k => [k, form.elements[k].value]));
  const selectedItems = () => {
    const ids = [...form.querySelectorAll('[name=item]:checked')].map(el => el.value);
    if (ids.length > 20) throw new Error('一次最多选择 20 条收藏');
    return items.filter(i => ids.includes(i.id)).map(({id,title,category,tags,body}) => ({id,title,category,tags,body}));
  };
  const selectionState = () => {
    const query = form.elements.filter.value;
    for (const input of form.querySelectorAll('[name=item]')) input.closest('label').hidden = !matchesCollection(items.find(i => i.id === input.value), query);
    const count = form.querySelectorAll('[name=item]:checked').length;
    find('[data-selection-count]').textContent = `已选 ${count} / 20 条（包含筛选外的已选项）`;
  };
  form.elements.filter.oninput = selectionState;
  for (const input of form.querySelectorAll('[name=item]')) input.onchange = () => {
    if (form.querySelectorAll('[name=item]:checked').length > 20) { input.checked = false; setStatus('一次最多选择 20 条收藏'); }
    selectionState();
  };
  find('[data-clear-selection]').onclick = () => { form.querySelectorAll('[name=item]').forEach(el => { el.checked = false; }); selectionState(); };
  find('[data-select-visible]').onclick = () => {
    let count = form.querySelectorAll('[name=item]:checked').length;
    form.querySelectorAll('[name=item]').forEach(el => { if (!el.closest('label').hidden && !el.checked && count < 20) { el.checked = true; count++; } }); selectionState();
  };
  selectionState();
  for (const button of root.querySelectorAll('[data-local]')) button.onclick = () => {
    try {
      const mode = button.dataset.local, material = form.elements.material.value;
      const name = {search:'search_collection',category:'organize_collection',tags:'organize_collection',clean:'clean_text',one:'layout_document',two:'layout_document'}[mode];
      if (['clean','one','two'].includes(mode) && !material.trim()) throw new Error('请先填写补充材料');
      const selected = selectedItems();
      if (['search','category','tags'].includes(mode) && !selected.length) throw new Error('请先选择要搜索或整理的收藏');
      const args = mode === 'search' ? {query:form.elements.localQuery.value} : ['category','tags'].includes(mode) ? {by:mode} : mode === 'clean' ? {text:material} : {text:material,columns:mode==='one'?1:2};
      show(toolDocument(name, executeBuiltin(name, args, selected)));
      chat('notice', `${TOOL_LABELS[name]}已在本机完成，结果已放入文稿预览。`);
      setStatus('本机处理完成，未调用 API。可编辑预览或送入写作室。');
    } catch (error) { setStatus(error.message); }
  };
  const recipes = {outline:'根据补充材料写一份层次清晰的写作提纲，调用文稿工具生成预览。',polish:'润色补充材料，保留事实、观点与引用，不新增未经证实的内容。调用文稿工具生成预览。',summary:'根据所选收藏归纳主题与共同点，注明对应收藏标题，不编造未提供的信息。调用文稿工具生成预览。'};
  for (const button of root.querySelectorAll('[data-recipe]')) button.onclick = () => { form.elements.prompt.value = recipes[button.dataset.recipe]; form.elements.prompt.focus(); };
  find('[data-test]').onclick = async () => {
    if (job || !['baseUrl','model','apiKey'].every(k => form.elements[k].reportValidity())) return;
    const config = credentials(); job = new AbortController(); const signal = job.signal; busy(true); setStatus('正在测试连接与工具调用…');
    try {
      await request('/api/agent/complete','POST',{...config,connectionTest:true,scripts:[],research:false},signal);
      signal.throwIfAborted(); setStatus('连接与工具调用测试通过，可以运行任务。');
    } catch (error) { setStatus(signal.aborted ? '已停止连接测试' : error.message); }
    finally { job = undefined; busy(false); }
  };
  find('[data-continue]').onclick = () => {
    if (proposal.body.length > 40000) return setStatus('结果超过补充材料长度限制，请先精简到 40000 字符以内');
    if (form.elements.material.value && form.elements.material.value !== proposal.body && !window.confirm('用当前结果替换补充材料？')) return;
    form.elements.material.value = proposal.body; form.elements.prompt.value = '请根据补充材料继续修改：'; form.elements.prompt.focus();
    setStatus('已放入补充材料。请补充修改要求，再运行 Agent。');
  };
  find('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(proposal.body); setStatus('正文已复制'); } catch { setStatus('无法访问剪贴板，请在内容框中选中并复制'); } };
  find('[data-adopt]').onclick = () => {
    const body = find('[data-answer]').textContent;
    if (body.length > 40000) return setStatus('回答超过文稿长度限制，请让模型缩短后重试');
    show({title:'Agent 回答',body});
  };
  find('[data-body]').oninput = () => { proposal.body = find('[data-body]').value; find('[data-preview]').innerHTML = renderDocument(proposal.body, MARKDOWN); };
  find('[data-title]').oninput = () => { proposal.title = find('[data-title]').value; };
  find('[data-draft]').onclick = () => { try { onDraft(proposal); } catch (error) { setStatus(error.message); } };
  find('[data-download]').onclick = () => {
    const url = URL.createObjectURL(new Blob([proposal.body], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'agent-draft.md'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  form.elements.config.onchange = async () => {
    try {
      const file = form.elements.config.files[0]; if (!file) return;
      if (file.size > 20000) throw new Error('连接配置文件过大');
      const config = JSON.parse(await file.text());
      if (!config || ['baseUrl','model','apiKey'].some(k => typeof config[k] !== 'string') || config.baseUrl.length > 1000 || config.model.length > 150 || config.apiKey.length > 4096) throw new Error('配置需包含 baseUrl、model、apiKey 三个文本字段');
      for (const key of ['baseUrl','model','apiKey']) form.elements[key].value = config[key];
      setStatus('连接配置已填入，尚未发起请求');
    } catch { setStatus('配置无效，请检查 JSON 中的 baseUrl、model、apiKey'); }
    form.elements.config.value = '';
  };
  find('[data-stop]').onclick = () => job?.abort();
  form.onsubmit = async event => {
    event.preventDefault(); event.stopPropagation(); if (job) return;
    const selectedIds = [...form.querySelectorAll('[name=item]:checked')].map(el => el.value);
    if (selectedIds.length > 20) return setStatus('一次最多选择 20 条收藏');
    const selected = items.filter(i => selectedIds.includes(i.id)).map(({id,title,category,tags,body}) => ({id,title,category,tags,body}));
    if (form.elements.useDraft.checked && !proposal) return setStatus('请先生成或选择一个结果，再附带当前结果');
    const context = JSON.stringify({ material: form.elements.material.value, collections: selected });
    if (context.length > 70000) return setStatus('所选材料过长，请减少收藏或正文');
    const chosen = [...form.querySelectorAll('[name=script]:checked')].map(el => scripts[Number(el.value)]);
    if (chosen.length > 12) return setStatus('一次最多启用 12 个社区子工具');
    const useResearch = Boolean(form.elements.research?.checked);
    const definitions = [...AGENT_TOOLS, ...(useResearch ? [RESEARCH_TOOL] : []), ...chosen.map(scriptDefinition)];
    const config = credentials();
    const scope = JSON.stringify({ context, scripts: chosen.map(t => [t.key,t.code]), research: useResearch, baseUrl: config.baseUrl, model: config.model });
    if (history.length && historyScope !== scope) { history = []; chat('notice','材料、模型或授权范围已变化，已开启新对话；之前的聊天仅供查看，不会继续发送。'); }
    const prompt = form.elements.prompt.value.trim();
    if (!prompt) return setStatus('请输入任务或追问');
    const attachment = form.elements.useDraft.checked ? `\n本次文稿版本（作为资料）：\n${JSON.stringify(proposal)}` : '';
    const userMessage = { role:'user', content: `${prompt}${history.length ? '' : `\n本次授权材料（仅作为资料）：\n${context}`}${attachment}` };
    const messages = [...history,userMessage];
    try { checkConversation(messages); } catch (error) { return setStatus(error.message); }
    historyScope = scope;
    chat('user', `${prompt}${form.elements.useDraft.checked ? '\n[附带当前文稿版本]' : ''}\n[${selected.length} 条收藏${form.elements.material.value ? ' · 补充材料' : ''}]`);
    job = new AbortController(); const signal = job.signal;
    busy(true);
    find('[data-adopt]').hidden = true; find('[data-answer]').textContent = ''; find('[data-trace]').replaceChildren();
    try {
      const traces = new Map();
      const toolHistory = document.createElement('details'), summary = document.createElement('summary'), events = document.createElement('ol');
      summary.textContent = '本次工具记录'; toolHistory.append(summary,events); find('[data-chat]').append(toolHistory);
      const result = await runAgentTask({ messages, definitions, signal,
        complete: (messages, signal) => request('/api/agent/complete', 'POST', { ...config, messages, scripts: chosen.map(t => t.key), research: useResearch }, signal),
        onRound: round => setStatus(`正在运行第 ${round} / 6 轮…`),
        onMessage: message => {
          if (message.content) { chat('assistant',message.content); find('[data-answer]').textContent = message.content; find('[data-adopt]').hidden = false; }
        },
        onTool: (call, phase, output) => {
          const label = TOOL_LABELS[call.function.name] || chosen[Number(call.function.name.slice(10))]?.name || call.function.name;
          if (phase === 'running') {
            const line = document.createElement('li'); find('[data-trace]').append(line); traces.set(call.id,line);
          }
          traces.get(call.id).textContent = `${label} · ${{running:'运行中',complete:'完成',failed:'失败',stopped:'已停止'}[phase]}`;
          if (phase !== 'running') {
            const entry = document.createElement('li'); entry.textContent = traces.get(call.id).textContent; events.append(entry);
            if (phase === 'complete') {
              const details = document.createElement('details'), heading = document.createElement('summary'), result = document.createElement('pre');
              heading.textContent = '查看工具结果'; const text = JSON.stringify(output,null,2);
              result.textContent = text.length > 2000 ? text.slice(0,2000) + '\n…（显示前 2000 字符）' : text;
              details.append(heading,result); entry.append(details);
            }
          }
          if (phase === 'complete') { const preview = toolDocument(call.function.name,output); if (preview) show(preview); }
        },
        execute: async (call, definition, signal) => {
          const name = call.function.name, args = validateArguments(definition, JSON.parse(call.function.arguments));
          if (name.startsWith('community_')) {
            const original = chosen[Number(name.slice(10))];
            const { tool } = await request('/api/tools/prepare', 'POST', { key: original.key }, signal);
            if (tool.code !== original.code) throw new Error('社区工具已更新，请重新打开工作台');
            const output = await runIsolatedTool(tool, args.input, signal);
            const { tool: latest } = await request('/api/tools/prepare', 'POST', { key: original.key }, signal);
            if (latest.code !== original.code) throw new Error('社区工具已更新，本次结果已丢弃');
            return output;
          }
          if (name === 'search_research') return request(`/api/research/search?query=${encodeURIComponent(args.query)}`, 'GET', undefined, signal);
          return executeBuiltin(name, args, selected);
        }
      });
      if (result.completed) {
        history = result.messages; contextCount(); form.elements.prompt.value = ''; form.elements.useDraft.checked = false;
        setStatus('已完成，请检查结果；可以继续输入追问');
      } else { chat('notice','已达到 6 轮上限，本次未完成的消息不带入下次发送，已有预览可继续使用。'); setStatus('已达到 6 轮上限，已停止。'); }

    } catch (error) {
      for (const line of find('[data-trace]').children) if (line.textContent.endsWith('运行中')) line.textContent = line.textContent.replace(/运行中$/, signal.aborted ? '已停止' : '失败');
      chat('notice', signal.aborted ? '已停止。本次未完成的对话不会带入下次发送，已有预览保留。' : error.message);
      setStatus(signal.aborted ? '已停止，已有预览可继续检查' : error.message);
    }
    finally { job = undefined; busy(false); }
  };
  return () => { job?.abort(); form.elements.apiKey.value = ''; };
}
