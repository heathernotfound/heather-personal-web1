// ─────────────────────────────────────────────────────────────
//  hobbiesheet.js —— 爱好页的 DOM 纸卡
//   · 详情：书名+作者+评分 / 读后感、观后感、配方 + 做法 + 饮后感
//   · 表单：添加 / 编辑条目（按板块造型 book / tape / glass 切换字段）、板块表单
//   · 外壳与通用控件在 sheet.js；仅本地 ?edit=1 编辑模式出现编辑按钮
// ─────────────────────────────────────────────────────────────
import { config } from './config.js';
import { hobbiesStore, kindMeta } from './hobbies.js';
import { resolveAsset, safeHref, safeMediaUrl } from './media.js';
import { normalizeHobbyItem, normalizeHobbySection, makeHobbyId, HOBBY_LIMITS, HOBBY_KINDS, GLASS_TYPES } from './hobbiesSchema.js';
import { createSheetShell, el, shortText } from './sheet.js';

const KIND_OPTIONS = [
  { value: 'book', label: '书 · 读后感' },
  { value: 'tape', label: '磁带 · 观后感' },
  { value: 'glass', label: '酒杯 · 配方与饮后感' },
];

function starsText(rating) {
  const r = Math.max(0, Math.min(5, rating | 0));
  return '★'.repeat(r) + '☆'.repeat(5 - r);
}

