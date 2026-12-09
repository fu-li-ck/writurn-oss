import { documentMathRanges } from './document-math.js';

export const DOCUMENT_UPLOAD_LIMIT = 10 * 1024 * 1024;
export const WRITING_COMMANDS = Object.freeze({ heading: '小标题', bold: '粗体', italic: '斜体', highlight: '高亮', quote: '引文', list: '列表', numbered: '编号', code: '行内代码', math:'行内公式', equation:'独立公式' });

export function writingRevisions(initial) {
  const past = [];
  const future = [];
  let current = initial;
  let lastEdit = '', lastTime = 0;
  return {
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    record(next, inputType = '', time = 0) {
      if (current.body !== next.body || current.format !== next.format) {
        const group = /^(insertText|insertCompositionText)$/.test(inputType) ? 'typing'
          : /^deleteContent(Backward|Forward)$/.test(inputType) ? inputType : '';
        const delta = next.body.length - current.body.length;
        const expected = current.end + (group === 'deleteContentForward' ? 0 : delta);
        const consecutive = group && group === lastEdit && time - lastTime < 750
          && current.format === next.format && current.start === current.end
          && next.start === next.end && next.end === expected;
        if (!consecutive) {
          past.push(current);
          if (past.length > 40) past.shift();
        }
        future.length = 0;
        lastEdit = group;
        lastTime = time;
      } else if (current.start !== next.start || current.end !== next.end) {
        lastEdit = '';
      }
      current = next;
    },
    move(direction) {
      const from = direction === 'redo' ? future : past;
      const to = direction === 'redo' ? past : future;
      if (!from.length) return null;
      to.push(current);
      lastEdit = '';
      current = from.pop();
      return current;
    },
  };
}

