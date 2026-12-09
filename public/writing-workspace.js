import { escapeHtml as e, documentExcerpt, makeDocumentLink, renderDocument, MARKDOWN } from './document-format.js';
import { pageTitle } from './presentation-ui.js';

import { ARTICLE, ESSAY } from './export-entry.js';
export { ARTICLE, ESSAY };
export const WRITING_GUIDE = "<!-- liucang:columns=2 -->\n# 一份写作与排版手册\n\n从一条阅读札记，到一篇有结构的评论。这份手册同时是一篇可编辑的示例文章：你现在看到的标题、引文、列表、链接和图片，都由同一套 Markdown 编辑与阅读能力呈现。\n\n在书桌点击「复制为练习稿」，就能在写作室直接尝试。练习稿自动保存为自己的草稿；正式保存后才进入文稿列表。你对练习稿的修改不会影响内置手册。\n\n## 01 · 从文稿类型开始\n\n写作室顶部可选随笔文章、日记、想法片段、阅读感想、研究札记、书评、影评或乐评。点「写一篇随笔」会直接进入空白正文，可以先写，再补标题。打开自己的收藏，在「条目操作」中点「以此起稿」可带着当前作品进入写作室。\n\n书评、影评和乐评需要关联一个已收藏的对应作品。搜索名称并核对封面、作者或版本；一篇评论只能评价一个作品。正式保存后，在该作品详情里也能看到这篇评论。未选好作品时可以先存草稿。\n\n## 02 · 四种编辑方式\n\n- **实时**：点击一段文字，编辑这一段的 Markdown；点击另一段后恢复排版。普通段落沿用阅读时的首行缩进，单击按实际文字位置放置光标。拖动可跨行、跨段选择并复制；同一段编辑框内可直接替换选文，跨段整体替换请使用源码或对照视图。**修改已有段落时，点击该段，把光标移到要拆开的位置，连续按两次回车。第一次在段内换行，第二次立即分成两个可独立编辑的块，光标落在后半段开头。**点击图片打开排版设置。\n- **源码**：编辑整篇 Markdown，适合连续写作、调整结构和使用格式工具栏。\n- **预览**：阅读完整的成稿效果，检查图文、标题与内容分栏。\n- **对照**：宽屏上左边源码、右边预览。正文是否分成两栏，由「写作工具 → 内容排版」独立决定。\n\n点击「专注写作」收起文稿类型等辅助信息，保留正文、保存按钮与草稿状态。实时视图中，光标所在段落保持清晰，其余段落淡出；移开输入焦点即可阅读全文。按 Escape 可以退出专注。打开「写作工具 → 纸面配色」，可选白色、护眼或关灯，选择「跟随主题」恢复自定义主题；选择按账户保存在当前浏览器，导出仍使用白纸。\n\n单栏适合长篇论述和连续写作，纸面居中并限制行长；双栏适合宽屏浏览结构与图文对照，保留栏间留白，不加中线。屏幕排版保留你的字号、行距和字体设置；空间不足时双栏自动显示为单栏，保存的双栏选择不变。它借鉴学术期刊的行宽、层级与占栏方式，不是投稿模板，PDF 仍以导出预览为准。\n\n## 03 · 标题就是文章的大纲\n\n在行首输入 `# 主标题`、`## 小节`、`### 小标题`。主标题在双栏正文中横跨两栏，小节标题随所在栏排列。不要只把普通文字加粗来代替章节标题。\n\n左侧大纲会随标题更新。点击章节即可定位，预览模式仍保持预览；也能选标题层级，再点「添加章节」，在当前行之后插入新标题。手机上可以收起大纲，留出更多阅读空间。\n\n### 一条真正的三级标题示例\n\n这一段属于上面的小标题。修改练习稿中的标题，就能观察大纲中的层级和名称一起变化。\n\n## 04 · 文字的轻重与节奏\n\n**段落之间留一个空行。** 用 `**重点**` 得到 **重点**，用 `*强调*` 得到 *强调*；用 `==高亮==` 得到 ==高亮==，用 `**==重点句==**` 得到 **==重点句==**。正文段首自动空两个汉字的位置，跨页续段顶格。用反引号包住短语，可以呈现行内代码，例如 `Markdown`。\n\n**加粗适合标出判断和线索。** *斜体适合短语或作品名。* 普通正文负责把论证连接起来，格式越克制，阅读的节奏越清楚。\n\n源码模式选中文字后，可以点击工具栏，或按 Ctrl／⌘ B、I。再次使用可取消对应标记；Ctrl／⌘ K 打开链接工具。字数、段落数和阅读时长在正文底部，时长是粗略估算。\n\n## 05 · 引用与列表\n\n行首写 `> ` 创建引用。引用既能保留来源文字的层次，也适合放置文章开头的一个问题。\n\n> 阅读留下的问题，往往比一时获得的答案更长久。\n\n无序列表在行首写 `- `。例如写评论前，可以留下三条观察：\n\n- 一个具体细节：场景、概念或句子。\n- 一条自己的判断，以及它的证据。\n- 一个尚未解决的问题。\n\n编号列表用 `1. ` 开始，适合有先后顺序的步骤：\n\n1. 选好作品，记下阅读或观看时的第一反应。\n2. 把材料整理成几个小节，补充引用。\n3. 在预览中检查结构，再正式保存。\n\n## 06 · 单栏图片，与文字同栏\n\n![单栏图：完整书页与清晰图注](/assets/folio.webp \"width=100 align=center span=column\")\n\n上面的图片使用「单栏插入」。双栏正文中，它占据一栏的宽度，前后的文字继续按顺序流动；单栏正文中，它使用当前正文宽度。图片完整显示，图注跟随图片，不裁切书页。\n\n打开「写作工具 → 插入图片」，可以上传本地 JPG、PNG、WebP，单张最多 5 MB；也可粘贴、拖入图片，或填写 http／https 图片网址并预览。「我的图片」可复用已上传的素材。\n\n选择图片后，填写说明，设置「图片占栏」、显示宽度和对齐方式，再插入正文。宽度相对于当前所在栏或通栏区域计算。在实时模式点击已有图片，可原位置修改图片、图注与排版。\n\n![通栏图：在两栏文字之间留出一处完整的观看空间](/assets/folio.webp \"width=75 align=center span=all\")\n\n## 07 · 横跨两栏的图像\n\n上面的图片使用「横跨两栏」。图片之前的文字先在两栏中排完，图片占据正文通栏，之后继续两栏排文。适合需要看清细节的图版、全景照片或章节之间的视觉停顿。\n\n「横跨两栏」在单栏正文里也能正常使用，按当前正文宽度呈现。因此切换单栏与双栏时，不需要删除或重新插图。四分之一、半幅、四分之三和整行，都是相对于所选区域的宽度。\n\n## 08 · 内容双栏，随文章保存\n\n「写作工具 → 内容排版」提供「单栏正文」和「双栏正文」。双栏是文章内容本身的呈现方式，在实时编辑、预览、阅读和分享中都生效。阅读顺序是先读完左栏，再读右栏；遇到通栏图片后，继续下方的两栏。\n\n主标题跨栏，小节标题随文，短段落尽量保持完整。实时点击段落只打开等尺寸的编辑层，点击本身不改变段落占位；实际输入时才自动增高，不设内部滚动条。切换段落保留稳定占位，切换预览后统一收紧并平衡版面。宽度不足时自动合为单栏，图片保持原始比例，手机不会硬塞两条细窄的文字栏。\n\n这份手册默认使用双栏，包含两种图片占栏方式。复制后切换成单栏，再切回双栏，观察图片与正文怎样一起适应。\n\n## 09 · 收藏链接与资料引用\n\n网页链接写成 `[链接文字](https://example.com)`。例如：[浏览开放馆藏](https://www.metmuseum.org/art/collection)。链接有可读的名字，比把很长的网址放进正文更容易阅读。\n\n点击「插入链接」可以搜索自己的收藏与书籍分组，插入稳定链接；也可选择已收藏的文章资料，插入带作者、年份、来源和 DOI 的参考条目。参考条目是可继续修改的文字，不会自动编号或同步元数据。\n\n在写作室展开「大纲与素材 → 收藏素材」，可搜完整书摘、阅读想法、观影笔记和对应原文，也能按标题、作者、版本或标签查找。多个关键词用空格分开，可选择原文与划线、笔记与评论或观影笔记。结果展示命中片段，点开直接定位到对应文字，前后箭头跳转命中并显示位置，仍可滚动阅读全文；每条材料最多导航前 200 处。结果较多时点「查看更多素材」，失败会保留已加载的结果。\n\n把常看的材料「固定在手边」，最多六份。来回切换保留阅读位置与选区，关闭写作窗口后不保留固定清单。选中一句再点「引用选文或整段」，会插回离开正文前的光标处，并带上记录、所属作品、已有版本与章节页码；未选文字时引用框内全文。新建或编辑书籍阅读记录时，可在「出处与对应原文」补充章节、页码与原文，自己的理解另写在正文。也可直接在侧栏点「补充章节与页码」，保存到原阅读记录。切换材料会保留未保存的补录，关闭窗口后不保留；遇到别处修改时先读取最新出处并核对。原文与想法分开显示，请核对所选材料类型。引用是当前文字快照，不会随来源修改而自动变化。\n\n引用资料与评价作品可以同时存在：一篇书评只评价一本书，但正文可以引用多份材料。读者能否打开内部链接，仍取决于目标收藏的访问权限。\n\n## 10 · 保存、恢复、导入与下载\n\n停笔约一秒会自动保存私有草稿。草稿状态在正文工具下方；网络失败时可以重试，或先下载当前文稿。草稿箱支持继续写作，保存冲突时可另存副本。\n\n- **保存文稿**：正式更新收藏，继续留在写作室。Ctrl／⌘ S 也可保存并继续。\n- **保存并退出**：从「草稿与导出」里选择，正式保存后回到列表。\n- **草稿与导出**：手动保存草稿、保存独立副本、下载当前 Markdown 或纯文本。\n- **导入文稿**：预览 TXT、Markdown、留藏 Markdown 图文 ZIP，或通过文稿解析能力处理 Word、带文本层的 PDF，再追加或替换正文。Word 与图文包插图会先展示缩略图，确认后才存入本机；取消不改原文。\n\n扫描 PDF 需要先识别成文字。导入只处理当前支持的文稿内容，不会完整还原 Word 的复杂版面。正式保存后继续修改，会生成关联原文稿的新草稿。\n\n## 11 · 从自己的书桌走向读者\n\n新文稿默认私密。正式保存后可以通过既有分享入口选择范围；本地插图随正文访问权限提供，撤销分享后相应图片地址也停止访问。外链图片依赖原网站。\n\n书桌支持按文稿类型筛选、搜索标题、主题、标签或评价作品，并按最近修改、最早修改或标题排序。搜索也包含正文与资料摘要。在「筛选与排序」中点「保存当前筛选」，把这组条件留在当前浏览器，下次点它即可查看符合条件的新旧条目。论文与博客资料由「论文博客」插件管理，自己的文章由「随笔与写作」管理。\n\n## 12 · 一次完整的排版练习\n\n1. 复制这份手册，给它换一个标题，并选择文稿类型。\n2. 修改一个小节标题，在大纲里定位它。\n3. 在源码中给一句话加粗，切换实时或预览检查效果。\n4. 点击单栏示例图片，改为横跨两栏，再修改图注。\n5. 切换单栏、双栏正文，检查图片完整性与阅读顺序。\n6. 插入一个收藏链接或参考条目，保存后重新打开。\n\n## 13 · 大纲也可以直接调整\n\n电脑上拖动大纲右边缘可以调宽，方向键微调，Home 或双击恢复。宽度按账户保存在当前浏览器，手机上自动隐藏调宽柄。\n\n把大纲中的标题拖到另一节上方或下方，可以移动整节及其下级章节。聚焦标题后按 Alt＋上下键也能排序。正文与草稿会同步更新；不能把一节放进自己的子章节。\n\n## 14 · 把文章带到屏幕之外\n\n打开「草稿与导出 → 导出与分享」，先生成分页预览。默认 A4 竖版，也可选择手机 9∶16、全面屏 9∶19.5 或图文分享 3∶4，字号默认跟随正文，也可单独调整。手机组图始终单栏，A4 沿用原稿栏数，图注随图保留，宽度变化会重新换行；以分页预览为最终版面。\n\n展开「下载文稿格式」后，点「下载组图 ZIP」得到按页编号的高清 PNG，手机竖版为 1080×1920，全面屏为 1080×2340，图文分享为 1080×1440。点「当前页 PNG」可单独保存预览中的这一页。「下载 PDF」把同样的页面写入图像型 PDF，外观一致，文字暂不能选中或搜索。页数上限 80 页；图片完整缩放，读取失败会保留占位并提示。\n\n「下载 Markdown」保留原稿、公式和栏数，标题放在可识别的信息头中，再次导入不重复加标题。「Markdown 与插图 ZIP」把可读取的插图一起带走，解压即可在其他 Markdown 软件中打开，也可把整个包重新导入留藏。图文包最多 20 张图、合计 9 MB；普通 ZIP 请先解压整理。\n\n「下载 Word DOCX」生成可编辑的 A4 单栏文档，保留标题、强调、列表、链接与可读取的图片。公式以图片显示，LaTeX 原式放在图片替代说明中，重新导入可恢复；不是原生 Word 公式。长篇著作页面也支持按章节顺序导出全稿 Word。\n\n「下载排版网页」保留文字、可点击链接和内嵌图片。「开放数据 JSON」保留原稿与格式标记，可通过「导入文稿」预览后恢复；它不打包图片。Markdown、TXT 下载仍可使用。\n\n需要更多格式时，用户的 Agent 可以接入独立的导入／导出转换器，复用现有的文稿预览。当前是代码级扩展，尚不支持通过普通插件清单运行任意转换程序。\n\n## 15 · 公式\n\n在实时模式打开「写作工具 → 插入公式」，无需切到源码。弹出的窗口里输入 LaTeX，旁边立即预览；新公式可选择行内或独立显示，支持在当前选区插入或替换。点击已经排版的公式可再次编辑，确认后只更新这一处，取消或 Escape 保留原稿。窗口提供分式、上下标、根号与多行排列片段，Ctrl／⌘＋Enter 确认。已有公式保持原来的行内／独立位置，编辑的是表达式。源码格式工具栏仍可用「行内公式」「独立公式」包裹选区。也可以直接输入 `$x^2$` 或 `\\(x^2\\)`；独立公式把 `$$`（或 `\\[`、`\\]`）各写在单独一行，中间写 LaTeX，公式块前后留空行。\n\n例如幻想公式为 $\\cancel{S}\\,\\lozenge\\,a$，支持分式、上下标、矩阵和 aligned 多行排列。书桌的「写作模板 → 拉康公式练习」提供幻想公式与四种话语的完整练习稿，并保留来源链接。\n\n公式在本地排版，离线可用；实时点击可修改源码，预览、阅读、分享和导出沿用同一份内容。源码错误会显示可检查的文字提示，原稿不会丢失。窄栏过长公式可局部横向滚动；导出前请用 aligned 拆行或切回单栏。普通金额不需要放进公式，行内代码中的公式标记保持原样。\n\n## 16 · 可选扩展：旧稿与后来补记\n\n基础写作不要求安装这两个扩展。需要时到插件中心分别安装「文稿历史版本」和「后来补记」。\n\n启用历史扩展后，已保存文稿的写作室会出现「历史版本」。它记录正式保存，自动草稿另行保留。打开旧版本可以与当前草稿对照；「取此版本到草稿」先为当前文字保留独立副本，再取回旧标题、正文与格式。核对后正式保存，才会更新当前文稿；旧历史不删除，可下载单个或全部历史。它不能重建安装前已丢失的稿件。取回旧稿保留当前分享范围，公开文章的正式保存仍会更新公开正文。\n\n启用「后来补记」后，打开书籍的旧划线、书摘或阅读想法，点「写一则后来补记」。追加现在的理解，原判断与原日期保留；补记有自己的时间，并保存它所回应的那份原稿。补记未写完也会进入草稿箱。原批注若在另一处改变，先点「重读最新原批注」，核对后再追加。首版支持纯文字，只追加；修正看法可以再写下一则。\n\n停用扩展保留已有数据，后来补记仍可阅读；历史扩展停用期间不记录中间稿。历史和补记会随兼容版本的同步交换，删除原记录时也会一并删除，请保留自己的备份。\n\n## 17 · 问题页与比较写作（可选扩展）\n\n在插件中心按需安装「问题页」，围绕一个问题汇集书籍、电影、文章和具体阅读片段。为每条线索写清它为什么相关，用共享写作室改写当前理解。材料始终留在原处；这里显示来源当前内容。问题页仅自己可见，材料理由需点击「保存理由」。从问题页「带材料起稿」，问题链接和前六份来源会随稿进入写作室与私有草稿。\n\n「比较写作」需要单独安装，依赖随笔与写作。启用后在随笔中展开「讨论的作品」，为一篇文章关联最多二十部作品，或从「写作模板 → 比较文章」开始。这个清单与正文引用、单部书评的唯一评价对象彼此独立。在作品详情也能回看相关比较文章。未安装时不会显示这些控件；停用后旧关系保留，正文仍可继续写。\n\n问题页最多八十条材料，可记录理由、上移和移除。原片段消失会提示不可用，删除原条目会移除相应关系。关系可随兼容版本同步和完整 JSON 导出；通用收藏导入尚不恢复这些关系。\n\n## 当前能力与边界\n\n目前支持基础 Markdown、三级标题、强调、引用、列表、链接、图片、LaTeX 公式、内容双栏及通栏图片。旧文稿的图片环绕仍可阅读；通过新控件调整图片后，采用单栏或通栏方式。\n\n实时编辑时，块首按退格、块尾按 Delete 可以合并相邻文字块；左右键在段落边界跨块，上下键在首末视觉行跨块。空块也可以退格删除。\n\n暂不支持正文表格、任意 HTML、脚注、自由拖拽画布、指定分栏断点或完整 Typora 式跨段连续编辑。实时模式是段落式编辑，长文连续输入可以使用源码或对照模式。\n\n下载 Markdown 会保留图片链接及占栏标记，但不会打包图片。迁移本地插图需要保留实例数据库；其他 Markdown 阅读器可能忽略留藏的宽度、内容分栏与图片占栏设置。\n";
export const LACAN_MATH_EXAMPLE = "# 拉康公式排版练习\n\n这份练习用幻想公式与四种话语检查行内公式、划线、上下标、菱形、箭头和分式。点击公式打开编辑窗口，输入时即时预览，确认后更新文稿；练习稿不会自动成为正式收藏。\n\n## 幻想公式\n\n行内形式：$\\cancel{S}\\,\\lozenge\\,a$。同样的表达也可用独立公式显示：\n\n$$\n\\cancel{S}\\,\\lozenge\\,a\n$$\n\n## 四种话语\n\n下面用分式形式简记上下位置关系：横线是位置分隔，不表示数值除法。划线主体用斜线穿过 S 表示，字形是屏幕排版的近似。\n\n### 主人话语\n\n$$\n\\frac{S_1}{\\cancel{S}}\\;\\longrightarrow\\;\\frac{S_2}{a}\n$$\n\n### 大学话语\n\n$$\n\\frac{S_2}{S_1}\\;\\longrightarrow\\;\\frac{a}{\\cancel{S}}\n$$\n\n### 癔症话语\n\n$$\n\\frac{\\cancel{S}}{a}\\;\\longrightarrow\\;\\frac{S_1}{S_2}\n$$\n\n### 分析家话语\n\n$$\n\\frac{a}{S_2}\\;\\longrightarrow\\;\\frac{\\cancel{S}}{S_1}\n$$\n\n## 来源与练习\n\n四种话语参照拉康《研讨班》第十七卷；[研讨班英译资料（Cormac Gallagher，非官方转录译本）](https://www.lacaninireland.com/wp-content/uploads/2010/06/THE-SEMINAR-OF-JACQUES-LACAN-XVII.pdf)。幻想公式可对照[斯坦福哲学百科的拉康条目](https://plato.stanford.edu/entries/lacan/)。这是一份排版练习，不替代原文语境中的理论阐释。\n\n试着切换单栏与双栏、把其中一个 S_1 改成 S_2，再导出 A4 或手机组图，检查上下位置、公式完整性和保存恢复。\n";

