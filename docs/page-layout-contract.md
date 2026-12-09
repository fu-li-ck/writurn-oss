# 页面布局契约

`appearance.layout@1` 是 `manifestVersion: 2` 的一种插件贡献。它接收由宿主管理的页面数据，用 JSON 声明组件树和样式。一个插件可以贡献多个布局，也可以同时贡献 `appearance.theme@1` 配色。用户在「外观与阅读 → 页面布局」为各页面选择布局，配色与阅读排版可以独立选择。

## 最小声明

下面的声明仅将宿主列表放进一个容器，可用于验证导入、绑定与选择流程。

```json
{
  "manifestVersion": 2,
  "id": "layout-test",
  "name": "布局契约测试",
  "version": "1.0.0",
  "contributes": [
    {
      "contract": "appearance.layout@1",
      "id": "collections",
      "name": "收藏列表验证",
      "target": { "surface": "library" },
      "tree": {
        "kind": "stack",
        "style": { "padding": 16, "background": "surface" },
        "children": [{ "kind": "slot", "source": "items" }]
      }
    }
  ]
}
```

## 页面和数据

| `target.surface` | 布局区域 | 数据源 |
| --- | --- | --- |
| `library` | 收藏页的结果区域。可用 `target.type` 绑定稳定的 `插件ID/类型ID` | `items` |
| `home` | 首页的最近收藏区域 | `items` |
| `people` | 好友与分享主页的内容区域 | `friends`、`shares` |

每个数据源要在树中挂载一次，可以使用 `slot` 保留宿主默认外观，也可以使用 `repeat` 自定义每条记录。`items` 接收宿主筛选、排序和分组后的结果。`slot` 继续使用内置视图所选的卡片字段和网格或列表。`repeat` 根据作者声明的字段渲染卡片，沿用当前的分组和组名。打开收藏、接受好友和阅读分享等操作由宿主生成。导航、搜索、添加收藏与好友入口以及分享阅读页仍使用宿主界面。

| 数据源 | `text.bind` | `image.bind` |
| --- | --- | --- |
| `items` | `title`、`category`、`excerpt`（最多 300 字符）、`recorded`、`status`、`tags`、`field:字段ID` | `cover` |
| `friends` | `name`、`handle`、`state` | — |
| `shares` | `title`、`sender`、`date`、`message` | — |

`field:字段ID` 需要明确指定 `target.type`，对应字段由当前启用的收藏插件提供。布局接收当前页面已授权显示的数据。账号偏好和布局清单只用于本账户，分享内容保留自己的独立阅读格式。

## 组件和样式

| `kind` | 属性 |
| --- | --- |
| `stack` | `children`，可选 `gap`，从上到下排列 |
| `grid` | `children`，可选 `columns`、`narrowColumns`、`gap` |
| `canvas` | `boxes`，可选 `ratio`。每个区域包含 `x`、`y`、`width`、`height` 和 `node`，坐标及尺寸为百分比。数组顺序决定叠放，窄屏时按该顺序堆叠 |
| `slot` | `source`，放置完整的宿主区域 |
| `repeat` | `source`、`item`，可选 `columns`、`narrowColumns`、`gap`。对记录应用同一组件树，`item` 支持容器、文字和图片 |
| `text` | `text` 或 `bind`，可选 `variant`（`title`、`body` 或 `caption`）和绑定缺值时的 `fallback` |
| `image` | `asset` 或 `bind`，两者同填时素材作为后备。可选 `alt`、`ratio`（宽高比）和 `fit`（`cover` 或 `contain`） |

除 `slot` 外，各节点可使用 `style`。`background`、`color` 和 `border` 接受六位十六进制色值或主题颜色令牌 `background`、`surface`、`text`、`accent`、`muted`、`line`、`tint`、`on-accent`。`padding`、`radius` 和结构的 `gap` 是 0–48 的像素数。`align` 接受 `left`、`center` 或 `right`。网格允许 1–12 宽屏列与 1–4 窄屏列，默认 3 列和 2 列。通过 `canvas` 可在自带插图上放置多组数据。它的坐标由布局作者声明。

贡献层可写 `assets: { "图片ID": "data:image/png;base64,…" }`，也支持 JPEG 和 WebP。每个布局最多 8 张，单张 Base64 数据地址最多 64 KB，每份清单合计最多 76 KB。装饰素材随清单携带。主题的数据和样式接口只接受上述组件与属性，插件无需运行脚本或访问网络。树最多 72 个节点、8 层，记录模板合计最多 48 个节点。

## 检查、选择与回退

1. 在插件中心导入草稿后使用「检查清单」，或向 `POST /api/plugins/validate` 提交 `{draft, references, includeBundled}`。响应会指出非法属性的 JSON 路径，报告特定类型或字段的依赖，以及组合当前可用还是只在对照场景可用。
2. 安装后在「外观与阅读 → 页面布局」选择范围。布局可以跟随「全部收藏」，也可以为某个类型选择不同布局或内置布局。同一范围由一个布局贡献渲染。
3. 停用布局、停用目标收藏类型或缺少字段时，宿主按范围回退并保留原选择。依赖恢复后再次使用原布局。布局偏好可通过 `GET /api/preferences` 的 `layoutPreferences` 获取，通过 `PATCH /api/layout-preferences` 的 `{scope, layout}` 更新。`scope` 为 `home`、`library`、`people` 或 `library:插件ID/类型ID`。`layout` 为 `插件ID/布局ID`、空字符串（内置）或 `null`（移除该范围的选择）。
