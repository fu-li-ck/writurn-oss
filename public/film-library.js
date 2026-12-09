export const FILM_RECORD_FILTERS = { tickets: '有票根', rewatch: '重看' };
export function filmMatches(item,filter,records={}) {
  if(filter.year && String(item.fields['release-year']||'')!==filter.year)return false;
  const record=records[item.id]||{};
  return !filter.focus || filter.focus==='all' || (filter.focus==='queued'&&item.status==='queued') ||
    (filter.focus==='done'&&item.status==='done') || (filter.focus==='tickets'&&record.tickets>0) || (filter.focus==='rewatch'&&record.viewings>1);
}
export function filmRecordFilters(items, records, focus = 'all', pending = '', note = '') {
  const films = items.filter(item => item.type === 'liucang-films/film');
  return Object.entries(FILM_RECORD_FILTERS).map(([key, label]) => {
    const count = pending || films.filter(item => filmMatches(item, { focus: key }, records)).length;
    return `<button type="button" class="button secondary" data-action="film-focus" data-value="${key}" aria-pressed="${focus === key}"${note ? ` title="${note}"` : ''}>${label}<span class="shelf-tool-count">${count}</span></button>`;
  }).join('');
}