export const writingTemplates = {
  guide: { name: '排版练习稿', kind: 'article', body: WRITING_GUIDE },
  'lacan-math': { name: '拉康公式练习', kind: 'research-note', body:LACAN_MATH_EXAMPLE },
  comparison: {name:'比较文章',kind:'article',body:'## 一个共同的问题\n\n\n## 作品之间的差异\n\n\n## 我的判断\n\n'},
  blank: { name: '空白随笔', kind: 'article', body: '' },
  reflection: { name: '阅读感想', kind: 'reflection', body: '## 留下来的一个问题\n\n\n## 我的理解\n\n\n## 仍想追问\n\n' },
  'book-review': { name: '书评', kind: 'book-review', body: '## 从何处进入这本书\n\n\n## 文本与论证\n\n\n## 我的判断\n\n\n## 引用与参考\n\n' },
  'film-review': { name: '影评', kind: 'film-review', body: '## 一个难忘的场景\n\n\n## 影像、声音与叙事\n\n\n## 我的判断\n\n' },
  'music-review': { name: '乐评', kind: 'music-review', body: '## 听见的声音\n\n\n## 编曲、演奏与表达\n\n\n## 我的感受与判断\n\n' },
  'research-note': { name: '研究札记', kind: 'research-note', body: '## 研究问题\n\n\n## 材料与证据\n\n\n## 不同观点\n\n\n## 我的论点与局限\n\n\n## 引用与参考\n\n' },
};
const button = (label, work, extra = '', style = 'secondary') => `<button type="button" class="button ${style}" data-work="${work}" ${extra}>${label}</button>`;
const date = value => new Date(value).toLocaleDateString('zh-CN');
const external = (url, label) => /^https?:\/\//i.test(url || '') ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>` : '';
export function bibliography(item, format = MARKDOWN) {
  const f = item.fields || item;
  const title = format === MARKDOWN && item.source ? makeDocumentLink(item.title, item.source) : `${item.title}${item.source ? ' · ' + item.source : ''}`;
  return [f.author || '作者未注明', f.year ? `（${f.year}）` : '', title, f.venue, f.doi ? `DOI: ${f.doi}` : ''].filter(Boolean).join(' · ');
}

