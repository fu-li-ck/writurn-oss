export function draftPayload(form) {
  const values = {};
  for (const [key,value] of new FormData(form)) if (typeof value === 'string' && key !== 'image') values[key] = value;
  return { form: form.dataset.form, item: form.dataset.id || '', book: form.dataset.book || '', values,
    imageOmitted: Boolean(form.elements.image?.files?.length || form.catalogCover || form.catalogRefs?.length) };
}
export function mountWritingDraft(form, { request, isCurrent, draft }) {
  let id = draft?.id || crypto.randomUUID(); let revision = draft?.revision || 0;
  let saved = JSON.stringify(draftPayload(form));
  let timer, chain = Promise.resolve(), stopped = false, conflict = false;
  const status = form.querySelector('[data-draft-status]');
  const label = text => { if (status) status.textContent = text; };
  const payload = () => JSON.stringify(draftPayload(form));
  async function flush() {
    clearTimeout(timer);
    chain = chain.catch(() => {}).then(async () => {
      if (stopped || !isCurrent()) return;
      if (conflict) throw Object.assign(new Error('草稿在另一处有更新，请使用「保存副本」保留当前文字'), { status: 409 });
      const current = payload(); if (current === saved) return;
      label('正在保存草稿…');
      try {
        const result = await request('/api/writing-drafts/' + id, 'PUT', { revision, payload: JSON.parse(current) });
        revision = result.draft.revision; saved = current;
        label(payload() !== saved ? '有改动，等待保存…' : JSON.parse(current).imageOmitted ? '文字草稿已保存 · 图片与待选资料需重新选择' : '草稿已自动保存');
      } catch (error) {
        conflict = error.status === 409;
        label(conflict ? '草稿在另一处有更新，请保存副本' : '草稿保存失败 · 请重试或下载文稿');
        throw error;
      }
    });
    return chain;
  }
  function schedule() {
    if (stopped || !isCurrent() || payload() === saved) return;
    label('有改动，等待保存…'); clearTimeout(timer);
    timer = setTimeout(() => flush().catch(() => {}), 900);
  }
  form.addEventListener('input',schedule); form.addEventListener('change',schedule);
  label(draft ? '已恢复草稿' : '修改后自动保存草稿');
  return { schedule, flush, save: () => { if (!revision) saved = ''; return flush(); }, clean: () => payload() === saved,
    fork: async () => { await chain.catch(() => {}); id=crypto.randomUUID(); revision=0; conflict=false; saved=''; return flush(); },
    finish: async () => {
      stopped=true; clearTimeout(timer); await chain.catch(() => {});
      if (revision) await request(`/api/writing-drafts/${id}?revision=${revision}`,'DELETE');
    },
    resume: () => {
      id=crypto.randomUUID(); revision=0; conflict=false; stopped=false; saved=payload();
      label('文稿已保存 · 继续修改会自动存为草稿');
    },
    leave: () => { clearTimeout(timer); if (!stopped) flush().catch(() => {}); },
  };
}