export function writingEdit(value, start, end, kind) {
  if(kind==='math'||kind==='equation') {
    const selection=value.slice(start,end)||'x^2',block=kind==='equation';
    const before=block ? (start&&!value.slice(0,start).endsWith('\n\n')?'\n\n':'')+'$$\n' : '$';
    const after=block ? '\n$$'+(end<value.length&&!value.slice(end).startsWith('\n\n')?'\n\n':'') : '$';
    return {start,end,text:before+selection+after,caretStart:start+before.length,caretEnd:start+before.length+selection.length};
  }
  const wrappers = { bold: '**', italic: '*', highlight: '==', code: '`' };
  if (Object.hasOwn(wrappers, kind)) {
    const marker = wrappers[kind];
    const selection = value.slice(start, end);
    if (start >= marker.length && value.slice(start-marker.length,start) === marker && value.slice(end,end+marker.length) === marker) {
      return { start:start-marker.length, end:end+marker.length, text:selection, caretStart:start-marker.length, caretEnd:end-marker.length };
    }
    if (selection.length >= marker.length*2 && selection.startsWith(marker) && selection.endsWith(marker)) {
      return { start, end, text:selection.slice(marker.length,-marker.length), caretStart:start, caretEnd:end-marker.length*2 };
    }
    return { start, end, text: marker + selection + marker, caretStart: start + marker.length, caretEnd: end + marker.length };
  }
  const prefixes = { heading: '# ', quote: '> ', list: '- ', numbered: '1. ' };
  if (!Object.hasOwn(prefixes, kind)) return null;
  const from = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
  const last = value.indexOf('\n', end > start && value[end - 1] === '\n' ? end - 1 : end);
  const to = last < 0 ? value.length : last;
  const lines = value.slice(from, to).split('\n');
  const pattern = { heading:/^#{1,3} /, quote:/^> /, list:/^- /, numbered:/^\d+\. / }[kind];
  const remove = lines.every(line => pattern.test(line));
  const text = lines.map((line, i) => remove ? line.replace(pattern,'') : (kind === 'numbered' ? `${i + 1}. ` : prefixes[kind]) + line).join('\n');
  return { start: from, end: to, text, caretStart: start === end ? from + text.length : from, caretEnd: from + text.length };
}

export function writingMathEdit(value,start,end,source,display=true) {
  if(![start,end].every(Number.isInteger)||start<0||end<start||end>value.length)throw new Error('公式位置已失效，请重新打开');
  let before=value.slice(0,start),after=value.slice(end);
  if(source===null){
    for(let changed=true;changed;){changed=false;for(const marker of ['**','==','*'])if(before.endsWith(marker)&&after.startsWith(marker)){before=before.slice(0,-marker.length);after=after.slice(marker.length);changed=true;break;}}
    return {value:before+after,start:before.length,end:before.length};
  }
  const prefix=display&&before&&!/\r?\n[ \t]*\r?\n$/.test(before)?'\n\n':'';
  const suffix=display&&after&&!/^\r?\n[ \t]*\r?\n/.test(after)?'\n\n':'';
  const formula=display?'$$\n'+source+'\n$$':'$'+source+'$';
  return {value:before+prefix+formula+suffix+after,start:start+prefix.length,end:start+prefix.length+formula.length};
}

export function writingStats(value) {
  const characters = [...value.replace(/\s/g,'')].length;
  const paragraphs = value.trim() ? value.trim().split(/\n\s*\n/).length : 0;
  return { characters, paragraphs, minutes: characters ? Math.max(1,Math.ceil(characters/400)) : 0 };
}

export function writingHeadings(value) {
  return Array.from(value.matchAll(/^(#{1,3})[ \t]+([^\r\n]+)$/gm), match => ({ offset: match.index, title: match[2].trim(), level: match[1].length }));
}

export function writingBlocks(value) {
  const blocks=[],math=documentMathRanges(value); let start=0;
  for (const match of value.matchAll(/\r?\n[ \t]*(?:\r?\n)+/g)) {
    if(math.some(range=>match.index>=range.start&&match.index<range.end))continue;
    if (match.index > start) blocks.push({start,end:match.index});
    start=match.index+match[0].length;
  }
  blocks.push({start,end:value.length});
  return blocks;
}

// Remove only the separator between two adjacent source ranges. Text, Markdown
// markers and any document prefix remain byte-for-byte intact.
export function mergeWritingBlocks(source, left, right) {
  if (![left?.start,left?.end,right?.start,right?.end].every(Number.isInteger) ||
    left.start<0 || left.end<left.start || right.start<left.end || right.end<right.start || right.end>source.length) return null;
  const separator=source.slice(left.end,right.start);
  if (!/^\n[\s]*\n$/.test(separator)) return null;
  return {value:source.slice(0,left.end)+source.slice(right.start),caret:left.end,
    start:left.start,end:left.end+right.end-right.start,delta:left.end-right.start};
}

export function writingInsertHeading(value, position, level = 1) {
  const nextLine = value.indexOf('\n',position);
  const start = nextLine < 0 ? value.length : nextLine;
  const prefix = start ? '\n\n' : '';
  const marker = '#'.repeat(Math.max(1,Math.min(3,Number(level) || 1))) + ' ';
  const text = prefix + marker + '新章节' + '\n\n';
  const caretStart = start + prefix.length + marker.length;
  return { start, end:start, text, caretStart, caretEnd:caretStart+3 };
}

// DOM text chunks retain their reading order while Markdown punctuation is absent.
// Return a UTF-16 source offset, matching textarea selections without rewriting text.
export function writingClickOffset(source,chunks,index,offset) {
  let cursor=0;
  for(let i=0;i<chunks.length;i++) {
    const text=chunks[i],start=source.indexOf(text,cursor);
    if(start<0){if(i===index)return null;continue;}
    if(i===index){let point=start+Math.max(0,Math.min(text.length,offset));if(point>0&&point<source.length&&/[\uD800-\uDBFF]/.test(source[point-1])&&/[\uDC00-\uDFFF]/.test(source[point]))point--;return point;}
    cursor=start+text.length;
  }
  return null;
}

export function moveWritingSection(source,from,to,after=false) {
  const headings=writingHeadings(source),entry=headings.find(h=>h.offset===from),target=headings.find(h=>h.offset===to);
  if(!entry||!target||from===to)return source;
  const end=headings.find(h=>h.offset>from&&h.level<=entry.level)?.offset??source.length;
  const destination=after?(headings.find(h=>h.offset>to&&h.level<=target.level)?.offset??source.length):to;
  if(destination>=from&&destination<=end)return source;
  const chunk=source.slice(from,end),rest=source.slice(0,from)+source.slice(end),offset=destination>from?destination-(end-from):destination;
  return rest.slice(0,offset)+(offset && rest[offset-1]!=='\n'?'\n\n':'')+chunk+(chunk.endsWith('\n')?'':'\n\n')+rest.slice(offset);
}
