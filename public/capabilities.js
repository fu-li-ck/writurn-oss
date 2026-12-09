export { HOST_CAPABILITY, SCRIPT_TOOL } from './plugin-contracts.js';
export { dependencyState } from './plugin-dependencies.js';
import { HOST_CAPABILITY } from './plugin-contracts.js';
export const TOOL_LIMIT = 200000;
export const TOOL_TIMEOUT = 5000;

export const CAPABILITIES = Object.freeze({
  questions: {id:'liucang-questions',name:'问题页',file:'questions.json',description:'围绕问题汇集跨类型材料，保留当前理解。仅自己可见。'},
  'comparative-writing': {id:'liucang-comparative-writing',name:'比较写作',file:'comparative-writing.json',description:'为一篇文章关联多部讨论对象，并从作品回看文章。'},
  'writing-history': {id:'liucang-writing-history',name:'文稿历史版本',file:'writing-history.json',description:'按需记录正式保存的旧稿，比较并取回草稿。停用保留历史，不继续记录。'},
  'reading-addenda': {id:'liucang-reading-addenda',name:'后来补记',file:'reading-addenda.json',description:'在旧批注旁追加现在的理解，保留原判断与各自的时间。'},
  'cloud-sync': { id: 'liucang-cloud-sync', name: '网盘同步预览版', file: 'cloud-sync.json', description: '支持 WebDAV、百度网盘及阿里云盘，自动交换内容、插件与设置，保留冲突版本。' },
  agent: { id: 'liucang-agent', name: 'Agent 助手', file: 'agent.json', description: '连接自己的 API，组合内置与社区工具，整理、写作、搜索和正文排版。' },
  'lan-sync': { id: 'liucang-lan-sync', name: '局域网同步预览版', file: 'lan-sync.json', description: '在同一 Wi-Fi 或手机热点内接收另一实例的新收藏与关联，预览冲突，保留本机已有内容。' },
  research: { id: 'liucang-research', name: '学术检索', file: 'research.json', description: '通过 Crossref 检索论文、章节和 DOI，预览公开文章元数据。停用后保留已收藏资料。' },
  douban: { id: 'liucang-douban', name: '豆瓣连接', file: 'douban.json', description: '搜索作品、解析详情和导入豆瓣收藏。停用后保留已有来源与阅读记录。' },
  weread: { id: 'liucang-weread', name: '微信读书连接', file: 'weread.json', description: '读取微信读书书架、划线和想法，补全原版资料。密钥仅用于当次请求。' },
  netease: { id: 'liucang-netease', name: '网易云音乐连接', file: 'netease.json', description: '导入网易云音乐专辑。已导入的收藏可独立保留。' },
  'music-catalog': { id: 'liucang-music-catalog', name: '音乐资料库', file: 'music-catalog.json', description: '检索 MusicBrainz、Apple 音乐目录和国会图书馆，选择具体发行版本。' },
  documents: { id: 'liucang-documents', name: '文稿解析', file: 'documents.json', description: '在本机解析 Word 和 PDF，先预览再加入文稿。纯文本与 Markdown 可直接使用。' },
  'ticket-ocr': { id: 'liucang-ticket-ocr', name: '票根识别', file: 'ticket-ocr.json', description: '在本机识别票根图片。停用后仍可手动填写票根、查看原图和观影记录。' },
});

export const COMPANIONS = Object.freeze({
  'liucang-books': ['douban', 'weread', 'documents'],
  'liucang-films': ['douban', 'ticket-ocr', 'documents'],
  'liucang-music': ['douban', 'netease', 'music-catalog', 'documents'],
  'liucang-essays': ['documents'],
  'liucang-longform': ['documents'],
  'liucang-articles': ['research', 'documents'],
});

export function hasCapability(registry, name) {
  const capability = CAPABILITIES[name];
  return Boolean(capability && registry.list(HOST_CAPABILITY).some(entry => entry.plugin === capability.id && entry.capability === name));
}


const writing = { page: 'writing', label: '打开写作书桌' };
const books = { page: 'library', type: 'liucang-books/book', label: '前往书籍' };
const films = { page: 'library', type: 'liucang-films/film', label: '前往电影' };
const music = { page: 'library', type: 'liucang-music/music', label: '前往音乐' };
const inventory = [
  ['收藏与资料', {
    books: {}, films: {}, music: {}, articles: {},
  }],
  ['写作与研究', {
    essays: { entry: { page: 'writing', label: '进入写作室' } },
    longform: { entry: { page: 'longform', label: '进入长篇书桌' } },
    questions: { entry: { page: 'questions', label: '打开问题页' }, location: '在书桌的问题页汇集不同类型的作品与片段' },
    'comparative-writing': { entry: { page: 'writing', label: '进入比较写作' }, location: '在随笔写作室展开「讨论的作品」，关联多部作品' },
    'writing-history': { entry: writing, location: '打开已保存文稿，在写作室点「历史版本」查看与取回旧稿' },
    'reading-addenda': { entry: books, location: '打开书籍详情中的旧批注，点「写一则后来补记」' },
    documents: { entry: writing, location: '在写作室导入 Word 或 PDF 时使用' },
    research: { entry: { page: 'articles', label: '打开论文博客' }, location: '在论文博客中检索公开文献' },
    agent: { entry: { page: 'agent', label: '打开 Agent 工作台' } },
    'writing-tools': { legacy: true },
  }],
  ['展示与分享', {
    'book-export': { entry: { page: 'bookExport', label: '制作报告' } },
    room: { entry: { page: 'room', label: '进入房间' } },
    'friend-sharing': { entry: { page: 'people', label: '打开好友分享' } },
  }],
  ['导入与连接', {
    douban: { entry: { page: 'library', label: '打开收藏库' }, location: '在收藏页搜索作品或导入豆瓣收藏' },
    weread: { entry: books, location: '在书籍收藏中导入书架与阅读记录' },
    netease: { entry: music, location: '在音乐收藏中导入网易云专辑' },
    'music-catalog': { entry: music, location: '在音乐收藏中检索具体发行版本' },
    'ticket-ocr': { entry: films, location: '在电影的观影记录中添加票根' },
    'lan-sync': {}, 'cloud-sync': {},
  }],
];

export const bundledListings = new Map(inventory.flatMap(([group, packages]) =>
  Object.entries(packages).map(([name, options]) => ['/plugins/' + name + '.json', { group, ...options }])
));
