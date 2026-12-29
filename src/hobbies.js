// ─────────────────────────────────────────────────────────────
//  hobbies.js —— 爱好数据仓库 + 视图翻译
//   · hobbiesStore：内存里的 hobbies.json + 保存到本地 dev 接口
//   · hobbiesViewContent(view)：把「爱好首页 / 某个板块 / 第几页」翻译成卷轴可用的 content
//   · kind：book（书）/ tape（磁带）/ glass（酒杯），决定条目造型与单位（本 / 部 / 杯）
// ─────────────────────────────────────────────────────────────
import rawHobbies from './hobbies.json' with { type: 'json' };
import { normalizeHobbiesDoc } from './hobbiesSchema.js';
import { createDocStore } from './store.js';
import { config } from './config.js';

export const hobbiesStore = createDocStore({
  raw: rawHobbies,
  normalize: normalizeHobbiesDoc,
  apiPath: '/api/hobbies',
  probeKey: 'sections',
});

export function kindMeta(kind) {
  return config.hobbies.kinds[kind] || config.hobbies.kinds.book;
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
 * view = { kind: 'home', page } | { kind: 'section', sid, page }
 * action 与作品页统一：section / back / page / item / addItem / editSection / addSection
 */
export function hobbiesViewContent(view, { edit = false } = {}) {
  const store = hobbiesStore;
  const data = store.data;
  const per = Math.max(1, config.hobbies.perPage);
  const ui = config.ui;
  const version = store.version;
  const v = view && typeof view === 'object' ? view : { kind: 'home', page: 0 };

  // ── 某个板块的条目页 ──
  const section = v.kind === 'section' ? store.findSection(v.sid) : null;
  if (section) {
    const meta = kindMeta(section.kind);
    const total = Math.max(1, Math.ceil(section.items.length / per));
    const page = Math.min(Math.max(0, v.page | 0), total - 1);
    const slice = section.items.slice(page * per, page * per + per);
    const items = slice.map((it, i) => ({
      ...it,
      no: String(page * per + i + 1).padStart(2, '0'),
      action: { type: 'item', id: it.id },
    }));
    const tabs = [{ text: ui.tabBack, action: { type: 'back' }, tone: 'normal', w: 1.5 }];
    if (edit) {
      tabs.push({ text: meta.addTab, action: { type: 'addItem' }, tone: 'add', w: 1.62 });
      tabs.push({ text: ui.tabEditSection, action: { type: 'editSection', id: section.id }, tone: 'normal', w: 1.5 });
    }
    const idx = data.sections.findIndex((s) => s.id === section.id);
    const count = section.items.length;
    let subtitle;
    if (count) subtitle = [section.desc, `共 ${count} ${meta.unit}`].filter(Boolean).join(' · ');
    else subtitle = edit ? `${section.desc ? section.desc + ' · ' : ''}还没有内容，点下面的「${meta.addTab}」开始` : [section.desc, '还没有内容'].filter(Boolean).join(' · ');
    return {
      id: 'hobbies',
      category: 'hobbies',
      title: section.label,
      en: section.en || 'HOBBIES',
      accent: section.accent || config.hobbies.accent,
      subtitle,
      ornament: `${section.en || 'HOBBIES'} · ${section.label} · ${config.name.toUpperCase()}`,
      indexLabel: String(idx + 1).padStart(2, '0'),
      blocks: [
        { type: 'entries', kind: section.kind, items },
        { type: 'tabs', tabs, page: total > 1 ? pageInfo(page, total) : null },
      ],
      view: { kind: 'section', sid: section.id, page, total },
      cacheKey: `hobbies|${version}|sec:${section.id}|p${page}|${edit ? 'e' : 'v'}`,
      cacheFamily: 'hobbies',
      cacheVersion: version,
    };
  }

  // ── 首页：三个主板块折页 ──
  const total = Math.max(1, Math.ceil(data.sections.length / per));
  const page = Math.min(Math.max(0, v.page | 0), total - 1);
  const slice = data.sections.slice(page * per, page * per + per);
  const countAll = data.sections.reduce((n, s) => n + s.items.length, 0);
  const items = slice.map((s, i) => ({
    id: s.id,
    label: s.label,
    en: s.en,
    accent: s.accent,
    desc: s.desc,
    count: s.items.length,
    unit: kindMeta(s.kind).unit,
    no: String(page * per + i + 1).padStart(2, '0'),
    action: { type: 'section', id: s.id },
  }));
  const tabs = [];
  if (edit) tabs.push({ text: ui.tabAddHobbySection, action: { type: 'addSection' }, tone: 'add', w: 1.72 });
  let subtitle;
  if (data.sections.length) subtitle = `${data.sections.map((s) => s.en || s.label).join(' · ')} · 共 ${countAll} 条`;
  else subtitle = edit ? '还没有板块，点下面的「＋ 添加版块」开始' : '还没有内容，稍后再来看看';
  return {
    id: 'hobbies',
    category: 'hobbies',
    title: '爱好',
    en: 'HOBBIES',
    subtitle,
    ornament: 'DO WHAT YOU LOVE · 做喜欢的事',
    indexLabel: '02',
    blocks: [
      { type: 'folders', items },
      { type: 'tabs', tabs, page: total > 1 ? pageInfo(page, total) : null },
    ],
    view: { kind: 'home', page, total },
    cacheKey: `hobbies|${version}|home|p${page}|${edit ? 'e' : 'v'}`,
    cacheFamily: 'hobbies',
    cacheVersion: version,
  };
}
