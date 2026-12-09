# 回写 Writurn

[部署免费体验 · Render](https://render.com/deploy?repo=https://github.com/fu-li-ck/writurn-oss)

文稿历史版本与「后来补记」是独立可安装扩展，基础书籍、随笔插件不会自动安装它们。历史扩展在写作室保留正式保存的旧稿，可与当前草稿对照，取回前先保留当前草稿副本；补记扩展在旧阅读批注旁追加现在的理解，并保留所回应的原稿与时间。两类记录均为私人内容，可随新版同步交换。新装基础插件的配套工具默认不勾选，之后可分别安装。

回写 Writurn（原留藏）是一个可扩展的私人收藏与写作空间。通过可选的收藏类型保存作品、文章链接、长文、想法或票根照片，再用插件增加字段、主题和视图。

## 启动

在 Windows 或 macOS 安装 Node.js 24 或更新版本，在项目目录执行：

```sh
pnpm install --frozen-lockfile
node src/server.mjs
```

打开 [http://127.0.0.1:4173](http://127.0.0.1:4173)。依赖由 Node 加载，用于读取 Word 和 PDF。SQLite 数据文件位于 `data/collections.sqlite`。

应用侧栏的「开发者文档」介绍架构取舍和功能边界，并提供可复制的 Coding Agent 任务说明。服务启动后也可直接打开 [开发者文档](http://127.0.0.1:4173/docs)，无需登录。

第一次打开会创建空白的体验空间。添加收藏时可以启用所需的类型，也可从插件中心管理。左下角可以将体验空间转为正式账户，已有收藏会一起保留。旧版预置示例会随升级清除。

## 品牌图标

默认安装和浏览器图标为朱红「一面之页」，应用内标志随当前主题强调色及前景色变化。中英文署名为「回写 Writurn」，已有应用与插件标识沿用原值；历史导出作品保留原字标。

## 在线试玩

在 Render 创建免费体验服务后，分享它分配的 `onrender.com` 地址。访客可以浏览示例书籍和电影、打开写作室、体验房间、导出与插件管理。Agent 联网调用模型需要配置自己的模型服务。收藏、草稿和设置存在各自的临时空间里，退出体验即清理。服务休眠或重启也会清空示例以外的改动。免费实例闲置一段时间后会休眠，首次访问需要等待唤醒。

## 许可证

原创代码和开发文档采用 [MIT](LICENSE)。第三方组件、字体和房间素材的许可见[第三方许可与展示素材](THIRD_PARTY_NOTICES.md)。公开版随附演示书影和配套素材。

## 跨设备与分享

- Windows、macOS 和 Android 可在浏览器访问同一实例。注册后可在不同设备登录同一账户。
- 默认服务只监听 `127.0.0.1`。Windows 和 macOS 可以在浏览器直接体验本机实例。Android 需要访问一台已经运行服务的电脑或服务器。
- 局域网试用时，可设置 `LIUCANG_HOST=0.0.0.0` 和 `LIUCANG_ALLOWED_HOSTS=localhost,127.0.0.1,电脑的局域网IP`，然后用手机打开 `http://电脑的局域网IP:4173`。请在可信网络使用，并允许访问对应端口。
- 使用支持 PWA 的浏览器时，可从浏览器菜单安装或添加到主屏幕。PWA 安装使用 HTTPS 或本机回环地址。跨设备常用部署可在 Node 服务前配置 HTTPS 反向代理，保留原始 `Host`，将域名加入 `LIUCANG_ALLOWED_HOSTS`，并启用 `LIUCANG_SECURE_COOKIE=1`。当前数据操作需要连接服务端。
- 收藏默认仅自己可见。注册账户后，好友双方确认关系即可互相查看公开或好友可见的条目。也可以针对某条收藏单独发送给好友，或创建和撤销持链接可访问的分享。实时详情会反映后续编辑。选装「好友分享」后还能发送可预览的收藏卡片，附一句话并决定是否附上正文、图片、字段和来源。卡片保存发送时的内容，接收方只需打开分享。

## 外观与收藏视图

- 「外观与阅读」提供群青、松绿、暖纸、夜读和已安装的主题，支持预览并保存正文大小、行距和阅读宽度。已登录的读者按自己的偏好打开收藏或分享。
- 在「全部收藏」中选择一个收藏类型，再打开「视图设置」。每个类型可单独保存网格、列表或海报网格，以及排序、分组和卡片字段。插件类型也能选择自己的字段和兼容的分组贡献。「全部」的布局是新类型的默认布局。
- 设置随账户保存。停用插件时，相关主题或分组使用内置回退，重新启用后恢复。以后需要从头设置某个类型，可在该类型的「视图设置」里重置。
- 「外观与阅读 → 页面布局」可以按收藏类型或页面使用自定义组件树。布局可声明网格、画布、图片和数据模板，并复用宿主的交互。插件作者可参考 [页面布局契约](docs/page-layout-contract.md)。

## 收藏关联与导入

- 所有收藏类型共享内置写作室。通过「开始写作」或正文区的「写作大窗」打开。工具栏提供小标题、强调、引用和列表，Markdown 正文可查看大纲。桌面可打开双栏预览，也可用 `Ctrl/Cmd+S` 保存。
- 「导入文稿」接受 Word `.docx`、有文本层的 PDF、TXT 和 Markdown。文件由当前留藏实例读取，预览后可追加或确认替换现有正文。Word 保留常用文字样式，PDF 提取文字。纯扫描件需先 OCR。单份文件最多 10 MB，PDF 最多 150 页。
- 在正文编辑器里，将光标放到要引用的位置，或选中一句话，再点「插入链接」。可搜索自己的收藏，也可粘贴网页地址。纯文本和 Markdown 正文都支持 `[文字](网址)`。保存后，详情自动列出正文引用的收藏、网页和反向链接。收藏引用使用稳定 ID，改标题后仍可访问。此前手动建立的关联会作为历史补充信息保留。JSON 导出包含正文、关联和独立的资料库来源。
- 分享正文时，能打开的引用显示为链接。无权访问的收藏引用只显示作者写下的链接文字，权限随目标收藏实时检查。
- **微信读书**：启用书籍插件，输入微信读书签发的 `wrk-` Key。默认读取已读和在读，也可选想读或未开始的条目。选中的条目会尽量补齐封面、作者、版本和 ISBN。密钥仅用于本次操作。[微信读书官方书架说明](https://github.com/Tencent/WeChatReading/blob/main/skills/shelf.md)
- **豆瓣**：可输入公开主页或上传 CSV、TSV、JSON、HTML。书籍和电影可从「读过」或「看过」等具体列表保存第一页 HTML，预览默认沿同一列表读取后续公开分页。遇到登录或限流时保留已识别的条目。支持标题、条目链接、状态、标记日期、评分、短评和标签。[豆瓣个人信息下载说明](https://www.douban.com/about/privacy)
- **搜索添加书籍**：在书架上输入书名、ISBN 或豆瓣详情链接，核对具体版本后加入书架。
- **已登录的豆瓣书单与片单**：在「批量迁移书单」或「批量迁移片单」的文件导入界面下载浏览器扩展，解压并在桌面版 Edge 的扩展管理页加载 `douban-export` 文件夹。在对应豆瓣列表的第一页打开扩展，核对数量并下载 JSON，再回留藏预览。
- **阅读记录**：可导入微信读书的划线、本人想法和书评，以及豆瓣的公开读书笔记、长书评或保存的单篇 HTML。已关联的记录在书籍详情中查看或编辑，待确认的记录可在书架上指定版本。随笔可在正文中引用书籍。
- **书籍分组**：可以从书架建组，或者在单本书详情中加入一组或多个组。分组有私密的详情页，可用写作室的「插入链接」引用。JSON 导出记录分组与成员关系。
- **网易云音乐**：可批量粘贴专辑分享链接、复制网页里可见的收藏专辑列表，或上传带专辑链接的网页。留藏读取公开专辑的可用详情。
- **补全导入资料**：在全部收藏选择已有导入条目，只补空白字段、封面与来源卡片。微信读书详情可补全原版资料。自动关联优先核对 ISBN，缺少 ISBN 时仅在作者、译者和出版信息一致且结果唯一时连接豆瓣。也可直接搜豆瓣的正式结果、选版本或粘贴条目链接。
- **去重和版本组**：导入跳过相同来源或 ISBN 一致的已收藏条目。书籍详情可手动将不同版本合成一张书架卡片，选择主封面并保留每个版本的独立记录。
- 所有导入先预览再写入。新条目默认为私密，检测到的重复项会跳过。来源条目 ID 用于强去重，缺 ID 时按可用字段建立指纹。平台原评分与留藏自己的档位分别保留。每批可预览 2,000 条记录。

## 从公共资料库填资料

书籍和电影各有搜索添加入口，可从豆瓣选择具体条目再收藏。音乐在添加或编辑收藏时可展开「从资料库查找作品」。书籍和电影可以用常用标签与个人标签筛选。电影详情可记录多次观影，并在写作室追加已保存的单篇豆瓣影评 HTML。

从电影的「观影记录」上传票根图片，留藏实例会使用随应用提供的中英文 OCR 模型生成待校对的建议，也支持纯手填。每个场次可保存一张票根及其原图。内置「影院长票」和「放映场刊」，可自建模板调整版式、配色和字段顺序。保存后的票面和原图可以分别下载。

| 类型 | 资料库 | 如何选版本 |
| --- | --- | --- |
| 书籍 | 豆瓣读书 | 按书名或 ISBN-10 / ISBN-13 搜索，可核对不同出版社、译本和封面。微信读书负责导入书架和读取原版信息 |
| 电影 | 豆瓣电影 | 按片名或条目链接找到电影，可核对海报、年份和可读取的详情 |
| 音乐 | MusicBrainz、Apple 音乐目录、美国国会图书馆 | 可对照实体和数字发行版本。MusicBrainz 与 Apple 音乐目录也可通过曲名和艺人搜索单曲录音 |

资料库访问使用显式搜索。服务端短期缓存相同请求、合并同时查找并按源限速。可通过 `LIUCANG_CATALOG_CONTACT` 配置项目联系邮箱或网址。旧电影条目已保存的第三方来源链接可继续打开。Apple 音乐目录可选择美国、中国大陆、中国香港、日本和英国。[Apple Search API](https://performance-partners.apple.com/search-api)

其他配置项为 `LIUCANG_PORT` 和 `LIUCANG_DB`。当前是供本地和可信小范围试用的框架。

## 插件约定

在插件中心可以分别安装书籍、电影、音乐和随笔，也可以在官方卡片上创建拥有独立 ID 和来源版本的变体。「我的插件」支持导入自定义清单和编辑字段模板。变体与官方类型可以同时使用。停用时保留已有收藏、字段和关联。已有官方书籍继续使用原类型。

自定义插件推荐使用 `manifestVersion: 2` 声明 `contributes`，已有 `manifestVersion: 1` 清单继续可用。插件 ID 应为稳定的小写标识。当前支持以下能力：

| 入口 | 用途 |
| --- | --- |
| `collection.type@1` | 自定义分类和 `text`、`number`、`select`、`date`、`url` 字段。选择字段可用 `role` 声明其用途。 |
| `collection.grouped-view@1` | 声明所需的选择字段角色。宿主将一个视图绑定到所有兼容的已启用类型，分组顺序与各类型的 `options` 一致。 |
| `appearance.theme@1` | 使用 `accent`、`background`、`surface`、`text` 颜色令牌改变界面。 |
| `appearance.layout@1` | 声明页面区域、组件树和数据绑定，支持按收藏类型启用。 |
| `document.editor@1` | 预留的写作扩展契约，可声明支持的正文格式和文本工具，供兼容性预检。 |

收藏通过 `<插件ID>/<类型ID>` 引用自定义类型，字段键使用字段 ID。停用插件后，已经保存的收藏和字段仍可查看，重新启用会恢复插件入口。插件按账户安装。当前由宿主渲染 UI，清单内的类型、主题和视图由宿主校验，无插件代码执行。

可把 [独立分组视图](examples/shared-ranking.json) 与 [兼容的收藏类型](examples/rankable-collections.json) 一并给 Agent 作为参考。插件中心的「检查清单」会检查宿主协议与已安装插件，还可对照留藏随附的参考清单或其他来源的 JSON 文件。可以在同一界面改写和下载清单，并对已安装插件提交保留现有数据的修改。可以先装视图，再装类型，观察匹配状态变化。v1 的 [山径手账示例](examples/trail-journal.json) 也可继续安装。完整的顶层设计、替换规则与演进边界见 [插件架构](docs/plugin-architecture.md)。

收件方直接用宿主阅读纯文本或 Markdown。写作扩展的清单与兼容检查接口见 [插件架构](docs/plugin-architecture.md)。

## 模型读取与年度报告

在 **数据与 API** 中可以下载 JSON，或创建和撤销短期只读密钥。密钥默认仅提供公开收藏的元数据。生成密钥时可按需允许读取仅自己和好友可见的条目，以及正文和自定义字段。JSON 导出包含用户正文和扩展字段，图片保存在实例中。导出和只读接口均跳过示例条目。

```sh
curl --get 'http://127.0.0.1:4173/api/v1/items' \
  --data-urlencode 'from=2026-01-01' \
  --data-urlencode 'to=2026-12-31' \
  --data-urlencode 'category=书籍' \
  --data-urlencode 'limit=100' \
  --header 'Authorization: Bearer <你的密钥>'
```

响应为 `{ "items": [...], "nextOffset": null }`。`from`、`to` 按记录日期筛选并包含首尾日期。`limit` 最大为 200，`nextOffset` 有值时用作下一页的 `offset`。如果希望汇总一年的书和电影，可以分别查询两个分类，或不指定分类后由模型筛选。能访问实例的 Agent 可以直接调用接口，使用外部聊天模型时也可上传导出的 JSON。

当前框架提供报告的数据入口和分组视图扩展。公开插件发现留待后续开发。

## 测试

在项目目录运行 `node --test`。测试使用独立的内存 SQLite 和随机的本机端口。三组用户流程检查自定义插件兼容性、跨资料库引用和带说明的关系、好友与陌生人权限、撤销分享、跨设备保存，以及每个账户 16 条收藏和 48 条循环关联的隔离与删除清理。Apple、TMDB、MusicBrainz 和 Open Library 的适配器用固定响应验证，独立于公网波动。

## 首页图像

首页使用 ImageGen 生成的原版艺术拼贴，项目素材位于 `public/assets/editorial.webp`。

> Create one 1536×1024 editorial photo contact sheet for the original Chinese personal arts collecting app 留藏. Exact 3-column by 2-row arrangement, six equally sized landscape 512×512 square photographs, flush touching, no gutter, no border. Each tile is an INDEPENDENT photo, entirely fills its own sixth of the canvas, composed to also crop well to wide 3:2 centered. Top left: vintage European film still of lone young woman in ivory coat, back to camera, on gray green rocky French coast looking towards sea, muted teal, soft sea fog. Top middle: warm studio editorial photograph of single closed muted ochre clothbound book with small elegant line details and orange still life on ochre backdrop, strong afternoon shadow, no legible lettering. Top right: candid photograph of a dark black vinyl record with a blue central label lying on midnight blue felt with small lighting highlights. Bottom left: close-up of cream notebook with quiet handwritten scribbles, black fountain pen and a leaf-shadow through a window, grain and warm neutral tones. Bottom middle: a stack of used paperbacks and leafy branches on a pale sage tabletop, high-end magazine photograph. Bottom right: backlit forest footpath with moss covered stones and a line of trees, documentary photograph with natural atmospheric light. All muted richly colored luminous high-end film photography on 35mm. No grid labels, no watermark, no UI, no superimposed text. Six quadrants in a perfect 3x2 grid.

第三轮的「问题页」「比较写作」也需在插件中心分别安装：前者围绕问题组织跨类型材料与当前理解，后者为一篇随笔关联多部讨论作品。默认安装不增加这些入口；停用保留已有整理。具体行为、迁移边界与验收见应用内 `/docs` 的写作章节。

Windows 桌面便携版：先运行 `scripts/download-desktop-runtime.ps1` 获取并校验固定运行时，再用 `node scripts/build-windows-app.mjs --output <新目录>` 构建空白版；为本人迁移时显式加 `--include-data`。产物包含完整依赖、应用、许可证及使用说明，解压后运行“回写.exe”。个人迁移包包含私人文稿，不作为公开发布包。桌面行为与迁移边界见 `/docs`。
