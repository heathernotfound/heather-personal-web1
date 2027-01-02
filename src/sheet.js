// ─────────────────────────────────────────────────────────────
//  sheet.js —— DOM 纸卡外壳（作品页 / 爱好页共用）
//  遮罩 + 纸卡 + toast + 表单小控件 + 两段式确认 + 媒体区（视频 / 图集）+ 编辑模式徽标
// ─────────────────────────────────────────────────────────────
import { config } from './config.js';
import { resolveVideo } from './works.js';
import { resolveAsset, safeMediaUrl } from './media.js';

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

export const shortText = (s, n = 14) => {
  const t = String(s || '');
  return t.length > n ? t.slice(0, n) + '…' : t;
};

export function createSheetShell() {
  const backdrop = el('div', 'wd-backdrop');
  const card = el('div', 'wd-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  backdrop.appendChild(card);
  const toastEl = el('div', 'wd-toast');
  toastEl.setAttribute('role', 'status');
  document.body.append(backdrop, toastEl);

  let current = null;
  let toastTimer = 0;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2600);
  }

  function open() {
    backdrop.classList.add('is-on');
    card.scrollTop = 0;
  }

  function close() {
    if (!current) return;
    current = null;
    backdrop.classList.remove('is-on');
    // 等淡出结束再清空内容，顺带停掉正在播放的视频 / iframe
    setTimeout(() => {
      if (!current) card.replaceChildren();
    }, 240);
  }

  const isOpen = () => !!current;

  backdrop.addEventListener('pointerdown', (e) => {
    if (e.target === backdrop) close();
  });

  // 准备显示一张新纸卡：清空旧内容并记下类型
  function begin(type) {
    current = { type };
    card.replaceChildren();
  }

  // ── 小工具 ──────────────────────────────────────────────────
  function head(accent, kicker) {
    card.style.setProperty('--wd-accent', accent || config.works.accent);
    const h = el('div', 'wd-head');
    h.appendChild(el('span', 'wd-kicker', kicker));
    const x = el('button', 'wd-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', '关闭');
    x.addEventListener('click', close);
    h.appendChild(x);
    card.appendChild(h);
  }

  function field(labelText, control, hint) {
    const wrap = el('label', 'wd-field');
    wrap.appendChild(el('span', 'wd-field-label', labelText));
    wrap.appendChild(control);
    if (hint) wrap.appendChild(el('span', 'wd-hint', hint));
    return wrap;
  }

  function input(value, placeholder, maxLength) {
    const i = document.createElement('input');
    i.type = 'text';
    i.className = 'wd-input';
    i.value = value || '';
    if (placeholder) i.placeholder = placeholder;
    if (maxLength) i.maxLength = maxLength;
    i.autocomplete = 'off';
    return i;
  }

  function textarea(value, placeholder, rows) {
    const t = document.createElement('textarea');
    t.className = 'wd-input wd-textarea';
    t.value = value || '';
    if (placeholder) t.placeholder = placeholder;
    t.rows = rows || 3;
    return t;
  }

  function select(options, value) {
    const s = document.createElement('select');
    s.className = 'wd-input wd-select';
    for (const o of options) {
      const op = document.createElement('option');
      op.value = o.value;
      op.textContent = o.label;
      s.appendChild(op);
    }
    s.value = value;
    return s;
  }

  // 两段式确认：第一次点变成“再点一次…”，3 秒不点自动复原
  function resetConfirm(btn, label) {
    btn.classList.remove('is-armed');
    btn.textContent = label;
    clearTimeout(btn._armTimer);
  }
  function armConfirm(btn, label, confirmLabel, fn) {
    if (btn.classList.contains('is-armed')) {
      clearTimeout(btn._armTimer);
      btn.disabled = true;
      Promise.resolve()
        .then(fn)
        .catch((err) => toast('操作失败：' + (err && err.message ? err.message : err)))
        .finally(() => {
          if (btn.isConnected) {
            btn.disabled = false;
            resetConfirm(btn, label);
          }
        });
      return;
    }
    btn.classList.add('is-armed');
    btn.textContent = confirmLabel;
    btn._armTimer = setTimeout(() => resetConfirm(btn, label), 3200);
  }

  async function commit(store, draft, okMsg, onChanged) {
    try {
      await store.save(draft);
      toast(okMsg || '已保存');
      onChanged?.();
      return true;
    } catch (err) {
      toast('保存失败：' + (err && err.message ? err.message : err));
      return false;
    }
  }

  return {
    backdrop,
    card,
    open,
    close,
    isOpen,
    begin,
    toast,
    head,
    field,
    input,
    textarea,
    select,
    resetConfirm,
    armConfirm,
    commit,
  };
}

