// ─────────────────────────────────────────────────────────────
//  hobbiesSchema.js —— hobbies.json 的校验与规范化（纯 JS，无浏览器依赖）
//  客户端表单、Node 单测、vite.config.js 的本地保存接口共用这一份
// ─────────────────────────────────────────────────────────────

export const HOBBY_KINDS = ['book', 'tape', 'glass'];
export const GLASS_TYPES = ['rocks', 'highball', 'martini', 'wine'];

export const HOBBY_LIMITS = {
  sections: 24, // 最多板块数
  itemsPerSection: 200,
  label: 12,
  en: 24,
  desc: 140,
  title: 80,
  creator: 60,
  date: 24,
  summary: 140,
  body: 6000,
  recipe: 2000,
  method: 2000,
  tags: 6,
  tagLen: 16,
  url: 600,
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function makeHobbyId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function normalizeHobbyItem(raw) {
  const w = raw && typeof raw === 'object' ? raw : {};
  const r = Number(w.rating);
  return {
    id: str(w.id, 40) || makeHobbyId('h_'),
    title: str(w.title, HOBBY_LIMITS.title),
    creator: str(w.creator, HOBBY_LIMITS.creator),
    date: str(w.date, HOBBY_LIMITS.date),
    rating: Number.isFinite(r) ? Math.min(5, Math.max(0, Math.round(r))) : 0,
    tags: Array.isArray(w.tags)
      ? w.tags.map((t) => str(t, HOBBY_LIMITS.tagLen)).filter(Boolean).slice(0, HOBBY_LIMITS.tags)
      : [],
    summary: str(w.summary, HOBBY_LIMITS.summary),
    body: str(w.body, HOBBY_LIMITS.body),
    link: str(w.link, HOBBY_LIMITS.url),
    cover: str(w.cover, HOBBY_LIMITS.url),
    recipe: str(w.recipe, HOBBY_LIMITS.recipe),
    method: str(w.method, HOBBY_LIMITS.method),
    glass: GLASS_TYPES.includes(w.glass) ? w.glass : 'rocks',
    tint: HEX.test(w.tint || '') ? w.tint.toUpperCase() : '',
  };
}

export function normalizeHobbySection(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    id: str(s.id, 40) || makeHobbyId('hs_'),
    label: str(s.label, HOBBY_LIMITS.label) || '未命名',
    en: str(s.en, HOBBY_LIMITS.en).toUpperCase(),
    accent: HEX.test(s.accent || '') ? s.accent.toUpperCase() : '#B9852B',
    kind: HOBBY_KINDS.includes(s.kind) ? s.kind : 'book',
    desc: str(s.desc, HOBBY_LIMITS.desc),
    items: Array.isArray(s.items)
      ? s.items.slice(0, HOBBY_LIMITS.itemsPerSection).map(normalizeHobbyItem)
      : [],
  };
}

// 补默认值、裁剪长度、修复重复 / 缺失的 id
export function normalizeHobbiesDoc(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const sections = (Array.isArray(d.sections) ? d.sections : [])
    .slice(0, HOBBY_LIMITS.sections)
    .map(normalizeHobbySection);
  const seen = new Set();
  const dedupe = (list, prefix) => {
    for (const it of list) {
      while (!it.id || seen.has(it.id)) it.id = makeHobbyId(prefix);
      seen.add(it.id);
    }
  };
  dedupe(sections, 'hs_');
  for (const s of sections) dedupe(s.items, 'h_');
  return { sections };
}

// 保存前的严格校验（表单提交 / 本地接口落盘前都会过一遍）
export function validateHobbiesDoc(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.sections)) {
    return { ok: false, error: '数据格式不对：缺少 sections 数组' };
  }
  if (doc.sections.length > HOBBY_LIMITS.sections) {
    return { ok: false, error: `板块太多了（最多 ${HOBBY_LIMITS.sections} 个）` };
  }
  const sids = new Set();
  const iids = new Set();
  for (const s of doc.sections) {
    if (!s || typeof s !== 'object') return { ok: false, error: '板块数据格式不对' };
    if (typeof s.label !== 'string' || !s.label.trim()) return { ok: false, error: '每个板块都要有名称' };
    if (s.label.trim().length > HOBBY_LIMITS.label) {
      return { ok: false, error: `板块名称太长（最多 ${HOBBY_LIMITS.label} 个字）` };
    }
    if (typeof s.id !== 'string' || !s.id) return { ok: false, error: '板块缺少 id' };
    if (sids.has(s.id)) return { ok: false, error: `板块 id 重复：${s.id}` };
    sids.add(s.id);
    if (!HOBBY_KINDS.includes(s.kind)) {
      return { ok: false, error: `板块「${s.label}」的造型不对（只能是 book / tape / glass）` };
    }
    if (s.accent != null && !HEX.test(s.accent)) {
      return { ok: false, error: `板块「${s.label}」的颜色格式不对（应为 #RRGGBB）` };
    }
    if (s.desc != null && typeof s.desc !== 'string') return { ok: false, error: `板块「${s.label}」的简介必须是文字` };
    if (!Array.isArray(s.items)) return { ok: false, error: `板块「${s.label}」的 items 必须是数组` };
    if (s.items.length > HOBBY_LIMITS.itemsPerSection) {
      return { ok: false, error: `板块「${s.label}」的条目太多了` };
    }
    for (const it of s.items) {
      if (!it || typeof it !== 'object') return { ok: false, error: '条目数据格式不对' };
      if (typeof it.title !== 'string' || !it.title.trim()) return { ok: false, error: '每条内容都要有标题' };
      if (it.title.trim().length > HOBBY_LIMITS.title) {
        return { ok: false, error: `标题太长（最多 ${HOBBY_LIMITS.title} 个字）` };
      }
      if (typeof it.id !== 'string' || !it.id) return { ok: false, error: '条目缺少 id' };
      if (iids.has(it.id)) return { ok: false, error: `条目 id 重复：${it.id}` };
      iids.add(it.id);
      if (it.tags != null && !Array.isArray(it.tags)) return { ok: false, error: `「${it.title}」的 tags 必须是数组` };
      if (it.rating != null && (!Number.isInteger(it.rating) || it.rating < 0 || it.rating > 5)) {
        return { ok: false, error: `「${it.title}」的评分应为 0–5 的整数` };
      }
      if (it.glass != null && !GLASS_TYPES.includes(it.glass)) {
        return { ok: false, error: `「${it.title}」的杯型不对（只能是 rocks / highball / martini / wine）` };
      }
      if (it.tint != null && it.tint !== '' && !HEX.test(it.tint)) {
        return { ok: false, error: `「${it.title}」的酒液颜色格式不对（应为 #RRGGBB）` };
      }
      for (const key of ['cover', 'link', 'recipe', 'method', 'body', 'summary', 'creator', 'date']) {
        if (it[key] != null && typeof it[key] !== 'string') {
          return { ok: false, error: `「${it.title}」的 ${key} 必须是文字` };
        }
      }
    }
  }
  return { ok: true, error: '' };
}
