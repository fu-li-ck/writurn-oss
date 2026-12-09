import { escapeHtml as escape } from './document-format.js';

export const GUIDE_STARTER = {
  manifestVersion: 2, id: 'my-exhibition-diary', name: '我的看展手记', version: '1.0.0',
  description: '独立的看展收藏类型，记录地点、日期与自己的感受。',
  contributes: [{ contract: 'collection.type@1', id: 'visit', name: '看展',
    fields: [{ id: 'venue', name: '展馆', kind: 'text' }, { id: 'visited', name: '参观日期', kind: 'date' },
      { id: 'return', name: '重访意愿', kind: 'select', options: [{ id: 'yes', name: '愿意重访' }, { id: 'once', name: '留在这次相遇' }] }] }],
};

const common = `我在为留藏制作用户侧插件。请根据我提供的清单、参考示例与开发者文档核对当前支持的能力，只输出可导入的完整 JSON 文件和简短操作说明，不修改宿主源码。交互展示可使用 presentation.extension@1，在隔离 Worker 中计算并返回经宿主校验的 SVG 场景；不能执行页面 DOM、任意 CSS、联网或 WebGL。请按 /api/plugins/contracts 与示例核对输入输出协议。需要新接口时，列出缺少的能力和当前可用的简化方案，不伪造已经支持的功能。保持已有插件、类型和字段 ID 的稳定；不要覆盖官方保留 ID。说明依赖、适用范围、安装步骤、兼容性检查和停用后的回退行为。`;
export const GUIDE_PROMPTS = {
  beginner: `我第一次使用编程 Agent，想制作一个留藏插件。我会提供插件 JSON 与文档摘录。请先用普通语言解释文件、插件清单、安装和检查的关系，再把任务分成我能逐步操作的小步骤。每一步说明应看到什么结果。不要让我修改留藏宿主源码，也不要读取无关目录或私人收藏。请先询问我想改变哪种使用体验。`,
  variant: `${common}\n\n这是从留藏“更多 → 创建变体 → 下载草稿”得到的独立变体清单。请保留其中的新插件 ID、类型 ID 和来源记录，给书籍增加“阅读地点”（文本）与“重读日期”（日期）字段，复用已有正文编辑能力。不要让变体接管原官方收藏，不删除旧字段。交付修改后的 JSON，并列出我在“检查清单”后应核对的事项。`,
  new: `${common}\n\n我想建立全新的“看展”分类，记录展馆、参观日期、重访意愿，用宿主已有正文记录感受。请以我提供的“看展手记”示例为起点，使用独立的插件和类型 ID。先交付最小可安装版本；不要额外生成服务器、网页应用或假装支持的依赖。说明如何添加第一件收藏、在文中引用它、设置分类封面和首页精选。`,
  layout: `${common}\n\n我想改变现有电影收藏的陈列方式，而不是新建电影类型。请使用已支持的 appearance.layout@1 声明，目标是原电影类型的收藏页；复用宿主打开条目与列表能力，窄屏要可用，停用后回到内置布局。先读取我提供的当前布局示例与文档；如果没有足够的协议说明，请向我要参考清单。不要注入任意 CSS 或动画脚本。`,
  advanced: `${common}\n\n我想制作【动态收藏首页／弹性翻页阅读器】。请以我提供的 floating-home.json 或 spring-reader.json 为起点，保持 apiVersion:1，目标分别为 home 或 reader，只申请对应的 items.summary 或 document.text 只读权限，fallback 必须为 builtin。代码是接收 input 的异步函数体，返回 nodes/state/animate；用 event.type 和 event.action 处理按钮，用 tick 的 dt 计算弹性动效，不能访问页面或网络。遵守输出节点数、状态大小和帧率限制，支持 input.motion:false。先交付可检查、可安装的最小版本，说明在首页或条目“扩展阅读”中显式选择的步骤。完整纸张网格、3D 光照等当前 SVG 接口无法实现的部分请列明，不修改宿主源码。`,
  repair: `${common}\n\n这是完整清单和留藏“检查清单／依赖与识别”的错误报告。我期望的行为是【填写】，实际看到的是【填写】。请先解释不兼容的位置与原因，再用最小修改修复。不要通过删除已有字段、改变类型 ID、伪造官方能力或取消必需依赖来消除报错。若涉及旧数据，先说明影响。交付完整 JSON、修改摘要和重新检查步骤。`,
};

