// ─────────────────────────────────────────────────────────────
//  lifesheet.js —— 生活页的 DOM 纸卡
//   · 详情：造型标签 / 标题 / 日期 · 地点 / 短句 / 照片 / 随笔 / 链接
//   · 表单：添加 / 编辑一条生活（可选拍立得 / 日历页 / 票根），仅本地 ?edit=1 编辑模式出现
//   · 外壳与通用控件在 sheet.js；所有用户文字都走 textContent；链接 / 图片地址校验协议
// ─────────────────────────────────────────────────────────────
import { config } from './config.js';
import { lifeStore, shapeMeta } from './life.js';
import { resolveAsset, safeHref, safeMediaUrl } from './media.js';
import { normalizeLifeItem, makeLifeId, LIFE_LIMITS, LIFE_SHAPES } from './lifeSchema.js';
import { createSheetShell, el, shortText } from './sheet.js';

const SHAPE_OPTIONS = [
  { value: 'polaroid', label: '拍立得（相纸 + 照片 + 标题）' },
  { value: 'calendar', label: '日历页（大号日期 + 标题）' },
  { value: 'ticket', label: '票根（编号 + 印章 + 标题）' },
];

function splitParagraphs(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createLifeSheet({ onChanged } = {}) {
  const S = createSheetShell();
  const { card, open, close, isOpen, begin, toast, head, field, input, textarea, select, armConfirm, resetConfirm } = S;

  // ── 条目详情 ────────────────────────────────────────────────
  function openDetail(section, item) {
    begin('detail');
    const accent = (section && section.accent) || config.life.accent;
    const meta = shapeMeta(item.shape);
    head(accent, `${(section && section.label) || '生活'}${section && section.en ? ' · ' + section.en : ''}`);
    card.appendChild(el('h2', 'wd-title', item.title || '未命名'));

    const metaRow = el('div', 'wd-meta');
    metaRow.appendChild(el('span', 'wd-tag', meta.label));
    if (item.date) metaRow.appendChild(el('span', 'wd-date', item.date));
    if (item.place) metaRow.appendChild(el('span', 'wd-date', item.place));
    for (const tg of item.tags || []) metaRow.appendChild(el('span', 'wd-tag', '#' + tg));
    if (metaRow.childNodes.length) card.appendChild(metaRow);

    if (item.summary) card.appendChild(el('p', 'wd-lead', `“${item.summary}”`));

    if (item.image && safeMediaUrl(item.image)) {
      const fig = el('div', 'wd-media wd-bookcover');
      const img = document.createElement('img');
      img.className = 'wd-shot';
      img.alt = item.title || '';
      img.decoding = 'async';
      img.src = resolveAsset(item.image);
      fig.appendChild(img);
      card.appendChild(fig);
    }

    if (item.body) {
      card.appendChild(el('h3', 'wd-subhead', '随笔'));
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
    if (lifeStore.editEnabled) {
      const edit = el('button', 'wd-btn wd-btn-ghost', '编辑');
      edit.type = 'button';
      edit.addEventListener('click', () => openItemForm({ item }));
      const del = el('button', 'wd-btn wd-btn-ghost wd-btn-danger', '删除');
      del.type = 'button';
      del.addEventListener('click', () =>
        armConfirm(del, '删除', `再点一次：删除「${shortText(item.title)}」`, async () => {
          const draft = lifeStore.draft();
          draft.items = draft.items.filter((x) => x.id !== item.id);
          del.disabled = true;
          try {
            await lifeStore.save(draft);
            toast('已删除并保存到 src/life.json');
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
  function openItemForm({ item = null } = {}) {
    begin('itemForm');
    const editing = !!item;
    const it = item || {};
    const accent = config.life.accent;
    head(accent, editing ? '编辑这一条' : '添加一条生活');

    const form = el('form', 'wd-form');
    form.noValidate = true;

    const fShape = select(SHAPE_OPTIONS, LIFE_SHAPES.includes(it.shape) ? it.shape : 'polaroid');
    const fTitle = input(it.title, '标题（必填，会印在造型上）', LIFE_LIMITS.title);
    const fDate = input(it.date, '如 2026.12.28（日历页的大数字来自这里）', LIFE_LIMITS.date);
    const fPlace = input(it.place, '地点（可选，如：家附近、美术馆）', LIFE_LIMITS.place);
    const fTags = input((it.tags || []).join(', '), '用逗号分隔，如：散步, 周末', 140);
    const fSummary = input(it.summary, '一句话短句（印在详情顶部，也可印在票根上）', LIFE_LIMITS.summary);
    const fImage = input(it.image, 'life/photo.jpg 或图片网址', LIFE_LIMITS.url);
    const fImageField = field('照片（可选，只有拍立得造型会用）', fImage, '图片放进项目的 public/life/ 文件夹，这里填 life/文件名；不填的话拍立得会自动画一张简笔风景');
    const fBody = textarea(it.body, '随笔正文（可多写几段，空一行分段）', 5);
    const fLink = input(it.link, 'https://…（详情底部会出现「打开链接」）', LIFE_LIMITS.url);

    const syncImageField = () => {
      fImageField.hidden = fShape.value !== 'polaroid';
    };
    fShape.addEventListener('change', syncImageField);
    syncImageField();

    form.append(
      field('造型', fShape, '换造型只改变它在这面墙上的样子，文字内容不变'),
      field('标题 *', fTitle),
      field('日期', fDate),
      field('地点', fPlace),
      field('标签', fTags),
      field('一句话短句', fSummary),
      fImageField,
      field('随笔', fBody),
      field('外部链接', fLink)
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
      const image = fShape.value === 'polaroid' ? fImage.value.trim() : '';
      if (image && !safeMediaUrl(image)) {
        err.textContent = '照片地址不支持（请填 http(s) 网址或 life/ 下的文件）';
        fImage.focus();
        return;
      }
      const tags = fTags.value
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, LIFE_LIMITS.tags);

      const draft = lifeStore.draft();
      const payload = normalizeLifeItem({
        id: editing ? it.id : makeLifeId(),
        shape: fShape.value,
        title,
        date: fDate.value,
        place: fPlace.value,
        tags,
        summary: fSummary.value,
        body: fBody.value,
        image,
        link,
      });

      if (editing) {
        const pos = draft.items.findIndex((x) => x.id === it.id);
        if (pos >= 0) draft.items.splice(pos, 1, payload);
        else draft.items.unshift(payload);
      } else {
        draft.items.unshift(payload); // 新条目排在最前面
      }

      save.disabled = true;
      cancel.disabled = true;
      save.textContent = '保存中…';
      try {
        await lifeStore.save(draft);
        toast('已保存到 src/life.json');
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

  return { openDetail, openItemForm, close, isOpen, toast };
}
