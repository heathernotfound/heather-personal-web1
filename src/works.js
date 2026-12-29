// ─────────────────────────────────────────────────────────────
//  works.js —— 作品数据仓库 + 视图翻译
//   · worksStore：内存里的 works.json（打包时 import 进来）+ 保存到本地 dev 接口
//   · worksViewContent(view)：把「作品首页 / 某个版块 / 第几页」翻译成卷轴可用的 content
//   · resolveVideo：视频链接 → 播放方式
// ─────────────────────────────────────────────────────────────
import rawWorks from './works.json' with { type: 'json' };
import { normalizeWorksDoc } from './worksSchema.js';
import { createDocStore } from './store.js';
import { config } from './config.js';
import { resolveAsset, safeMediaUrl } from './media.js';

// 地址工具搬到了 media.js；这里再导出一次，旧的 `import { … } from './works.js'` 照样能用
export { resolveAsset, safeMediaUrl, safeHref, loadImage } from './media.js';

// 视频地址 → 播放方式
export function resolveVideo(input) {
  const url = String(input || '').trim();
  if (!url) return null;
  if (/\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i.test(url)) {
    if (!safeMediaUrl(url, { image: false })) return null;
    return { kind: 'file', src: resolveAsset(url) };
  }
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i);
  if (yt) return { kind: 'embed', src: `https://www.youtube.com/embed/${yt[1]}` };
  const bili = url.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
  if (bili) {
    const id = bili[1];
    const query = id.toLowerCase().startsWith('bv') ? `bvid=${id}` : `aid=${id.slice(2)}`;
    return { kind: 'embed', src: `https://player.bilibili.com/player.html?${query}&page=1&high_quality=1&danmaku=0` };
  }
  if (/^https?:\/\//i.test(url)) return { kind: 'embed', src: url };
  return null;
}

// ── 数据仓库 ──────────────────────────────────────────────────
export const worksStore = createDocStore({
  raw: rawWorks,
  normalize: normalizeWorksDoc,
  apiPath: '/api/works',
  probeKey: 'sections',
  itemsKey: 'works',
});

// ── 视图 → 卷轴 content ───────────────────────────────────────
function pageInfo(page, total) {
  return {
    cur: page + 1,
    total,
    prev: page > 0 ? { type: 'page', delta: -1 } : null,
    next: page < total - 1 ? { type: 'page', delta: 1 } : null,
  };
}

/**
 * view = { kind: 'home', page } | { kind: 'section', sid, page }
 * 返回的 content 带 view（已夹紧页码 / 版块不存在时回退首页）和缓存字段
 * action 命名与爱好页统一：section / back / page / item / addItem / editSection / addSection
 */
export function worksViewContent(view, { edit = false } = {}) {
  const store = worksStore;
  const data = store.data;
  const per = Math.max(1, config.works.perPage);
  const ui = config.ui;
  const version = store.version;
  const v = view && typeof view === 'object' ? view : { kind: 'home', page: 0 };

  // ── 某个版块的作品页 ──
  const section = v.kind === 'section' ? store.findSection(v.sid) : null;
  if (section) {
    const total = Math.max(1, Math.ceil(section.works.length / per));
    const page = Math.min(Math.max(0, v.page | 0), total - 1);
    const slice = section.works.slice(page * per, page * per + per);
    const items = slice.map((w, i) => ({
      ...w,
      no: String(page * per + i + 1).padStart(2, '0'),
      action: { type: 'item', id: w.id },
    }));
    const tabs = [{ text: ui.tabBack, action: { type: 'back' }, tone: 'normal', w: 1.5 }];
    if (edit) {
      tabs.push({ text: ui.tabAddWork, action: { type: 'addItem' }, tone: 'add', w: 1.62 });
      tabs.push({ text: ui.tabEditSection, action: { type: 'editSection', id: section.id }, tone: 'normal', w: 1.5 });
    }
    const idx = data.sections.findIndex((s) => s.id === section.id);
    const content = {
      id: 'works',
      category: 'works',
      title: section.label,
      en: section.en || 'WORKS',
      accent: section.accent,
      subtitle: [section.desc, `共 ${section.works.length} 件`].filter(Boolean).join(' · '),
      ornament: `${section.en || 'WORKS'} · ${section.label} · ${config.name.toUpperCase()}`,
      indexLabel: String(idx + 1).padStart(2, '0'),
      blocks: [
        { type: 'works', items },
        { type: 'tabs', tabs, page: total > 1 ? pageInfo(page, total) : null },
      ],
      view: { kind: 'section', sid: section.id, page, total },
      cacheKey: `works|${version}|sec:${section.id}|p${page}|${edit ? 'e' : 'v'}`,
      cacheFamily: 'works',
      cacheVersion: version,
    };
    return content;
  }

  // ── 首页：版块折页 ──
  const total = Math.max(1, Math.ceil(data.sections.length / per));
  const page = Math.min(Math.max(0, v.page | 0), total - 1);
  const slice = data.sections.slice(page * per, page * per + per);
  const countAll = data.sections.reduce((n, s) => n + s.works.length, 0);
  const items = slice.map((s, i) => ({
    id: s.id,
    label: s.label,
    en: s.en,
    accent: s.accent,
    desc: s.desc,
    count: s.works.length,
    no: String(page * per + i + 1).padStart(2, '0'),
    action: { type: 'section', id: s.id },
  }));
  const tabs = [];
  if (edit) tabs.push({ text: ui.tabAddSection, action: { type: 'addSection' }, tone: 'add', w: 1.72 });
  let subtitle;
  if (data.sections.length) subtitle = `${data.sections.map((s) => s.en || s.label).join(' · ')} · 共 ${countAll} 件`;
  else subtitle = edit ? '还没有版块，点下面的「＋ 添加版块」开始' : '还没有内容，稍后再来看看';
  return {
    id: 'works',
    category: 'works',
    title: '作品',
    en: 'WORKS',
    subtitle,
    ornament: 'MADE WITH CURIOSITY · 保持好奇',
    indexLabel: '01',
    blocks: [
      { type: 'folders', items },
      { type: 'tabs', tabs, page: total > 1 ? pageInfo(page, total) : null },
    ],
    view: { kind: 'home', page, total },
    cacheKey: `works|${version}|home|p${page}|${edit ? 'e' : 'v'}`,
    cacheFamily: 'works',
    cacheVersion: version,
  };
}