const prompt = (key, label) => `<div class="guide-prompt"><div><strong>${label}</strong><button type="button" class="button quiet" data-action="guide-copy" data-key="${key}">复制提示词</button></div><pre tabindex="0">${escape(GUIDE_PROMPTS[key])}</pre></div>`;
const external = (url, title) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${title} ↗</a>`;
const step = (title, body) => `<li><strong>${title}</strong><p>${body}</p></li>`;
const chapter = (id, number, title, subtitle, body, open = false) => `<details class="guide-chapter" id="guide-${id}" ${open ? 'open' : ''}><summary><span class="guide-number">${number}</span><span><strong>${title}</strong><small>${subtitle}</small></span><span aria-hidden="true">＋</span></summary><div class="guide-chapter-body">${body}</div></details>`;

export function pluginGuide() {
  return `<article class="plugin-guide" aria-label="插件创作教程">
    <div class="guide-intro"><span class="guide-eyebrow">MAKE IT YOUR OWN</span><h2>从一个小改动，开始自己的留藏。</h2><p>不必先学会编程。先选一条路线，再把愿望、清单和检查结果交给 Agent。它负责生成文件，你负责判断体验是否符合自己。</p><div class="guide-routes"><a href="#guide-variant" data-action="guide-open" data-id="variant">修改官方插件 →</a><a href="#guide-new" data-action="guide-open" data-id="new">建立全新分类 →</a><a href="#guide-agent" data-action="guide-open" data-id="agent">第一次用 Agent →</a><a href="#guide-advanced" data-action="guide-open" data-id="advanced">物理动画与动态主页 →</a></div></div>
    ${chapter('start','01','先选对定制方式','设置、变体、新插件各自解决什么问题', `
      <div class="guide-table"><table><thead><tr><th>我想做什么</th><th>从哪里开始</th><th>当前范围</th></tr></thead><tbody>
      <tr><td>换分类封面、首页精选、题句与列表排版</td><td>首页／分类页／外观与阅读</td><td>内置设置即可，无需开发插件</td></tr>
      <tr><td>书籍多几个字段，单独管理一种收藏</td><td>官方卡片 → 更多 → 创建变体</td><td>新类型，与原官方收藏并存</td></tr>
      <tr><td>新建看展、户外或其他独立类型</td><td>新清单 → 检查 → 导入</td><td>自定义字段、主题与已有能力组合</td></tr>
      <tr><td>改变原书籍／电影列表的陈列</td><td>页面布局清单</td><td>作用于现有类型，无需复制原收藏</td></tr>
      <tr><td>交互翻页、动态收藏首页</td><td>查看第 6 节的交互展示示例</td><td>隔离计算与受限绘图；完整 3D 待扩展</td></tr></tbody></table></div>
      <p>清单是告诉留藏“提供什么、依赖什么”的 JSON 文件；导入不会自动赋予任意代码执行权限。插件中心负责安装和检查，外部编程 Agent 帮你制作清单。应用内的「Agent 工作台」目前用于整理与写作，并不是插件编译或发布工具。</p>`, true)}
    ${chapter('variant','02','创建官方插件的变体','例子：给书籍增加阅读地点与重读日期', `
      <ol class="guide-steps">${step('找到原版','在「发现插件」或「已安装」找到书籍，打开「更多 → 创建变体」。只有提供此按钮的官方卡片可走这条路线。')}
      ${step('取一个自己的名字','填写变体名称，系统已生成独立 ID 与来源记录。不要把它改回官方 ID。')}
      ${step('用表单加字段','展开「收藏字段模板」，选择类型，填字段名称，选择文本／数字／日期／网址／单选，再点「添加字段」。单选选项每行一个。留意未点“添加字段”的输入还不算保存。')}
      ${step('复杂修改交给 Agent','点「下载草稿」，把 JSON 文件与下方提示词交给 Agent。取回修改后的完整文件，在当前清单区域替换 JSON；或下载后通过「开发工具 → 导入插件」选择文件。')}
      ${step('检查并安装','点「检查清单」，查看依赖、字段及组合报告。解决错误后点「安装变体」。到「已安装」确认卡片标注“变体”，用“查看收藏”添加一件测试收藏。')}
      ${step('确认数据边界','变体是独立类型，不会自动搬走原书籍。只想换原收藏的外观，请用布局／主题。书籍版本、阅读记录、电影场次等专属能力目前并非对任意变体完全开放。保留官方插件用于原有数据。')}</ol>
      ${prompt('variant','给 Agent 的变体修改需求')}`)}
    ${chapter('new','03','制作一个全新的插件','先装一个最小的“看展手记”，再慢慢修改', `
      <p>下面的示例会创建独立“看展”分类，包含展馆、日期、重访意愿。它不需要另一个服务器，也不会给收藏自动加示例作品。</p>
      <div class="guide-actions"><button type="button" class="button secondary" data-action="guide-starter">载入看展示例</button><button type="button" class="button quiet" data-action="guide-download">下载示例 JSON</button></div>
      <ol class="guide-steps">${step('载入或导入','点「载入看展示例」直接进入清单编辑器；也可下载后从「开发工具 → 导入插件 → 选择清单文件」载入。')}
      ${step('先试原样安装','点「检查清单」，通过后点「安装插件」。在已安装卡片点「查看收藏」，添加一条看展记录。主页会出现对应分类，也可设置分类封面和“我的精选”。')}
      ${step('再改成自己的类型','将示例交给 Agent，描述需要的字段、选项和名称。创建第二个独立插件时使用新 ID；更新同一个插件时保留 ID，增加版本号并从该卡片“更多 → 编辑清单”更新。不要反复生成新 ID 来升级。')}
      ${step('连接到笔记','用现有写作室的正文引用功能插入这件收藏，点击链接应返回对应条目。字段、正文、封面和引用的保存仍由宿主处理。')}</ol>
      <p>想试其他方向：${external('/examples/personal-film-notes.json','电影手记清单')} · ${external('/examples/text-cleanup.json','离线段落整理脚本')}。离线脚本处理用户交给它的文本，不是可联网的任意页面插件。</p>
      ${prompt('new','给 Agent 的全新插件需求')}`)}
    ${chapter('agent','04','第一次使用国内编程 Agent','用中文提需求，得到一个可检查的 JSON 文件', `
      <p>可以从带可视化界面的 TRAE 或 Qoder CN 任选一个开始。两者都是外部工具，不与留藏账户自动互通。下面的入口于 2026-11-25 核对；界面、额度与价格以各自官方页面为准。</p>
      <div class="guide-agent-options"><section><h3>TRAE</h3><p>从 ${external('https://www.trae.cn/','官网')} 下载桌面端，安装并登录；建立一个只放插件文件的文件夹，在编程工作区打开它。可使用 Agent，较完整的多步任务可参考 SOLO。</p><p>${external('https://docs.trae.cn/ide_get-started-with-trae','官方快速开始')} · ${external('https://docs.trae.cn/ide_solo-mode','SOLO 模式说明')}</p></section>
      <section><h3>Qoder CN</h3><p>从 ${external('https://qoder.cn/','官网')} 进入国内版，按指引安装、登录并打开插件文件夹。使用 Agent 模式处理文件；只想先问问题时可用 Ask。旧资料中的 Quest 入口可能已调整。</p><p>${external('https://docs.qoder.cn/getting-started/individual-edition-quick-start','官方快速入门')} · ${external('https://docs.qoder.cn/user-guide/quest/agent-mode','Agent 模式说明')}</p></section></div>
      <ol class="guide-steps">${step('准备材料','新建“我的留藏插件”文件夹，放入下载的变体草稿或本页示例。把下方入门提示词、想改变的体验，以及开发者文档中相关章节一起交给 Agent。纯清单创作不需要打开整个留藏项目。')}
      ${step('先让它复述','输入“先用普通语言复述你理解的功能和当前能力限制，再生成文件”。提供具体例子，例如“我想记录每次看展的地点，而不是做票务系统”。')}
      ${step('让它实际保存文件','在能编辑文件的 Agent 模式里要求“在此文件夹保存为 my-plugin.json”。如果只返回代码，复制完整 JSON 到 UTF-8 文本文件，扩展名必须是 .json，不是 .json.txt；不要包含代码围栏。')}
      ${step('回留藏检查','导入文件，点“检查清单”。有错误就把完整报错和清单一起发回同一段 Agent 对话，让它修复后再检查。不要只转述“不能用”。')}
      ${step('先验收一个小目标','先加一件测试收藏，再检查字段、引用、刷新、停用与手机显示。确认后再扩展下一项。把“不好看”换成“标题太小、卡片过宽、手机按钮被挤出”等可观察的问题。')}</ol>
      <p>只把完成任务所需的清单与示例交给 Agent；无需给它私人数据库、登录信息或 API Key。普通云端聊天也能协助生成 JSON，但通常需要你手动保存文件。第一次可只做一个字段，不用安装模型或配置终端工具。</p>
      ${prompt('beginner','第一次对 Agent 说的话')}`)}
    ${chapter('compose','05','复用能力与组合检查','让插件一起工作，而不是复制所有功能', `
      <ol class="guide-steps">${step('先说复用目标','告诉 Agent 需要已有的正文编辑、主题、分组、资料库或布局能力，提供当前参考清单。优先复用，避免在每个插件里重做一套编辑器。')}
      ${step('检查所有来源','编辑清单时，已安装插件自动参与检查；在“对照其他来源的插件”勾选官方参考，也可加入其他作者的清单，最多 8 份。未安装的对照文件只是模拟检查，不会自动安装。')}
      ${step('读懂结果','结构或 ID 错误要修改清单；缺少必需依赖时安装／启用真正的提供者，或重新设计；多个候选时明确选择；可选依赖缺失应有简化路径。安装后若显示“等待依赖”，到卡片“依赖与识别”查原因。')}
      ${step('更新时保留身份','保留插件、类型和字段 ID，不删除仍在使用的必需字段。诊断通过代表声明与已知数据检查通过，不代表动画性能、联网服务或实际体验已经得到保证。')}
      ${step('验收回退','停用新插件后核对原收藏仍可查看、引用和导出；恢复启用后重查。若更新影响视图绑定，按应用提示核对并确认。不要靠删除旧数据让检查变绿。')}</ol>
      ${prompt('layout','只改变原收藏的陈列方式')}${prompt('repair','把检查结果交回 Agent 修复')}`)}
    ${chapter('advanced','06','制作动态首页与交互阅读器','新版宿主已提供隔离的交互展示接口', `
      <p>现在可以导入 <code>presentation.extension@1</code> 插件，在隔离线程中计算动画，再由宿主绘制经过检查的 SVG 画面。选择后才提供只读数据，随时可暂停或恢复内置显示。它与正文编辑器接口相互独立。</p>
      <div class="guide-actions"><button type="button" class="button secondary" data-action="guide-presentation" data-kind="floating-home">载入动态首页示例</button><button type="button" class="button secondary" data-action="guide-presentation" data-kind="spring-reader">载入弹性阅读器示例</button></div>
      <p>${external('/examples/floating-home.json','下载动态首页 JSON')} · ${external('/examples/spring-reader.json','下载弹性阅读器 JSON')}</p>
      <ol class="guide-steps">${step('安装并选择','载入示例、检查清单、安装。在首页“首页设置 → 首页展示”选择插件并点“应用选择”。阅读器从自己的条目“条目操作 → 扩展阅读”进入，在“阅读展示”选择插件并应用。安装本身不会自动接管界面。')}
      ${step('确认数据范围','动态首页读取最多 60 件收藏的标题、分类与封面，以及首页题句；不会收到笔记或评分。阅读器只读取当前打开这篇正文的前 8 万字符，过长有提示，可恢复内置查看完整原文。')}
      ${step('交给 Agent 修改','下载示例与下方提示词交给 Agent。让它改变排版、按钮或动效计算，并保留版本、权限与回退字段。无需改宿主源码或配置其他服务器。')}
      ${step('检查交互与回退','动态首页可以点条目；阅读器可以点击或用键盘翻页。检查“暂停动效”“恢复内置”、手机和系统减少动态效果。失控、超时或非法输出会停止线程并恢复内置。停用或更新插件后，已打开的展示也会定期核对并停止旧实例。')}</ol>
      <div class="guide-table"><table><thead><tr><th>可用能力</th><th>边界</th></tr></thead><tbody><tr><td>文字、矩形、圆、线、授权封面；按钮与翻页交互</td><td>只用经过校验的图形，不注入 HTML、CSS 或任意页面代码</td></tr><tr><td>Worker 计算弹性、惯性或时间变化，最高 24 帧／秒</td><td>离屏与后台暂停，无法直接加载 DOM 物理引擎或 WebGL 渲染器</td></tr><tr><td>收藏首页与单篇正文的替代展示</td><td>不改变编辑、存储与分享，完整 3D 纸张模拟及好友端自定义渲染仍未开放</td></tr></tbody></table></div>
      <p>旧的 home 布局声明仍不接管新首页；动态首页走新的交互展示契约。单篇阅读器显示自己的当前条目内容，暂不接管好友分享或电子书文件。阅读器示例演示的是二维弹性位移动效，并非完整物理纸张模型。</p>
      ${prompt('advanced','让 Agent 修改交互展示插件')}`)}
    ${chapter('future','07','面向后续扩展，今天如何写插件','现有规则与官方接口演进方向', `
      <p><strong>现在遵循：</strong>数据由宿主保管；插件使用独立且稳定的 ID；明确能力契约版本、必需和可选依赖；资料、正文与显示分离；跨插件组合走匹配和检查，不凭安装顺序接管。复用当前的共享能力，并为缺失能力保留普通文本或内置布局。</p>
      <p><strong>本轮已开放：</strong>交互展示 API v1，提供首页与单篇阅读挂载、只读授权、隔离计算、绘图校验、超时与输出限制、暂停及资源释放。协议可在 /api/plugins/contracts 查询，示例给出实际调用方式。<strong>后续仍由官方设计：</strong>完整 3D 渲染、更丰富的组件语义、跨客户端分享回退与新的权限类型；不提前发明接口字段。</p>
      <p>提交需求时可附一张草图、输入数据样例、预期操作和回退方式。无需带真实私人数据，也不用维护一份修改过的宿主。</p>`)}
    ${chapter('finish','08','安装、更新与遇到问题时的清单','把第一个版本做小，把结果检查清楚', `
      <ul class="guide-checklist"><li>卡片是否标为“变体”或“自定义”，而不是冒充官方？</li><li>新增分类与原分类是否各自可用，测试条目的字段与正文是否刷新后保留？</li><li>已有正文引用是否仍打开同一个条目，原笔记与评分是否保留？</li><li>打开“依赖与识别”和“开发工具 → 组合诊断”，是否有必需能力缺失？</li><li>手机、长标题、无封面、夜读和键盘操作是否可用？</li><li>停用后是否能读回原数据，恢复后是否正常？</li><li>发给别人前，清单是否只有功能声明、无私人数据和密钥？兼容性需在对方实例重新检查。</li></ul>
      <p><strong>常见情况：</strong>“导入失败”先确认 .json 与完整文件；“安装了但看不到”检查是否启用、是否等待依赖、主题／布局是否已在设置中选中；“变体里没有原收藏”属于独立类型的正常边界；“清单兼容但动效没出现”先核对是否已应用选择、动效是否暂停或受系统减少动态效果影响，再核对是否要求了尚未开放的能力。</p>
      <p>安装前保存一份旧清单，更新自定义插件用卡片“更多 → 编辑清单”。清单备份只保存功能配置，完整数据恢复还需要保留实例数据备份；目前没有一键插件版本回滚与自动迁移。源码细节交给 Agent 到实际仓库核对，${external('/docs','开发者文档')} 会区分已实现与预留能力。</p>`)}
  </article>`;
}


// The downloaded package contains the source of the selected version only.
function indexReadingMaterials(materials) {
  if (!Array.isArray(materials) || !materials.length) throw new Error('请提供选定的书影材料');
  const index = new Map();
  for (const item of materials) {
    if (!item || ![item.id, item.work, item.locator, item.text].every(hasText) || index.has(item.id)) {
      throw new Error('材料需要独立编号、作品名、出处和摘录');
    }
    index.set(item.id, item);
  }
  return index;
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function citation(item) {
  return '〔' + item.id + '〕《' + item.work + '》 · ' + item.locator;
}

function collectByWork({materials}) {
  const sources = indexReadingMaterials(materials);
  const works = new Map();
  for (const item of sources.values()) {
    if (!works.has(item.work)) works.set(item.work, ['### ' + item.work]);
    works.get(item.work).push(item.text, citation(item));
  }
  return [...works.values()].flat().join('\n\n');
}

function outlineByQuestion({question, materials, readings, moves}) {
  const index = indexReadingMaterials(materials);
  if (!hasText(question) || !Array.isArray(moves) || !moves.length) {
    throw new Error('请提供共同问题和拟讨论的段落');
  }
  if (!Array.isArray(readings)) throw new Error('请标出每份材料涉及的讨论角度');
  const evidence = new Map();
  for (const reading of readings) {
    if (!reading || !index.has(reading.source)) throw new Error('提纲引用了未提供的材料');
    if (!Array.isArray(reading.angles) || !reading.angles.every(hasText)) throw new Error('材料的讨论角度无效');
    for (const angle of reading.angles) {
      if (!evidence.has(angle)) evidence.set(angle, new Set());
      evidence.get(angle).add(reading.source);
    }
  }
  const lines = ['## ' + question];
  const used = new Set();
  for (const move of moves) {
    if (!move || !hasText(move.heading) || !hasText(move.point) || !hasText(move.angle)) {
      throw new Error('每段需要讨论角度、标题和待论证的判断');
    }
    const refs = [...(evidence.get(move.angle) || [])];
    refs.forEach(id => used.add(id));
    lines.push('### ' + move.heading, move.point, refs.length
      ? refs.map(id => '〔' + id + '〕').join(' ')
      : '待补证据 · 这一判断尚无对应材料。');
  }
  if (used.size) {
    lines.push('### 引用的材料');
    for (const id of used) {
      const item = index.get(id);
      lines.push(citation(item), '> ' + item.text);
    }
  }
  return lines.join('\n\n');
}

export function pairedReadingManifest(byQuestion = true) {
  const arrange = byQuestion ? outlineByQuestion : collectByWork;
  const toolCode = [hasText, citation, indexReadingMaterials, arrange].map(fn => fn.toString()).join('\n\n')
    + '\n\nreturn ' + arrange.name + '(JSON.parse(input));';
  const hint = '输入 JSON：materials 为选定材料数组，每项含 id、work（作品）、locator（批注或镜头位置）、text（原记录）。';
  return {
    manifestVersion: 2, id: 'paired-reading', name: '书影对读',
    version: byQuestion ? '1.1.0' : '1.0.0',
    description: byQuestion ? '围绕同一写作问题编排段落，核对材料编号并附上出处与原记录。' : '依作品排列选定的批注与镜头记录。',
    contributes: [{
      contract: 'utility.script@1', id: 'collate', name: byQuestion ? '按问题编写带出处的提纲' : '按作品列出摘录',
      inputHint: hint + (byQuestion ? '另给 question（共同问题）、readings（每项含 source 材料编号、angles 讨论角度数组）、moves（每段含 angle、heading、point）。插件汇集角度相同的材料；无材料的段落自动标记。' : ''),
      code: toolCode,
    }],
  };
}