function manuscriptExcerpt(item) {
  const lines = documentExcerpt(item.body, item.bodyFormat).split('\n');
  const prose = item.bodyFormat === MARKDOWN ? lines.filter(line => !/^\s*#{1,6}\s/.test(line)).join(' ').replace(/\*\*|`/g,'') : lines.join(' ');
  const value = prose.replace(/\s+/g,' ').trim();
  return value.slice(0,180) + (value.length > 180 ? '…' : '');
}

export function matchWorkspaceItem(item, query, reviewedWork, discussionWorks=[]) {
  if (!query) return true;
  const metadata = [item.title, item.fields?.author, item.fields?.series, reviewedWork?.title, ...discussionWorks.map(work=>work?.title), ...(item.tags || [])].filter(Boolean).join(' ');
  return [metadata, item.fields?.venue, item.fields?.abstract, item.body]
    .some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(query));
}

export async function mountWritingWorkspace(host, { items, account, enabled, researchEnabled, comparisonEnabled=false, relatedNavigation = '', request, onNew, onOpen, onEdit, onRestore, onResearch, onEnable, onManual, notify, mode = 'writing' }) {
  const articles = mode === 'articles';
  const pluginName = articles ? '论文博客' : '随笔与写作';
  let tab = articles ? 'resources' : 'manuscripts', query = '', kind = '', sort = 'updated', drafts = [], draftError = '', serial = 0;
  const manuscript = items.filter(item => item.type === ESSAY);
  const resources = items.filter(item => item.type === ARTICLE);
  const works = new Map(items.map(item => [item.id,item]));
  const kinds = new Map(manuscript.filter(item => item.fields.kind).map(item => [item.fields.kind,item.displayFields?.find(f => f.id === 'kind')?.text || item.fields.kind]));
  const tabs = articles ? [['resources','全部资料'],['papers','论文与章节'],['blogs','博客与文章']] : [['manuscripts','我的文稿'],['drafts','草稿箱']];
  const filterKey = 'liucang-workspace-filters:' + account + ':' + mode;
  function readFilters() {
    try {
      const stored = JSON.parse(localStorage.getItem(filterKey));
      if (Array.isArray(stored)) return stored.filter(f => f && tabs.some(([id]) => id === f.tab && id !== 'drafts') && typeof f.query === 'string' && typeof f.kind === 'string' && ['updated','title','oldest'].includes(f.sort));
    } catch {}
    return [];
  }
  let filters = readFilters();
  const sameFilter = f => f.tab === tab && f.query === query && f.kind === kind && f.sort === sort;
  const templates = Object.entries(writingTemplates).filter(([key]) => !['blank','guide','comparison'].includes(key));
  const secondaryActions = articles ? button('收藏博客 / 文章','blog') + button('手动添加','manual')
    : (comparisonEnabled?button('比较文章','new','data-template="comparison"','quiet'):'')+templates.map(([key,value]) => button(e(value.name),'new',`data-template="${key}"`,'quiet')).join('');
  const create = articles ? button('检索学术资料','research','','primary') : button('写一篇随笔','new','','primary');
  const tools = `${create}<details class="action-fold" name="desk-tools"><summary>${articles ? '其他收藏方式' : '写作模板'}</summary><div class="fold-content">${secondaryActions}</div></details>`;
  host.innerHTML = `${pageTitle(pluginName, '<span data-writing-total role="status"></span>', tools)}
    ${!enabled ? `<div class="writing-notice">${articles ? '首次收藏资料' : '首次新建文稿'}时会启用「${pluginName}」。</div>` : ''}
    <section class="writing-library">
      <div class="desk-index"><div role="tablist" aria-label="${articles ? '资料分类' : '书桌分类'}">${tabs.map(([key,label]) => `<button type="button" role="tab" data-work="tab" id="writing-tab-${key}" aria-controls="writing-panel" data-tab="${key}" aria-selected="${key === tab}">${label}</button>`).join('')}</div>
      ${relatedNavigation ? `<nav class="desk-related" aria-label="相关工作区">${relatedNavigation}</nav>` : ''}</div>
      <div class="desk-manuscripts"><div class="writing-library-head"><label class="writing-search"><input type="search" placeholder="${articles ? '标题、作者、摘要、笔记…' : '标题、正文、标签或作品…'}" aria-label="查找${articles ? '资料' : '书桌内容'}"></label></div>
      <div id="writing-panel" data-writing-list role="tabpanel" aria-labelledby="writing-tab-${tab}"></div></div></section>`;
  if (!articles) host.querySelector('.writing-library').insertAdjacentHTML('afterend', `<details class="writing-guide"><summary>写作与排版指南 <span>Markdown · 双栏图文 · LaTeX 公式</span></summary><div class="guide-entry"><p>十七节实操手册 · 阅读示例，也可以复制后直接练习。</p>${button('复制为练习稿','new','data-template="guide"','primary')}</div><nav class="guide-nav" aria-label="指南章节">${[...WRITING_GUIDE.matchAll(/^## (.+)$/gm)].map((m,index)=>button(e(m[1]),'guide-jump',`data-chapter="${index}"`,'quiet')).join('')}</nav><article class="detail-text formatted-text">${renderDocument(WRITING_GUIDE,MARKDOWN)}</article></details>`);
  const list = host.querySelector('[data-writing-list]');
  host.querySelector('.writing-library-head').insertAdjacentHTML('beforeend', `<details class="action-fold library-filter-fold" name="desk-tools"><summary>筛选与排序</summary><div class="fold-content"><div class="filter-fields">${!articles ? `<label data-kind-filter><span>文稿类型</span><select data-writing-kind><option value="">全部类型</option>${[...kinds].map(([key,label]) => `<option value="${e(key)}">${e(label)}</option>`).join('')}</select></label>` : ''}<label><span>排序</span><select data-writing-sort><option value="updated">最近修改</option><option value="title">标题顺序</option><option value="oldest">最早修改</option></select></label></div><div class="saved-writing-filters" data-saved-filters role="group" aria-label="常用筛选"></div></div></details>`);
  function render() {
    for (const b of host.querySelectorAll('[role="tab"]')) { b.setAttribute('aria-selected', String(b.dataset.tab === tab)); b.tabIndex = b.dataset.tab === tab ? 0 : -1; }
    list.setAttribute('aria-labelledby', 'writing-tab-' + tab);
    const total = host.querySelector('[data-writing-total]');
    host.querySelector('.library-filter-fold summary').textContent = tab === 'drafts' ? '排序' : kind || sort !== 'updated' ? '筛选与排序 · 已设置' : '筛选与排序';
    const kindFilter = host.querySelector('[data-kind-filter]');
    if (kindFilter) kindFilter.hidden = tab === 'drafts';
    const saved = host.querySelector('[data-saved-filters]');
    saved.hidden = tab === 'drafts';
    saved.innerHTML = filters.map((f,index) => {
      const name = [tabs.find(([id]) => id === f.tab)[1], kinds.get(f.kind) || f.kind, f.query, f.sort === 'title' ? '标题顺序' : f.sort === 'oldest' ? '最早修改' : ''].filter(Boolean).join(' · ');
      return button(e(name), 'apply-filter', `data-index="${index}" aria-pressed="${sameFilter(f)}"`, 'quiet');
    }).join('') + button(filters.some(sameFilter) ? '移除当前筛选' : '保存当前筛选', 'pin-filter', '', 'secondary');
    const order = (a,b) => sort === 'title' ? a.title.localeCompare(b.title,'zh-CN') : sort === 'oldest' ? a.updated.localeCompare(b.updated) : b.updated.localeCompare(a.updated);
    if (tab === 'drafts') {
      const found = drafts.filter(d => d.title.toLocaleLowerCase().includes(query)).sort(order);
      total.textContent = `${found.length} 份草稿`;
      list.innerHTML = `${draftError ? `<p class="form-error">${e(draftError)} ${button('重新加载', 'draft-retry')}</p>` : '<p class="muted">仅自己可见 · 修改后自动保存 · 正式保存后移出草稿箱</p>'}` + found.map(d => `<article class="writing-row"><div class="writing-row-copy"><span class="writing-row-label">${date(d.updated)} · 自动草稿</span><h3>${e(d.title)}</h3></div><div class="writing-row-actions">${button('继续写作', 'restore', `data-id="${d.id}"`)}${button('删除', 'delete-draft', `data-id="${d.id}" data-revision="${d.revision}"`, 'quiet')}</div></article>`).join('');
      if (!drafts.length && !draftError) list.innerHTML += '<div class="writing-empty"><h3>未完成的文字，会留在这里。</h3><p>新建或编辑文稿后，停笔片刻即可自动保存。</p></div>';
      else if (!found.length && !draftError) list.innerHTML += '<div class="writing-empty"><h3>没有找到匹配的草稿</h3><p>试着换一个标题关键词。</p></div>';
      return;
    }
    const rows = (articles ? resources : manuscript).filter(item => tab === 'papers' ? ['paper','chapter'].includes(item.fields.kind) : tab === 'blogs' ? ['blog','essay'].includes(item.fields.kind) : !kind || item.fields.kind === kind).filter(item => matchWorkspaceItem(item, query, works.get(item.reviewTarget),(item.discussionTargets||[]).map(id=>works.get(id)))).sort(order);
    total.textContent = `${rows.length} ${articles ? '份资料' : '篇文稿'}${query || kind ? ' · 筛选结果' : ''}`;
    list.innerHTML = rows.map(item => {
      const work = works.get(item.reviewTarget);
      const cover = work?.cover || item.cover;
      const thumb = cover ? `<img class="writing-row-cover" src="${e(cover)}" alt="" loading="lazy" decoding="async">` : '';
      return `<article class="writing-row">${thumb}<div class="writing-row-copy"><span class="writing-row-label">${e(work?.title || item.fields.series || item.fields.venue || item.displayFields?.find(f => f.id === 'kind')?.text || (articles ? '论文博客' : '我的文稿'))} · ${e(item.fields.year || date(item.updated))}</span><h3><button type="button" data-work="open" data-id="${item.id}">${e(item.title)}</button></h3>${item.fields.author ? `<p class="writing-author">${e(item.fields.author)}</p>` : ''}<p class="writing-excerpt">${e(articles ? item.fields.abstract || '打开原文，或记录自己的阅读笔记。' : manuscriptExcerpt(item) || '这篇文稿还没有正文。')}</p>${item.tags.length ? `<div class="writing-keywords">${item.tags.slice(0,5).map(t => `<span>${e(t)}</span>`).join('')}</div>` : ''}</div><div class="writing-row-actions">${button(articles ? '阅读笔记' : '继续写作', 'edit', `data-id="${item.id}"`)}${articles ? external(item.source,'原文') : ''}</div></article>`;
    }).join('') || `<div class="writing-empty"><h3>${query ? '没有找到匹配的内容' : articles ? '为下一个问题，收集第一份材料。' : '一篇文章，可以从一句话开始。'}</h3><p>${articles ? '检索论文、粘贴学者博客链接，也可以手动整理资料。' : '点「写一篇随笔」开始，也可以从「写作模板」选择书评或影评。'}</p></div>`;
  }
  async function loadDrafts() {
    const ticket = ++serial; list.innerHTML = '<p role="status">正在读取草稿…</p>';
    try { const result = await request('/api/writing-drafts'); if (ticket !== serial || !host.isConnected) return; drafts = result.drafts; draftError = ''; }
    catch(error) { draftError = error.message; }
    if (tab === 'drafts' && host.isConnected) render();
  }
  host.querySelector('[role="tablist"]').addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    const tabs=[...host.querySelectorAll('[role="tab"]')], current=tabs.indexOf(event.target); if (current < 0) return;
    event.preventDefault(); const next=event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : (current + (['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1) + tabs.length) % tabs.length;
    tabs[next].focus(); tabs[next].click();
  });
  host.querySelector('input[type="search"]').addEventListener('input', event => { query = event.target.value.trim().toLocaleLowerCase(); render(); });
  host.querySelector('[data-writing-kind]')?.addEventListener('change', event => { kind=event.target.value; render(); });
  host.querySelector('[data-writing-sort]').addEventListener('change', event => { sort=event.target.value; render(); });
  host.addEventListener('click', async event => {
    const b = event.target.closest('[data-work]'); if (!b) return; event.preventDefault();
    try {
      const a = b.dataset.work;
      if (a === 'pin-filter') {
        const existing = readFilters().filter(f => !sameFilter(f));
        const next = filters.some(sameFilter) ? existing : [...existing,{tab,query,kind,sort}];
        localStorage.setItem(filterKey, JSON.stringify(next));
        filters = next;
        render();
        host.querySelector('[data-work="pin-filter"]').focus();
      }
      if (a === 'apply-filter') {
        const f = filters[Number(b.dataset.index)];
        ({ tab, query, kind, sort } = f);
        host.querySelector('input[type="search"]').value = query;
        host.querySelector('[data-writing-sort]').value = sort;
        const select = host.querySelector('[data-writing-kind]');
        if (select) {
          if (kind && ![...select.options].some(option => option.value === kind)) select.add(new Option(kind,kind));
          select.value = kind;
        }
        render();
        host.querySelector(`[data-work="apply-filter"][data-index="${b.dataset.index}"]`).focus();
      }
      if (a === 'guide-jump') host.querySelector('.writing-guide article').querySelectorAll('h3')[Number(b.dataset.chapter)]?.scrollIntoView({block:'center'});
      if (a === 'tab') { tab=b.dataset.tab; if (tab === 'drafts') await loadDrafts(); else render(); }
      if (a === 'draft-retry') await loadDrafts();
      if (a === 'new') { if (!enabled) await onEnable(); await onNew(b.dataset.template || 'blank'); }
      if (a === 'research' || a === 'blog') { if (!enabled || !researchEnabled) await onEnable(true); onResearch(a === 'blog'); }
      if (a === 'manual') { if (!enabled) await onEnable(); onManual(); }
      if (a === 'open') await onOpen(b.dataset.id);
      if (a === 'edit') await onEdit(b.dataset.id);
      if (a === 'restore') await onRestore(b.dataset.id);
      if (a === 'delete-draft' && confirm('删除这份草稿？已保存的收藏不受影响。')) { await request(`/api/writing-drafts/${b.dataset.id}?revision=${b.dataset.revision}`,'DELETE'); await loadDrafts(); }
    } catch(error) { notify(error.message,true); }
  });
  render();
}

export function mountResearch(host, { request, onCollect, onManual, notify, blog = false }) {
  let results = [], page = 1, more = false, lastQuery, controller;
  host.innerHTML = `<div class="research-tabs"><button type="button" data-research-tab="papers" aria-pressed="${!blog}">学术检索</button><button type="button" data-research-tab="blog" aria-pressed="${blog}">博客与公开文章</button></div>
    <form data-research-form="papers" ${blog ? 'hidden' : ''}><label>主题、标题或 DOI<input name="query" maxlength="250" placeholder="例如：phenomenology，或 10.…"></label><details class="research-options surface-section"><summary>限定作者、年份或类型</summary><div class="research-filters"><label>作者<input name="author" maxlength="150" placeholder="作者姓名"></label><label>起始年份<input name="from" type="number" min="1000" max="2200" placeholder="不限"></label><label>结束年份<input name="until" type="number" min="1000" max="2200" placeholder="不限"></label><label>资料类型<select name="kind"><option value="">全部类型</option><option value="journal-article">期刊论文</option><option value="book-chapter">书籍章节</option></select></label></div></details><button class="button primary" type="submit">检索资料</button><p class="muted">Crossref 元数据检索 · 中文资料覆盖可能有限；有 DOI 的条目可直接粘贴定位。摘要与全文链接由来源提供，全文未必开放。</p></form>
    <form data-research-form="blog" ${!blog ? 'hidden' : ''}><label>文章原文链接<input name="url" type="url" required maxlength="2048" placeholder="https://…"></label><button class="button primary" type="submit">读取文章资料</button><p class="muted">读取公开网页的标题、作者与摘要；收藏后可修正。不会复制全文或代替你写读后感。</p></form>
    <div class="research-manual">${button('手动填写资料', 'manual', '', 'quiet')}</div><p data-research-status role="status"></p><div data-research-results></div><div class="research-pagination" hidden>${button('上一页', 'prev')}<span data-research-page></span>${button('下一页', 'next')}</div>`;
  const output = host.querySelector('[data-research-results]'), status = host.querySelector('[data-research-status]'), pagination = host.querySelector('.research-pagination');
  function draw() {
    output.innerHTML = results.map((r,index) => `<article class="research-result"><p class="writing-row-label">${e(r.venue || r.provider)}${r.year ? ' · ' + e(r.year) : ''}</p><h3>${e(r.title || '未能识别标题')}</h3><p class="writing-author">${e(r.author || '作者未注明')}</p>${r.abstract ? `<details><summary>阅读摘要</summary><p class="research-abstract">${e(r.abstract)}</p></details>` : '<p class="muted">来源未提供摘要</p>'}<div class="research-result-bottom"><div>${external(r.source,'原文')}${r.fulltext ? external(r.fulltext,'全文线索') : ''}</div>${button('收藏资料', 'collect', `data-index="${index}"`, 'primary')}</div>${r.doi ? `<small class="research-doi">DOI: ${e(r.doi)}</small>` : ''}</article>`).join('');
    pagination.hidden = !lastQuery || (!more && page === 1); host.querySelector('[data-research-page]').textContent = `第 ${page} 页`;
    host.querySelector('[data-work="prev"]').disabled = page <= 1; host.querySelector('[data-work="next"]').disabled = !more;
  }
  async function search(values, next = 1) {
    controller?.abort(); const job = controller = new AbortController(); status.textContent = '正在检索…'; pagination.hidden=true;
    try {
      const response = await request('/api/research/search?' + new URLSearchParams({...values,page:next}), 'GET', undefined, job.signal);
      if (controller !== job || !host.isConnected) return;
      results = response.results; page = response.page; more = response.more; lastQuery = values;
      status.textContent = results.length ? `本页 ${results.length} 条结果 · Crossref` : '没有找到结果，可尝试英文关键词、作者姓名或 DOI。'; draw();
    } catch(error) { if (!job.signal.aborted&&controller===job&&host.isConnected) {draw();status.textContent = error.message+'。上次成功的结果仍保留，可重新检索。';} }
  }
  host.addEventListener('submit', async event => {
    const form = event.target.closest('[data-research-form]'); if (!form) return; event.preventDefault(); event.stopPropagation();
    if (form.dataset.researchForm === 'papers') return search(Object.fromEntries(new FormData(form)));
    controller?.abort(); const job = controller = new AbortController(); status.textContent = '正在读取网页…'; pagination.hidden=true;
    try { const response = await request('/api/research/metadata','POST',{url:form.elements.url.value},job.signal); if (controller !== job || !host.isConnected) return;
      results=[response.record]; lastQuery=null; page=1; more=false; status.textContent='请核对原网页资料；未识别的信息可收藏后补充。'; draw();
    } catch(error) { if (!job.signal.aborted&&controller===job&&host.isConnected) {draw();status.textContent = `${error.message}。可重试或使用「手动填写资料」。`;} }
  });
  host.addEventListener('click', async event => {
    const tab = event.target.closest('[data-research-tab]');
    if (tab) { controller?.abort();results=[];lastQuery=null;page=1;more=false;for (const t of host.querySelectorAll('[data-research-tab]')) t.setAttribute('aria-pressed',String(t === tab)); for (const form of host.querySelectorAll('form')) form.hidden=form.dataset.researchForm !== tab.dataset.researchTab; output.innerHTML=''; status.textContent=''; pagination.hidden=true; return; }
    const b = event.target.closest('[data-work]'); if (!b) return;
    try {
      if (b.dataset.work === 'manual') { controller?.abort(); onManual(); }
      if (b.dataset.work === 'next' || b.dataset.work === 'prev') await search(lastQuery,page + (b.dataset.work === 'next' ? 1 : -1));
      if (b.dataset.work === 'collect'&&!b.disabled) { b.disabled=true; try { await onCollect(results[Number(b.dataset.index)]); b.textContent='已收藏'; } catch(error) { b.disabled=false; throw error; } }
    } catch(error) { notify(error.message,true); }
  });
}
