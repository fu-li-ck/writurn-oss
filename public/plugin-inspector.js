import { escapeHtml as e } from './document-format.js';
import { COLLECTION_TYPE, declarations } from './plugin-contracts.js';
import { catalogForType } from './catalog-contract.js';

const states={ready:'可用',waiting:'等待依赖',missing:'未安装匹配提供者',disabled:'提供者已停用',blocked:'上游依赖未就绪',cycle:'存在依赖环'};
const requirementText=r=>[r.contract,r.plugin,r.contribution,r.capability].filter(Boolean).join(' / ');
export function pluginDiagnostics(registry,plugin,companions) {
  const state=registry.explain(plugin.id);
  const requirements=state.requirements.map(r=>`<li><strong>${e(r.requirement.optional?'可选':'必需')}</strong> · <code>${e(requirementText(r.requirement))}</code><br>${e(states[r.status])}${r.candidates.length?` · ${r.candidates.map(c=>e(c.key)+(c.ready?'（可用）':c.enabled?'（等待上游）':'（停用）')).join('、')}`:''}</li>`).join('');
  const types=declarations(plugin).filter(c=>c.contract===COLLECTION_TYPE).map(c=>{
    const catalog=catalogForType({...c,key:`${plugin.id}/${c.id}`});
    return `<li>${e(c.name)}：${catalog?e({book:'书籍资料库',film:'电影资料库',music:'音乐资料库'}[catalog.kind]):'通用收藏'}${c.writing?' · 共用写作室':''}${c.fields.filter(f=>f.role).map(f=>` · ${e(f.role)} → ${e(f.name)}`).join('')}</li>`;
  }).join('');
  const bindings=registry.groupedViews.filter(v=>v.type.startsWith(plugin.id+'/')||v.provider.startsWith(plugin.id+'/'));
  return `<p><strong>${e(plugin.name)}</strong> · ${e(plugin.enabled?states[state.status]:'已停用')} · <code>${e(plugin.id)}</code></p>
    ${state.cycle.length?`<p>依赖环：${state.cycle.map(e).join(' ↔ ')}。可选依赖不阻止运行。</p>`:''}
    <h3>依赖与提供者</h3>${requirements?`<ul>${requirements}</ul>`:'<p>没有必需依赖，可独立启用。</p>'}
    <h3>自动识别</h3>${types?`<ul>${types}</ul>`:'<p>按声明的能力契约参与组合。</p>'}
    ${bindings.length?`<ul>${bindings.map(v=>`<li><code>${e(v.provider)}</code> → <code>${e(v.type)}</code> · ${e(v.field.name)}</li>`).join('')}</ul>`:''}
    ${companions.related?.length?`<h3>可使用本插件的已装插件</h3><ul>${companions.related.map(p=>`<li>${e(p.name)} · ${p.required?'匹配必需依赖':'可选配套'}</li>`).join('')}</ul>`:''}
    <h3>配套工具建议</h3><p>${companions.install.length?'可安装：'+companions.install.map(c=>e(c.name)).join('、'):'没有需要新增的确定配套工具。'}${companions.existing.filter(c=>!c.enabled).length?' 已停用的工具会保留停用状态。':''}</p>
    ${companions.unresolved.length?`<p>${companions.unresolved.map(r=>`${e(requirementText(r.requirement))}：${r.reason==='ambiguous'?'有多个提供者，需自行选择':'目录中没有匹配提供者'}`).join('<br>')}</p>`:''}
    <p class="muted">识别依据为契约版本、资料库声明和字段角色，不猜测标题或自动迁移收藏。个性化清单使用独立 ID；宿主联网、权限和数据写入仍由官方执行器负责。</p>`;
}

export function versionDetails(report) {
  const labels = { added: '新增', removed: '移除', changed: '调整' };
  const changes = report.changes.map(c => `<li>${labels[c.change]} · ${e(c.name || c.key)}</li>`).join('');
  const diagnostics = report.diagnostics.map(d => `<li><strong>${d.severity === 'error' ? '需处理' : '提示'}</strong> · ${e(d.message)}</li>`).join('');
  return `<p><strong>${e(report.name)}</strong> · v${e(report.from)} → v${e(report.to)}</p>
    <p>已核对 ${report.items} 条收藏和 ${report.drafts} 份已保存草稿。</p>
    ${changes ? `<ul>${changes}</ul>` : '<p>两份清单声明了相同的功能。</p>'}
    ${report.dependenciesChanged ? '<p>此版本调整了插件依赖。</p>' : ''}
    ${diagnostics ? `<ul>${diagnostics}</ul>` : ''}
    <p class="muted">${report.compatible ? '确认后切换此账户的插件清单，当前清单会成为本机恢复点。' : '请先处理上面列出的不兼容项。'}</p>`;
}
