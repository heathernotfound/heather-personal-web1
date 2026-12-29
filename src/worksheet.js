// ─────────────────────────────────────────────────────────────
//  worksheet.js —— 作品页的 DOM 纸卡
//   · 详情：标题 / 正文 / 图集翻看 / 视频（B 站、YouTube 嵌入或本地 mp4）/ 外部链接
//   · 表单：添加 / 编辑作品、添加 / 编辑 / 删除版块（仅本地 ?edit=1 编辑模式出现）
//   · 外壳与通用控件在 sheet.js；所有用户文字都走 textContent；链接 / 图片地址校验协议
// ─────────────────────────────────────────────────────────────
import { config } from './config.js';
import { worksStore, safeHref, safeMediaUrl } from './works.js';
import { normalizeWork, normalizeSection, makeId, LIMITS } from './worksSchema.js';
import { createSheetShell, buildMedia, el, shortText } from './sheet.js';

export function createWorksheet({ onChanged } = {}) {
  const S = createSheetShell();
  const { card, open, close, isOpen, begin, toast, head, field, input, textarea, select, armConfirm, commit, resetConfirm } = S;

  // ── 作品详情 ────────────────────────────────────────────────
  function openDetail(section, work) {
    begin('detail');
    const accent = section.accent || config.works.accent;
    head(accent, `${section.label}${section.en ? ' · ' + section.en : ''}`);
    card.appendChild(el('h2', 'wd-title', work.title || '未命名作品'));

    const meta = el('div', 'wd-meta');
    if (work.date) meta.appendChild(el('span', 'wd-date', work.date));
    for (const tg of work.tags || []) meta.appendChild(el('span', 'wd-tag', '#' + tg));
    if (meta.childNodes.length) card.appendChild(meta);

    const media = buildMedia(work);
    if (media) card.appendChild(media);

    if (work.body) card.appendChild(el('p', 'wd-body', work.body));

    const foot = el('div', 'wd-foot');
    if (safeHref(work.link)) {
      const a = el('a', 'wd-btn wd-btn-primary', '打开链接 ↗');
      a.href = work.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer nofollow';
      foot.appendChild(a);
    }
    if (worksStore.editEnabled) {
      const edit = el('button', 'wd-btn wd-btn-ghost', '编辑');
      edit.type = 'button';
      edit.addEventListener('click', () => openItemForm({ sectionId: section.id, item: work }));
      const del = el('button', 'wd-btn wd-btn-ghost wd-btn-danger', '删除');
      del.type = 'button';
      del.addEventListener('click', () =>
        armConfirm(del, '删除', `再点一次：删除「${shortText(work.title)}」`, async () => {
          const draft = worksStore.draft();
          const sec = draft.sections.find((s) => s.id === section.id);
          if (sec) sec.works = sec.works.filter((w) => w.id !== work.id);
          if (await commit(worksStore, draft, '已删除并保存到 src/works.json', onChanged)) close();
        })
      );
      foot.appendChild(edit);
      foot.appendChild(del);
    }
    if (foot.childNodes.length) card.appendChild(foot);
    open();
  }

  // ── 作品表单（添加 / 编辑）──────────────────────────────────
  function openItemForm({ sectionId = null, item = null } = {}) {
    const sections = worksStore.data.sections;
    if (!sections.length) {
      toast('还没有版块，先点「＋ 添加版块」');
      return;
    }
    begin('itemForm');
    const editing = !!item;
    const w = item || {};
    const secId = sectionId && sections.some((s) => s.id === sectionId) ? sectionId : sections[0].id;
    const sec = sections.find((s) => s.id === secId);

    head(sec.accent || config.works.accent, editing ? '编辑作品' : '添加作品');

    const form = el('form', 'wd-form');
    form.noValidate = true;

    const fSection = select(sections.map((s) => ({ value: s.id, label: `${s.label}${s.en ? ' · ' + s.en : ''}` })), secId);
    const fTitle = input(w.title, '作品标题（必填）', LIMITS.title);
    const fDate = input(w.date, '如 2026.12', LIMITS.date);
    const fSummary = input(w.summary, '一句话介绍（显示在卡片上）', LIMITS.summary);
    const fTags = input((w.tags || []).join(', '), '用逗号分隔，如：剪辑, 短片', 140);
    const fCover = input(w.cover, 'works/cover.jpg 或图片网址', LIMITS.url);
    const fBody = textarea(w.body, '详情里的说明文字（可选）', 4);
    const fImages = textarea((w.images || []).join('\n'), '每行一个地址，如：\nworks/photo-1.jpg', 3);
    const fVideo = input(w.video, 'B 站 / YouTube 链接，或 works/demo.mp4', LIMITS.url);
    const fLink = input(w.link, 'https://…（详情底部会出现「打开链接」）', LIMITS.url);

    form.append(
      field('所属版块', fSection),
      field('标题 *', fTitle),
      field('日期', fDate),
      field('一句话简介', fSummary),
      field('标签', fTags),
      field('封面图', fCover, '图片和视频文件放进项目的 public/works/ 文件夹，这里填 works/文件名；也可以直接填图片网址'),
      field('正文', fBody),
      field('图片（多张可在详情里翻看）', fImages, '每行一个地址；填了视频时详情里优先显示视频'),
      field('视频', fVideo, '支持 B 站 / YouTube 视频页链接（会自动转成播放器），或本地文件 works/demo.mp4'),
      field('外部链接', fLink, '只支持 http:// 或 https:// 开头')
    );

    const err = el('div', 'wd-error');
    err.setAttribute('role', 'alert');
    form.appendChild(err);

    const actions = el('div', 'wd-actions');
    const cancel = el('button', 'wd-btn wd-btn-ghost', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', close);
    const save = el('button', 'wd-btn wd-btn-primary', '保存');
    save.type = 'submit';
    actions.append(cancel, save);
    form.appendChild(actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const title = fTitle.value.trim();
      if (!title) {
        err.textContent = '标题不能为空';
        fTitle.focus();
        return;
      }
      const link = fLink.value.trim();
      if (link && !safeHref(link)) {
        err.textContent = '外部链接需要以 http:// 或 https:// 开头';
        fLink.focus();
        return;
      }
      const images = fImages.value
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const badImg = images.find((s) => !safeMediaUrl(s));
      if (badImg) {
        err.textContent = `图片地址不支持：${badImg}`;
        fImages.focus();
        return;
      }
      const video = fVideo.value.trim();
      if (video && !safeMediaUrl(video, { image: false }) && !/^https?:\/\//i.test(video)) {
        err.textContent = '视频地址需要是 http(s) 链接或 works/ 下的文件';
        fVideo.focus();
        return;
      }
      const tags = fTags.value
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, LIMITS.tags);

      const draft = worksStore.draft();
      const targetSec = draft.sections.find((s) => s.id === fSection.value) || draft.sections[0];
      const payload = normalizeWork({
        id: editing ? w.id : makeId('w_'),
        title,
        date: fDate.value,
        summary: fSummary.value,
        tags,
        cover: fCover.value,
        body: fBody.value,
        link,
        images,
        video,
      });

      if (editing) {
        let pos = 0;
        const origin = draft.sections.find((s) => s.works.some((x) => x.id === w.id));
        if (origin) {
          pos = origin.works.findIndex((x) => x.id === w.id);
          origin.works = origin.works.filter((x) => x.id !== w.id);
          if (origin !== targetSec) pos = 0;
        }
        targetSec.works.splice(Math.min(Math.max(0, pos), targetSec.works.length), 0, payload);
      } else {
        targetSec.works.unshift(payload); // 新作品排在最前面
      }

      save.disabled = true;
      cancel.disabled = true;
      save.textContent = '保存中…';
      try {
        await worksStore.save(draft);
        toast('已保存到 src/works.json');
        close();
        onChanged?.();
      } catch (ex) {
        err.textContent = (ex && ex.message) || '保存失败';
        save.disabled = false;
        cancel.disabled = false;
        save.textContent = '保存';
      }
    });

    card.appendChild(form);
    open();
    setTimeout(() => fTitle.focus({ preventScroll: true }), 80);
  }

  // ── 版块表单（添加 / 编辑 / 删除）───────────────────────────
  function nextSectionColor() {
    const used = new Set(worksStore.data.sections.map((x) => String(x.accent || '').toUpperCase()));
    return config.works.sectionColors.find((c) => !used.has(c.toUpperCase())) || config.works.sectionColors[worksStore.data.sections.length % config.works.sectionColors.length];
  }

  function openSectionForm(section = null) {
    const editing = !!section;
    begin('sectionForm');
    const s = section || { label: '', en: '', desc: '', accent: nextSectionColor() };
    let accent = String(s.accent || config.works.accent).toUpperCase();

    head(accent, editing ? '编辑版块' : '添加版块');

    const form = el('form', 'wd-form');
    form.noValidate = true;
    const fLabel = input(s.label, '版块名称，如：视频（必填）', LIMITS.label);
    const fEn = input(s.en, '英文名，如 VIDEO（会印成大标题）', LIMITS.en);
    const fDesc = input(s.desc, '一句简介（可选）', LIMITS.summary);

    const colorWrap = el('div', 'wd-colors');
    const dots = [];
    const syncDots = () => dots.forEach((d) => d.classList.toggle('is-on', d.dataset.color === accent));
    for (const c of config.works.sectionColors) {
      const d = el('button', 'wd-color');
      d.type = 'button';
      d.dataset.color = c.toUpperCase();
      d.style.background = c;
      d.setAttribute('aria-label', '颜色 ' + c);
      d.addEventListener('click', () => {
        accent = c.toUpperCase();
        syncDots();
        card.style.setProperty('--wd-accent', accent);
      });
      dots.push(d);
      colorWrap.appendChild(d);
    }
    syncDots();

    form.append(field('名称 *', fLabel), field('英文名', fEn), field('简介', fDesc), field('颜色', colorWrap));
    const err = el('div', 'wd-error');
    err.setAttribute('role', 'alert');
    form.appendChild(err);

    const actions = el('div', 'wd-actions');
    if (editing) {
      const count = (s.works || []).length;
      const del = el('button', 'wd-btn wd-btn-ghost wd-btn-danger', '删除版块');
      del.type = 'button';
      del.addEventListener('click', () =>
        armConfirm(del, '删除版块', count ? `再点一次：删版块和 ${count} 件作品` : '再点一次：删除版块', async () => {
          const draft = worksStore.draft();
          draft.sections = draft.sections.filter((x) => x.id !== s.id);
          del.disabled = true;
          try {
            await worksStore.save(draft);
            toast('已删除版块并保存到 src/works.json');
            close();
            onChanged?.();
          } catch (ex) {
            err.textContent = (ex && ex.message) || '保存失败';
            del.disabled = false;
            resetConfirm(del, '删除版块');
          }
        })
      );
      actions.appendChild(del);
      actions.appendChild(el('span', 'wd-spacer'));
    }
    const cancel = el('button', 'wd-btn wd-btn-ghost', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', close);
    const save = el('button', 'wd-btn wd-btn-primary', editing ? '保存' : '添加');
    save.type = 'submit';
    actions.append(cancel, save);
    form.appendChild(actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const label = fLabel.value.trim();
      if (!label) {
        err.textContent = '版块名称不能为空';
        fLabel.focus();
        return;
      }
      const draft = worksStore.draft();
      const data = { label, en: fEn.value.trim().toUpperCase(), desc: fDesc.value.trim(), accent };
      if (editing) {
        const target = draft.sections.find((x) => x.id === s.id);
        if (target) Object.assign(target, data);
      } else {
        draft.sections.push(normalizeSection({ id: makeId('s_'), ...data, works: [] }));
      }
      save.disabled = true;
      cancel.disabled = true;
      save.textContent = '保存中…';
      try {
        await worksStore.save(draft);
        toast('已保存到 src/works.json');
        close();
        onChanged?.();
      } catch (ex) {
        err.textContent = (ex && ex.message) || '保存失败';
        save.disabled = false;
        cancel.disabled = false;
        save.textContent = editing ? '保存' : '添加';
      }
    });

    card.appendChild(form);
    open();
    setTimeout(() => fLabel.focus({ preventScroll: true }), 80);
  }

  return { openDetail, openItemForm, openSectionForm, close, isOpen, toast };
}