function splitLines(text) {
  return String(text || '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitParagraphs(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createHobbySheet({ onChanged } = {}) {
  const S = createSheetShell();
  const { card, open, close, isOpen, begin, toast, head, field, input, textarea, select, armConfirm, resetConfirm } = S;

  // ── 条目详情 ────────────────────────────────────────────────
  function openDetail(section, item) {
    begin('detail');
    const meta = kindMeta(section.kind);
    const accent = section.accent || config.hobbies.accent;
    head(accent, `${section.label}${section.en ? ' · ' + section.en : ''}`);
    card.appendChild(el('h2', 'wd-title', item.title || '未命名'));

    const metaRow = el('div', 'wd-meta');
    if (item.creator) metaRow.appendChild(el('span', 'wd-date', `${meta.creatorLabel}：${item.creator}`));
    if (item.date) metaRow.appendChild(el('span', 'wd-date', item.date));
    if (item.rating > 0) {
      const st = el('span', 'wd-stars', starsText(item.rating));
      st.setAttribute('aria-label', `评分 ${item.rating} / 5`);
      metaRow.appendChild(st);
    }
    for (const tg of item.tags || []) metaRow.appendChild(el('span', 'wd-tag', '#' + tg));
    if (metaRow.childNodes.length) card.appendChild(metaRow);

    if (item.summary) card.appendChild(el('p', 'wd-lead', `“${item.summary}”`));

    // 书：有封面图就展示
    if (item.cover && safeMediaUrl(item.cover)) {
      const fig = el('div', 'wd-media wd-bookcover');
      const img = document.createElement('img');
      img.className = 'wd-shot';
      img.alt = item.title || '';
      img.decoding = 'async';
      img.src = resolveAsset(item.cover);
      fig.appendChild(img);
      card.appendChild(fig);
    }

    // 酒：配方 + 做法
    if (section.kind === 'glass' && (item.recipe || item.method)) {
      const box = el('div', 'wd-recipe');
      box.appendChild(el('h3', 'wd-subhead', '配方'));
      const ul = el('ul', 'wd-recipe-list');
      for (const line of splitLines(item.recipe)) ul.appendChild(el('li', '', line));
      if (ul.childNodes.length) box.appendChild(ul);
      if (item.method) {
        box.appendChild(el('h3', 'wd-subhead', '做法'));
        for (const p of splitParagraphs(item.method)) box.appendChild(el('p', 'wd-recipe-text', p));
      }
      card.appendChild(box);
    }

    if (item.body) {
      card.appendChild(el('h3', 'wd-subhead', meta.bodyLabel));
      for (const p of splitParagraphs(item.body)) card.appendChild(el('p', 'wd-body', p));
    }

    const foot = el('div', 'wd-foot');
    if (safeHref(item.link)) {
      const a = el('a', 'wd-btn wd-btn-primary', '打开链接 ↗');
      a.href = item.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer nofollow';
      foot.appendChild(a);
    }
    if (hobbiesStore.editEnabled) {
      const edit = el('button', 'wd-btn wd-btn-ghost', '编辑');
      edit.type = 'button';
      edit.addEventListener('click', () => openItemForm({ sectionId: section.id, item }));
      const del = el('button', 'wd-btn wd-btn-ghost wd-btn-danger', '删除');
      del.type = 'button';
      del.addEventListener('click', () =>
        armConfirm(del, '删除', `再点一次：删除「${shortText(item.title)}」`, async () => {
          const draft = hobbiesStore.draft();
          const sec = draft.sections.find((s) => s.id === section.id);
          if (sec) sec.items = sec.items.filter((x) => x.id !== item.id);
          del.disabled = true;
          try {
            await hobbiesStore.save(draft);
            toast('已删除并保存到 src/hobbies.json');
            close();
            onChanged?.();
          } catch (ex) {
            toast('删除失败：' + ((ex && ex.message) || '保存失败'));
            del.disabled = false;
            resetConfirm(del, '删除');
          }
        })
      );
      foot.appendChild(edit);
      foot.appendChild(del);
    }
    if (foot.childNodes.length) card.appendChild(foot);
    open();
  }

  // ── 条目表单（添加 / 编辑）──────────────────────────────────
  function openItemForm({ sectionId = null, item = null } = {}) {
    const sections = hobbiesStore.data.sections;
    if (!sections.length) {
      toast('还没有板块，先点「＋ 添加版块」');
      return;
    }
    begin('itemForm');
    const editing = !!item;
    const it = item || {};
    const secId = sectionId && sections.some((s) => s.id === sectionId) ? sectionId : sections[0].id;
    const fixedSec = sections.find((s) => s.id === secId);
    const kind = fixedSec.kind;
    const meta = kindMeta(kind);
    const accent = fixedSec.accent || config.hobbies.accent;

    head(accent, editing ? '编辑内容' : kind === 'book' ? '添加一本书' : kind === 'tape' ? '添加一部' : '添加一杯酒');

    const form = el('form', 'wd-form');
    form.noValidate = true;

    const fTitle = input(it.title, `${meta.titleLabel}（必填，会印在造型上）`, HOBBY_LIMITS.title);
    const fCreator = input(it.creator, `${meta.creatorLabel}（可选）`, HOBBY_LIMITS.creator);
    const fDate = input(it.date, '如 2026.12', HOBBY_LIMITS.date);
    const ratingOpts = [{ value: '0', label: '暂不评分' }];
    for (let n = 1; n <= 5; n++) ratingOpts.push({ value: String(n), label: `${starsText(n)}  ${n} 星` });
    const fRating = select(ratingOpts, String(it.rating || 0));
    const fTags = input((it.tags || []).join(', '), '用逗号分隔，如：小说, 随笔', 140);
    const fSummary = input(it.summary, '一句话短评（印在造型上，可留空）', HOBBY_LIMITS.summary);
    const fBody = textarea(it.body, `${meta.bodyLabel}（可多写几段，空一行分段）`, 5);
    const fLink = input(it.link, 'https://…（详情底部会出现「打开链接」）', HOBBY_LIMITS.url);

    form.append(
      field(`${meta.titleLabel} *`, fTitle),
      field(meta.creatorLabel, fCreator),
      field('日期', fDate),
      field('评分', fRating),
      field('标签', fTags),
      field('一句话短评', fSummary)
    );

    let fCover = null;
    if (kind === 'book') {
      fCover = input(it.cover, 'hobbies/cover.jpg 或图片网址', HOBBY_LIMITS.url);
      form.append(field('封面图（可选）', fCover, '图片放进项目的 public/hobbies/ 文件夹，这里填 hobbies/文件名；不填就用板块颜色 + 书名自动排一个封面'));
    }

    let fGlass = null;
    let fRecipe = null;
    let fMethod = null;
    let tint = it.tint || '';
    if (kind === 'glass') {
      fGlass = select(config.hobbies.glasses.map((g) => ({ value: g.id, label: g.label })), GLASS_TYPES.includes(it.glass) ? it.glass : 'rocks');
      const tintWrap = el('div', 'wd-colors');
      const dots = [];
      const syncDots = () => dots.forEach((d) => d.classList.toggle('is-on', d.dataset.color === tint));
      const addDot = (color, label, value) => {
        const d = el('button', 'wd-color');
        d.type = 'button';
        d.dataset.color = value;
        d.style.background = color;
        d.setAttribute('aria-label', label);
        d.title = label;
        d.addEventListener('click', () => {
          tint = value;
          syncDots();
        });
        dots.push(d);
        tintWrap.appendChild(d);
      };
      // “默认”色点用板块色 + 斜线表示跟随板块
      const def = el('button', 'wd-color wd-color-default');
      def.type = 'button';
      def.dataset.color = '';
      def.style.background = accent;
      def.setAttribute('aria-label', '默认（跟随板块色）');
      def.title = '默认（跟随板块色）';
      def.addEventListener('click', () => {
        tint = '';
        syncDots();
      });
      dots.push(def);
      tintWrap.appendChild(def);
      for (const t of config.hobbies.tints) addDot(t.color, t.label, t.color);
      syncDots();
      fRecipe = textarea(it.recipe, '每行一种配料，如：\n金酒 45ml\n汤力水 120ml', 4);
      fMethod = textarea(it.method, '做法（可选，多行）', 3);
      form.append(
        field('杯型', fGlass),
        field('酒液颜色', tintWrap),
        field('配方（每行一种配料）', fRecipe),
        field('做法', fMethod)
      );
    }

    form.append(field(meta.bodyLabel, fBody), field('外部链接', fLink));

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
        err.textContent = `${meta.titleLabel}不能为空`;
        fTitle.focus();
        return;
      }
      const link = fLink.value.trim();
      if (link && !safeHref(link)) {
        err.textContent = '外部链接需要以 http:// 或 https:// 开头';
        fLink.focus();
        return;
      }
      const cover = fCover ? fCover.value.trim() : '';
      if (cover && !safeMediaUrl(cover)) {
        err.textContent = '封面图地址不支持（请填 http(s) 网址或 hobbies/ 下的文件）';
        fCover.focus();
        return;
      }
      const rating = Math.max(0, Math.min(5, parseInt(fRating.value, 10) || 0));
      const tags = fTags.value
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, HOBBY_LIMITS.tags);

      const draft = hobbiesStore.draft();
      const targetSec = draft.sections.find((s) => s.id === secId) || draft.sections[0];
      const payload = normalizeHobbyItem({
        id: editing ? it.id : makeHobbyId('h_'),
        title,
        creator: fCreator.value,
        date: fDate.value,
        rating,
        tags,
        summary: fSummary.value,
        body: fBody.value,
        link,
        cover: kind === 'book' ? cover : '',
        recipe: kind === 'glass' ? fRecipe.value : '',
        method: kind === 'glass' ? fMethod.value : '',
        glass: kind === 'glass' ? fGlass.value : 'rocks',
        tint: kind === 'glass' ? tint : '',
      });

      if (editing) {
        const origin = draft.sections.find((s) => s.items.some((x) => x.id === it.id));
        let pos = 0;
        if (origin) {
          pos = origin.items.findIndex((x) => x.id === it.id);
          origin.items = origin.items.filter((x) => x.id !== it.id);
          if (origin !== targetSec) pos = 0;
        }
        targetSec.items.splice(Math.min(Math.max(0, pos), targetSec.items.length), 0, payload);
      } else {
        targetSec.items.unshift(payload); // 新内容排在最前面
      }

      save.disabled = true;
      cancel.disabled = true;
      save.textContent = '保存中…';
      try {
        await hobbiesStore.save(draft);
        toast('已保存到 src/hobbies.json');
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

  // ── 板块表单（添加 / 编辑 / 删除）───────────────────────────
  function nextSectionColor() {
    const used = new Set(hobbiesStore.data.sections.map((x) => String(x.accent || '').toUpperCase()));
    const list = config.hobbies.sectionColors;
    return list.find((c) => !used.has(c.toUpperCase())) || list[hobbiesStore.data.sections.length % list.length];
  }

  function openSectionForm(section = null) {
    const editing = !!section;
    begin('sectionForm');
    const s = section || { label: '', en: '', desc: '', accent: nextSectionColor(), kind: 'book' };
    let accent = String(s.accent || config.hobbies.accent).toUpperCase();
    let kind = HOBBY_KINDS.includes(s.kind) ? s.kind : 'book';

    head(accent, editing ? '编辑版块' : '添加版块');

    const form = el('form', 'wd-form');
    form.noValidate = true;
    const fLabel = input(s.label, '板块名称，如：音乐（必填）', HOBBY_LIMITS.label);
    const fEn = input(s.en, '英文名，如 MUSIC（会印成大标题）', HOBBY_LIMITS.en);
    const fDesc = input(s.desc, '一句简介（可选）', HOBBY_LIMITS.desc);
    const fKind = select(KIND_OPTIONS, kind);
    fKind.addEventListener('change', () => {
      kind = fKind.value;
    });

    const colorWrap = el('div', 'wd-colors');
    const dots = [];
    const syncDots = () => dots.forEach((d) => d.classList.toggle('is-on', d.dataset.color === accent));
    for (const c of config.hobbies.sectionColors) {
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

    form.append(
      field('名称 *', fLabel),
      field('英文名', fEn),
      field('简介', fDesc),
      field('条目造型', fKind, editing ? '换造型会改变这个板块里每条内容的展示样式' : '新板块里的每条内容要做成什么样子'),
      field('颜色', colorWrap)
    );
    const err = el('div', 'wd-error');
    err.setAttribute('role', 'alert');
    form.appendChild(err);

    const actions = el('div', 'wd-actions');
    if (editing) {
      const count = (s.items || []).length;
      const unit = kindMeta(s.kind).unit;
      const del = el('button', 'wd-btn wd-btn-ghost wd-btn-danger', '删除版块');
      del.type = 'button';
      del.addEventListener('click', () =>
        armConfirm(del, '删除版块', count ? `再点一次：删板块和 ${count} ${unit}` : '再点一次：删除版块', async () => {
          const draft = hobbiesStore.draft();
          draft.sections = draft.sections.filter((x) => x.id !== s.id);
          del.disabled = true;
          try {
            await hobbiesStore.save(draft);
            toast('已删除版块并保存到 src/hobbies.json');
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
        err.textContent = '板块名称不能为空';
        fLabel.focus();
        return;
      }
      const draft = hobbiesStore.draft();
      const data = { label, en: fEn.value.trim().toUpperCase(), desc: fDesc.value.trim(), accent, kind };
      if (editing) {
        const target = draft.sections.find((x) => x.id === s.id);
        if (target) Object.assign(target, data);
      } else {
        draft.sections.push(normalizeHobbySection({ id: makeHobbyId('hs_'), ...data, items: [] }));
      }
      save.disabled = true;
      cancel.disabled = true;
      save.textContent = '保存中…';
      try {
        await hobbiesStore.save(draft);
        toast('已保存到 src/hobbies.json');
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
