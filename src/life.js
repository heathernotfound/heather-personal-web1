// ─────────────────────────────────────────────────────────────
//  life.js —— 生活数据仓库 + 视图翻译
//   · lifeStore：内存里的 life.json（一条平铺的条目墙，不分板块）+ 保存到本地 dev 接口
//   · lifeViewContent(view)：把「生活 / 第几页」翻译成卷轴可用的 content
//   · shape：polaroid（拍立得）/ calendar（撕页日历）/ ticket（票根），每条可选
// ─────────────────────────────────────────────────────────────
import rawLife from './life.json' with { type: 'json' };
import { normalizeLifeDoc } from './lifeSchema.js';
import { createDocStore } from './store.js';
import { config } from './config.js';

// 没有板块层级，但详情纸卡 / 小站分发要用到一份“板块说明”
export const LIFE_SECTION = {
  id: 'life',
  label: '生活',
  en: 'LIFE',
  accent: config.life.accent,
  desc: 'LITTLE MOMENTS · 一些小小的片段',
};

export const lifeStore = createDocStore({
  raw: rawLife,
  normalize: normalizeLifeDoc,
  apiPath: '/api/life',
  probeKey: 'items',
  flat: true,
  section: LIFE_SECTION,
});

export function shapeMeta(shape) {
  return config.life.shapes[shape] || config.life.shapes.polaroid;
}

function pageInfo(page, total) {
  return {
    cur: page + 1,
    total,
    prev: page > 0 ? { type: 'page', delta: -1 } : null,
    next: page < total - 1 ? { type: 'page', delta: 1 } : null,
  };
}

/**
 * view = { kind: 'home', page }（生活没有板块层级）
 * action 与作品 / 爱好统一：item / addItem / page
 */
export function lifeViewContent(view, { edit = false } = {}) {
  const store = lifeStore;
  const data = store.data;
  const per = Math.max(1, config.life.perPage);
  const ui = config.ui;
  const version = store.version;
  const v = view && typeof view === 'object' ? view : { kind: 'home', page: 0 };
  const total = Math.max(1, Math.ceil(data.items.length / per));
  const page = Math.min(Math.max(0, v.page | 0), total - 1);
  const slice = data.items.slice(page * per, page * per + per);
  const items = slice.map((it, i) => ({
    ...it,
    no: String(page * per + i + 1).padStart(2, '0'),
    action: { type: 'item', id: it.id },
  }));
  const tabs = [];
  if (edit) tabs.push({ text: ui.tabAddLife, action: { type: 'addItem' }, tone: 'add', w: 1.62 });
  const count = data.items.length;
  let subtitle;
  if (count) subtitle = `LITTLE MOMENTS · 共 ${count} 条`;
  else subtitle = edit ? '还没有内容，点下面的「＋ 添加一条」开始' : '还没有内容，稍后再来看看';
  return {
    id: 'life',
    category: 'life',
    title: '生活',
    en: 'LIFE',
    subtitle,
    ornament: 'LITTLE THINGS MATTER · 记录小事',
    indexLabel: '03',
    blocks: [
      { type: 'entries', kind: 'polaroid', items },
      { type: 'tabs', tabs, page: total > 1 ? pageInfo(page, total) : null },
    ],
    view: { kind: 'home', page, total },
    cacheKey: `life|${version}|p${page}|${edit ? 'e' : 'v'}`,
    cacheFamily: 'life',
    cacheVersion: version,
  };
}
