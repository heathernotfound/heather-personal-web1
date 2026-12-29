// ─────────────────────────────────────────────────────────────
//  guestbook.js —— 留言板（便签墙）
//   · API 客户端：公开便签 / 写便签 / 悄悄话取件 / 主人口令与操作
//   · 浏览者状态：public（只看公开）/ mine（公开 + 自己的悄悄话）/ owner（主人：全部）
//   · 悄悄话：提交后得到 6 位取件码，本机记住 id；凭取件码在别的设备也能取回
//   · 挂在挂轴输入区的 DOM 操作条：写便签 / 我的悄悄话 / 主人小锁 / 退出
//   · guestbookViewContent：把便签列表翻译成卷轴 content（纯函数，可在 Node 里单测）
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { config } from './config.js';
import { guestbookSamples } from './content.js';

const API = '/api/guestbook';

// ── API 客户端 ────────────────────────────────────────────────
async function request(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['x-gb-token'] = token;
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw Object.assign(new Error(config.ui.gbOffline), { offline: true });
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* 非 JSON 响应（比如静态托管把 /api 回退成 HTML） */
  }
  if (!res.ok || !data || data.ok === false) {
    // 纯静态托管会把 /api 回退成 HTML（data 为 null）或直接 404：都算“离线”
    const offline = !data || res.status === 404 || res.status >= 500;
    const msg = (data && data.error) || (offline ? config.ui.gbOffline : `请求失败（${res.status}）`);
    throw Object.assign(new Error(msg), { status: res.status, offline });
  }
  return data;
}

