import { setDocumentColumns } from './document-format.js';

const text = { type: 'string', maxLength: 40000 };
const tool = (name, description, properties) => ({ type: 'function', function: { name, description,
  parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } } });
export const AGENT_TOOLS = [
  tool('search_collection', '搜索用户本次选中的收藏，返回匹配内容。', { query: text }),
  tool('organize_collection', '按分类或标签生成分组清单，不修改收藏。', { by: { type: 'string', enum: ['category', 'tags'] } }),
  tool('clean_text', '清理行尾空格和多余空行。', { text }),
  tool('draft_document', '生成可编辑文稿预览，写作和润色时使用，不保存原件。', { title: { type: 'string', maxLength: 150 }, text }),
  tool('layout_document', '生成单栏或双栏 Markdown 正文排版预览，不改变应用界面。', { text, columns: { type: 'integer', enum: [1, 2] } }),
];
export const RESEARCH_TOOL = tool('search_research', '通过 Crossref 搜索公开学术资料，不是通用网页搜索。', { query: { type: 'string', maxLength: 250 } });
export const scriptDefinition = (entry, index) => tool(`community_${index}`, `${entry.name}：隔离离线文本工具。${entry.inputHint || ''}`, { input: text });

export const TOOL_LABELS = { search_collection: '搜索收藏', organize_collection: '整理清单', clean_text: '清理文字', draft_document: '起草文稿', layout_document: '正文排版', search_research: '搜索学术资料' };
export function matchesCollection(item, query) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const source = [item.title, item.category, ...(item.tags || []), item.body].filter(Boolean).join('\n').toLocaleLowerCase();
  return words.every(word => source.includes(word));
}

// Use plain Markdown text, never interpret titles as links or markup.
const label = value => String(value || '').replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}\[\]()<>#+.!|~-]/g, '\\$&');
export function toolDocument(name, output) {
  if (output?.body !== undefined) return output;
  if (name === 'clean_text') return { title: '整理后的文字', body: output };
  if (name === 'search_collection') return { title: '收藏搜索结果', body: output.length ? output.map(item => {
    const title = /^[0-9a-f-]{36}$/.test(item.id) ? `[${label(item.title)}](/items/${item.id})` : label(item.title);
    return `- ${title}${item.category ? ` · ${label(item.category)}` : ''}${item.body ? `\n  ${label(item.body.slice(0, 180))}${item.body.length > 180 ? '…' : ''}` : ''}`;
  }).join('\n') : '没有找到匹配的收藏。' };
  if (name === 'search_research') return { title:'学术搜索结果', body:(output.results || []).map(item => `- ${label(item.title)}\n  ${label([item.author,item.year,item.doi].filter(Boolean).join(' · '))}`).join('\n') || '未找到学术资料。' };
  if (name === 'organize_collection') return { title: '收藏整理清单', body: Object.entries(output).map(([group, rows]) => `## ${label(group)}\n\n${rows.map(item => `- ${label(item.title)}`).join('\n')}`).join('\n\n') || '尚未选择收藏。' };
  return null;
}

export function validateArguments(definition, args) {
  const schema = definition.function.parameters;
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(k => !Object.hasOwn(schema.properties, k))) throw new Error('工具参数格式不正确');
  for (const [key, rule] of Object.entries(schema.properties)) {
    const value = args[key];
    if ((rule.type === 'string' && (typeof value !== 'string' || value.length > rule.maxLength)) ||
      (rule.type === 'integer' && !Number.isInteger(value)) || (rule.enum && !rule.enum.includes(value))) throw new Error(`工具参数 ${key} 无效`);
  }
  return args;
}

export function executeBuiltin(name, args, items) {
  const definition = AGENT_TOOLS.find(t => t.function.name === name);
  if (!definition) throw new Error('未知工具');
  validateArguments(definition, args);
  if (name === 'search_collection') {
    return items.filter(item => matchesCollection(item, args.query)).slice(0, 20);
  }
  if (name === 'organize_collection') {
    const groups = Object.create(null);
    for (const item of items) for (const key of new Set(args.by === 'tags' ? item.tags?.length ? item.tags : ['未标记'] : [item.category || '未分类'])) {
      (groups[key] ||= []).push({ id: item.id, title: item.title });
    }
    return groups;
  }
  if (name === 'clean_text') return args.text.replace(/\r\n?/g, '\n').replace(/[\t ]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  if (name === 'draft_document') return { title: args.title, body: args.text };
  return { title: '排版文稿', body: setDocumentColumns(args.text, args.columns) };
}
