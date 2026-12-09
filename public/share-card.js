import { PLAIN_TEXT } from './document-format.js';

export const SHARE_PARTS = Object.freeze({ body: '正文', image: '封面或照片', fields: '字段和状态', source: '来源链接' });

export function projectShare(item, parts) {
  return {
    id: item.id, title: item.title, category: item.category,
    recorded: parts.includes('fields') ? item.recorded : '',
    status: parts.includes('fields') ? item.status : 'none',
    displayFields: parts.includes('fields') ? item.displayFields : [],
    tags: parts.includes('fields') ? item.tags : [],
    body: parts.includes('body') ? item.body : '',
    bodyFormat: parts.includes('body') ? item.bodyFormat : PLAIN_TEXT,
    cover: parts.includes('image') ? item.cover : '',
    source: parts.includes('source') ? item.source : '',
  };
}