export const guestbookApi = {
  fetchPublic: () => request('/'),
  createNote: (payload) => request('/', { method: 'POST', body: payload }),
  fetchPrivate: ({ ids, code }) => request('/private', { method: 'POST', body: { ids, code } }),
  adminLogin: (password) => request('/admin/login', { method: 'POST', body: { password } }),
  adminList: (token) => request('/admin/notes', { token }),
  adminUpdate: (id, patch, token) => request(`/notes/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch, token }),
  adminDelete: (id, token) => request(`/notes/${encodeURIComponent(id)}`, { method: 'DELETE', token }),
};

// ── 视图翻译（纯函数）──────────────────────────────────────────
function hashStr(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const sortNotes = (list) => [...list].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const mergeById = (list) => {
  const seen = new Set();
  const out = [];
  for (const n of list) {
    if (!n || seen.has(n.id)) continue;
    seen.add(n.id);
    out.push(n);
  }
  return out;
};

function pageInfo(page, total) {
  return {
    cur: page + 1,
    total,
    prev: page > 0 ? { type: 'page', delta: -1 } : null,
    next: page < total - 1 ? { type: 'page', delta: 1 } : null,
  };
}

/**
 * notes：当前浏览者可见的便签（已排序或未排序都行）
 * viewer：'public' | 'mine' | 'owner'；offline：接口连不上时的兜底示例
 */
export function guestbookViewContent({ notes = [], page = 0, viewer = 'public', offline = false } = {}) {
  const per = Math.max(1, config.guestbook.perPage);
  const list = sortNotes(notes);
  const total = Math.max(1, Math.ceil(list.length / per));
  const cur = Math.min(Math.max(0, page | 0), total - 1);
  const slice = list.slice(cur * per, cur * per + per);
  const items = slice.map((n, i) => ({
    ...n,
    isPublic: n.isPublic !== false,
    author: n.author || '访客',
    date: n.date || '',
    doodle: n.doodle || '',
    no: String(cur * per + i + 1).padStart(2, '0'),
    action: { type: 'item', id: n.id },
  }));
  const pub = list.filter((n) => n.isPublic !== false).length;
  const priv = list.length - pub;
  let subtitle;
  if (offline) subtitle = `OFFLINE · ${config.ui.gbOffline}，先看看示例便签`;
  else if (viewer === 'owner') subtitle = `ALL NOTES · 公开 ${pub} 张 · 悄悄话 ${priv} 张`;
  else if (viewer === 'mine') subtitle = `公开 ${pub} 张 · 悄悄话 ${priv} 张（只有你和站主能看到）`;
  else if (!pub) subtitle = config.ui.gbEmpty;
  else subtitle = `LEAVE A NOTE · 公开 ${pub} 张`;

  const fp = hashStr(
    JSON.stringify([
      offline ? 'off' : 'on',
      list.map((n) => [n.id, n.isPublic !== false ? 1 : 0, n.text, n.author, n.date, n.doodle ? n.doodle.length : 0, n.pickup || '']),
    ])
  );
  return {
    id: 'guestbook',
    category: 'guestbook',
    title: '留言板',
    en: 'GUESTBOOK',
    subtitle,
    ornament: 'LEAVE A NOTE · 路过就留一句话吧',
    indexLabel: '04',
    form: true, // 纸面下方留出操作条投影区
    blocks: [
      { type: 'sticky', items },
      { type: 'tabs', tabs: [], page: total > 1 ? pageInfo(cur, total) : null },
    ],
    view: { kind: 'home', page: cur, total },
    cacheKey: `guestbook|${fp}|${viewer}|p${cur}`,
    cacheFamily: 'guestbook',
    cacheVersion: fp,
    offline,
  };
}

// ── 本机记住的悄悄话 / token ────────────────────────────────────
function loadMineRecords() {
  try {
    const arr = JSON.parse(localStorage.getItem(config.guestbook.mineKey) || '[]');
    if (!Array.isArray(arr)) return [];
    return arr.filter((r) => r && typeof r.id === 'string').map((r) => ({ id: r.id, pickup: String(r.pickup || ''), createdAt: Number(r.createdAt) || 0 }));
  } catch {
    return [];
  }
}
function saveMineRecords(arr) {
  try {
    localStorage.setItem(config.guestbook.mineKey, JSON.stringify(arr.slice(0, 100)));
  } catch {
    /* 隐私模式下写不进去也不影响本次会话 */
  }
}

export function createGuestbook({ onChange } = {}) {
  const cfg = config.guestbook;
  const ui = config.ui;

  // ── 状态 ──
  let publicNotes = [];
  let offline = false;
  let loadedPublic = false;
  let mode = 'public'; // public | mine | owner
  let myPrivate = []; // 当前会话取回的悄悄话
  let adminNotes = [];
  let token = '';
  try {
    token = sessionStorage.getItem(cfg.tokenKey) || '';
  } catch {
    token = '';
  }
  let mineRecords = loadMineRecords();
  let handlers = {};

  const viewNotes = () => {
    if (mode === 'owner') return sortNotes(adminNotes);
    if (mode === 'mine') return sortNotes(mergeById([...myPrivate, ...publicNotes]));
    return sortNotes(publicNotes);
  };

  const findNote = (id) => viewNotes().find((n) => n.id === id) || null;
  const emit = () => {
    syncBar();
    onChange?.();
  };

  function addMineRecord(id, pickup, createdAt) {
    mineRecords = [{ id, pickup: pickup || '', createdAt: createdAt || Date.now() }, ...mineRecords.filter((r) => r.id !== id)];
    saveMineRecords(mineRecords);
  }
  const pickupFor = (id) => (mineRecords.find((r) => r.id === id) || {}).pickup || '';

  // ── 拉取 ──
  async function loadPublicQuiet() {
    try {
      const data = await guestbookApi.fetchPublic();
      publicNotes = data.notes || [];
      offline = false;
      loadedPublic = true;
      return true;
    } catch (err) {
      if (err && err.offline) {
        offline = true;
        if (!publicNotes.length) publicNotes = guestbookSamples.map((n) => ({ ...n }));
      }
      return false;
    }
  }

  async function loadPrivateByIdsQuiet(ids) {
    if (!ids || !ids.length) return [];
    try {
      const data = await guestbookApi.fetchPrivate({ ids });
      return data.notes || [];
    } catch {
      return [];
    }
  }

  async function adminRefreshQuiet() {
    if (!token) return false;
    try {
      const data = await guestbookApi.adminList(token);
      adminNotes = data.notes || [];
      return true;
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        token = '';
        try {
          sessionStorage.removeItem(cfg.tokenKey);
        } catch {
          /* ignore */
        }
        if (mode === 'owner') mode = 'public';
      }
      return false;
    }
  }

  // 启动时：拉公开便签 + 尝试恢复主人模式
  async function init() {
    await loadPublicQuiet();
    if (token) {
      const ok = await adminRefreshQuiet();
      if (ok) mode = 'owner';
    }
    syncBar();
    return !offline;
  }

  // 每次打开留言板纸筒时刷新当前视角的数据（随后 emit 让卷轴重建）
  async function ensureFresh() {
    if (mode === 'owner') {
      await adminRefreshQuiet();
    } else if (mode === 'mine') {
      await loadPublicQuiet();
      const got = await loadPrivateByIdsQuiet(mineRecords.map((r) => r.id));
      myPrivate = sortNotes(got);
    } else {
      await loadPublicQuiet();
    }
    emit();
  }

  async function refresh() {
    await ensureFresh();
  }

  // ── 操作（给纸卡用）───────────────────────────────────────────
  async function submit({ text, author, isPublic, doodle }) {
    const res = await guestbookApi.createNote({ text, author, isPublic, doodle });
    loadedPublic = true;
    offline = false;
    if (res.pickup) {
      // 悄悄话：本机记住 id；切到「我的悄悄话」视角，让 ta 立刻在纸面上看到自己的便签
      addMineRecord(res.id, res.pickup, res.note && res.note.createdAt);
      mode = 'mine';
      myPrivate = mergeById([res.note, ...myPrivate]);
      await loadPublicQuiet();
      emit();
      return { note: res.note, pickup: res.pickup };
    }
    // 公开便签：刷新当前视角
    if (mode === 'owner') {
      await adminRefreshQuiet();
    } else if (mode === 'mine') {
      await loadPublicQuiet();
      const got = await loadPrivateByIdsQuiet(mineRecords.map((r) => r.id));
      myPrivate = sortNotes(got);
    } else {
      await loadPublicQuiet();
    }
    emit();
    return { note: res.note };
  }

  async function lookup({ code, ids } = {}) {
    const data = await guestbookApi.fetchPrivate({ code, ids });
    const got = data.notes || [];
    if (got.length) {
      mode = 'mine';
      offline = false;
      myPrivate = sortNotes(mergeById([...got, ...myPrivate]));
      if (!loadedPublic) await loadPublicQuiet();
      else await loadPublicQuiet();
      emit();
    }
    return got;
  }

  async function loginAdmin(password) {
    const res = await guestbookApi.adminLogin(password);
    token = res.token;
    try {
      sessionStorage.setItem(cfg.tokenKey, token);
    } catch {
      /* ignore */
    }
    const data = await guestbookApi.adminList(token);
    adminNotes = data.notes || [];
    mode = 'owner';
    offline = false;
    emit();
    return adminNotes.length;
  }

  async function exitViewer() {
    mode = 'public';
    myPrivate = [];
    adminNotes = [];
    token = '';
    try {
      sessionStorage.removeItem(cfg.tokenKey);
    } catch {
      /* ignore */
    }
    await loadPublicQuiet();
    emit();
  }

  async function setPublic(id, isPublic) {
    const res = await guestbookApi.adminUpdate(id, { isPublic }, token);
    adminNotes = adminNotes.map((n) => (n.id === id ? res.note : n));
    emit();
    return res.note;
  }

  async function removeNote(id) {
    await guestbookApi.adminDelete(id, token);
    adminNotes = adminNotes.filter((n) => n.id !== id);
    emit();
  }

  // ── DOM 操作条 ──────────────────────────────────────────────
  const anchor = document.getElementById('gb-anchor');
  const btnWrite = document.getElementById('gb-write');
  const btnMine = document.getElementById('gb-mine');
  const btnExit = document.getElementById('gb-exit');
  const btnOwner = document.getElementById('gb-owner');
  const statusEl = document.getElementById('gb-status');

  function bindActions(next) {
    handlers = next || {};
  }
  btnWrite.addEventListener('click', () => {
    if (offline && mode !== 'owner') return;
    handlers.onWrite?.();
  });
  btnMine.addEventListener('click', () => handlers.onMine?.());
  btnOwner.addEventListener('click', () => handlers.onOwner?.());
  btnExit.addEventListener('click', () => {
    exitViewer();
  });

  function syncBar() {
    const notes = viewNotes();
    const pub = notes.filter((n) => n.isPublic !== false).length;
    const priv = notes.length - pub;
    btnWrite.textContent = ui.gbWrite;
    btnMine.textContent = ui.gbMine;
    const off = offline && mode !== 'owner';
    btnWrite.disabled = off;
    btnMine.disabled = off;
    btnMine.classList.toggle('is-on', mode === 'mine');
    btnOwner.classList.toggle('is-on', mode === 'owner');
    btnOwner.title = mode === 'owner' ? '主人模式（点一下打开主人面板）' : '站主入口';
    btnExit.hidden = mode === 'public';
    btnExit.textContent = mode === 'owner' ? '退出主人模式' : '退出我的悄悄话';
    if (offline && mode !== 'owner') {
      statusEl.textContent = `${ui.gbOffline} · 先看看示例便签`;
      statusEl.classList.add('is-warn');
    } else if (mode === 'owner') {
      statusEl.textContent = `主人模式 · 公开 ${pub} 张 · 悄悄话 ${priv} 张（点便签可设为公开或删除）`;
      statusEl.classList.remove('is-warn');
    } else if (mode === 'mine') {
      statusEl.textContent = `我的悄悄话 · 公开 ${pub} 张 · 悄悄话 ${priv} 张（只有你和站主能看到）`;
      statusEl.classList.remove('is-warn');
    } else {
      statusEl.textContent = `公开 ${pub} 张 · 悄悄话只有 ta 和站主能看到`;
      statusEl.classList.remove('is-warn');
    }
    anchor.classList.toggle('is-owner', mode === 'owner');
  }

  // ── 投影定位（沿用原来的挂轴输入区）────────────────────────
  const v = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  let shown = false;

  function setShown(on) {
    if (shown === on) return;
    shown = on;
    anchor.classList.toggle('is-on', on);
    anchor.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  function update(frame, camera, width, height) {
    if (!frame) {
      setShown(false);
      return;
    }
    v.copy(frame.center).project(camera);
    v2.copy(frame.right).project(camera);
    if (v.z > 1 || v.z < -1) {
      setShown(false);
      return;
    }
    const x = (v.x + 1) * 0.5 * width;
    const y = (1 - v.y) * 0.5 * height;
    const halfPx = Math.abs((v2.x - v.x) * 0.5 * width);
    // formFrame.right 在输入区半宽略靠内，换算回整宽约 ×1.06
    const w = Math.max(250, Math.min(halfPx * 2 * 1.06, 460));
    anchor.style.width = `${Math.round(w)}px`;
    anchor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    setShown(true);
  }

  syncBar();

  return {
    init,
    refresh,
    ensureFresh,
    bindActions,
    update,
    submit,
    lookup,
    loginAdmin,
    exitViewer,
    setPublic,
    removeNote,
    findNote,
    mineRecords: () => mineRecords.map((r) => ({ ...r })),
    pickupFor,
    isOffline: () => offline,
    viewer: () => mode,
    viewNotes,
    getViewState: () => ({ notes: viewNotes(), viewer: mode, offline }),
    viewContent: (view) => guestbookViewContent({ notes: viewNotes(), page: view && view.page, viewer: mode, offline }),
  };
}