// ── 大图查看（灯箱）：图集里点图片 / 「放大」按钮打开 ────────────
let lightbox = null;
function ensureLightbox() {
  if (lightbox) return lightbox;
  const box = el('div', 'wd-lightbox');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const scroll = el('div', 'wd-lightbox-scroll');
  const stage = el('div', 'wd-lightbox-stage');
  const img = document.createElement('img');
  img.className = 'wd-lightbox-img';
  img.alt = '';
  img.decoding = 'async';
  stage.appendChild(img);
  scroll.appendChild(stage);
  const x = el('button', 'wd-lightbox-x', '✕');
  x.type = 'button';
  x.setAttribute('aria-label', '关闭大图');
  const hint = el('div', 'wd-lightbox-hint', '点击图片切换「适应屏幕 / 原始大小」· 点空白处或按 Esc 关闭');
  box.append(scroll, x, hint);

  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeLightbox();
  };
  function onScrollClick(e) {
    if (e.target === scroll || e.target === stage) closeLightbox();
  }
  scroll.addEventListener('click', onScrollClick);
  x.addEventListener('click', closeLightbox);
  img.addEventListener('click', () => {
    const zoomed = box.classList.toggle('is-zoom');
    hint.textContent = zoomed ? '原始大小 · 拖动/滚动查看细节 · 再点图片或点空白处关闭' : '点击图片切换「适应屏幕 / 原始大小」· 点空白处或按 Esc 关闭';
    if (zoomed) {
      scroll.scrollTop = 0;
      scroll.scrollLeft = 0;
    }
  });

  document.body.appendChild(box);
  lightbox = { box, scroll, img, hint, onKey };
  return lightbox;
}
export function openLightbox(src, alt = '') {
  const lb = ensureLightbox();
  lb.img.src = src;
  lb.img.alt = alt;
  lb.box.classList.remove('is-zoom');
  lb.hint.textContent = '点击图片切换「适应屏幕 / 原始大小」· 点空白处或按 Esc 关闭';
  lb.scroll.scrollTop = 0;
  lb.scroll.scrollLeft = 0;
  lb.box.classList.add('is-on');
  window.addEventListener('keydown', lb.onKey, true);
}
export function closeLightbox() {
  if (!lightbox) return;
  lightbox.box.classList.remove('is-on');
  lightbox.box.classList.remove('is-zoom');
  window.removeEventListener('keydown', lightbox.onKey, true);
}

// ── 媒体区：视频优先，其次图集 ──────────────────────────────
export function buildMedia(work) {
  const vid = resolveVideo(work.video);
  if (vid) {
    const wrap = el('div', 'wd-media');
    if (vid.kind === 'file') {
      const v = document.createElement('video');
      v.className = 'wd-video';
      v.controls = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = vid.src;
      if (work.cover && safeMediaUrl(work.cover)) v.poster = resolveAsset(work.cover);
      wrap.appendChild(v);
    } else {
      const f = document.createElement('iframe');
      f.className = 'wd-frame';
      f.src = vid.src;
      f.title = work.title || '视频';
      f.setAttribute('allowfullscreen', '');
      f.setAttribute('allow', 'fullscreen; picture-in-picture; encrypted-media');
      f.setAttribute('referrerpolicy', 'no-referrer');
      wrap.appendChild(f);
    }
    return wrap;
  }

  const imgs = (work.images || []).filter((s) => safeMediaUrl(s));
  if (!imgs.length) return null;

  const wrap = el('div', 'wd-media wd-gallery');
  let idx = 0;
  const fig = el('div', 'wd-stage');
  const img = document.createElement('img');
  img.className = 'wd-shot is-zoomable';
  img.alt = work.title || '';
  img.decoding = 'async';
  img.title = '点击查看大图';
  img.addEventListener('click', () => openLightbox(img.src, img.alt));
  fig.appendChild(img);
  const zoomBtn = el('button', 'wd-zoom', '放大 ⤢');
  zoomBtn.type = 'button';
  zoomBtn.setAttribute('aria-label', '查看大图');
  zoomBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openLightbox(img.src, img.alt);
  });
  fig.appendChild(zoomBtn);
  const counter = el('span', 'wd-counter');
  fig.appendChild(counter);

  const thumbs = el('div', 'wd-thumbs');
  const show = (i) => {
    idx = (i + imgs.length) % imgs.length;
    img.src = resolveAsset(imgs[idx]);
    counter.textContent = `${idx + 1} / ${imgs.length}`;
    thumbs.querySelectorAll('.wd-thumb').forEach((t, k) => t.classList.toggle('is-on', k === idx));
  };

  if (imgs.length > 1) {
    const prev = el('button', 'wd-arrow wd-arrow-prev', '‹');
    prev.type = 'button';
    prev.setAttribute('aria-label', '上一张');
    prev.addEventListener('click', () => show(idx - 1));
    const next = el('button', 'wd-arrow wd-arrow-next', '›');
    next.type = 'button';
    next.setAttribute('aria-label', '下一张');
    next.addEventListener('click', () => show(idx + 1));
    fig.append(prev, next);

    imgs.forEach((s, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wd-thumb';
      b.setAttribute('aria-label', `第 ${k + 1} 张`);
      const ti = document.createElement('img');
      ti.src = resolveAsset(s);
      ti.alt = '';
      ti.loading = 'lazy';
      b.appendChild(ti);
      b.addEventListener('click', () => show(k));
      thumbs.appendChild(b);
    });
    wrap.appendChild(fig);
    wrap.appendChild(thumbs);
  } else {
    wrap.appendChild(fig);
  }
  show(0);
  return wrap;
}

// ── 编辑模式徽标 ────────────────────────────────────────────
export function setEditBadge(on) {
  document.querySelectorAll('.wd-editbadge').forEach((n) => n.remove());
  if (!on) return;
  const badge = el('div', 'wd-editbadge', config.ui.editBadge);
  const off = el('button', 'wd-editbadge-x', '退出');
  off.type = 'button';
  off.title = '去掉地址栏里的 ?edit=1 就是普通浏览模式';
  off.addEventListener('click', () => {
    const url = new URL(location.href);
    url.searchParams.delete('edit');
    location.href = url.toString();
  });
  badge.appendChild(off);
  document.body.appendChild(badge);
}
