// ─────────────────────────────────────────────────────────────
//  worksSchema.js —— works.json 的校验与规范化（纯 JS，无浏览器依赖）
//  客户端表单、Node 单测、vite.config.js 的本地保存接口共用这一份
// ─────────────────────────────────────────────────────────────

export const LIMITS = {
  sections: 24, // 最多版块数
  worksPerSection: 200,
  label: 12,
  en: 24,
  desc: 140,
  title: 80,
  date: 24,
  summary: 140,
  body: 4000,
  tags: 6,
  tagLen: 16,
  url: 600,
  images: 12,
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function makeId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function normalizeWork(raw) {
  const w = raw && typeof raw === 'object' ? raw : {};
  return {
    id: str(w.id, 40) || makeId('w_'),
    title: str(w.title, LIMITS.title),
    date: str(w.date, LIMITS.date),
    summary: str(w.summary, LIMITS.summary),
    tags: Array.isArray(w.tags) ? w.tags.map((t) => str(t, LIMITS.tagLen)).filter(Boolean).slice(0, LIMITS.tags) : [],
    cover: str(w.cover, LIMITS.url),
    body: str(w.body, LIMITS.body),
    link: str(w.link, LIMITS.url),
    images: Array.isArray(w.images) ? w.images.map((s) => str(s, LIMITS.url)).filter(Boolean).slice(0, LIMITS.images) : [],
    video: str(w.video, LIMITS.url),
  };
}

export function normalizeSection(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    id: str(s.id, 40) || makeId('s_'),
    label: str(s.label, LIMITS.label) || '未命名',
    en: str(s.en, LIMITS.en).toUpperCase(),
    accent: HEX.test(s.accent || '') ? s.accent.toUpperCase() : '#C8102E',
    desc: str(s.desc, LIMITS.summary),
    works: Array.isArray(s.works) ? s.works.slice(0, LIMITS.worksPerSection).map(normalizeWork) : [],
  };
}

// 补默认值、裁剪长度、修复重复 / 缺失的 id
export function normalizeWorksDoc(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const sections = (Array.isArray(d.sections) ? d.sections : []).slice(0, LIMITS.sections).map(normalizeSection);
  const seen = new Set();
  const dedupe = (list, prefix) => {
    for (const it of list) {
      while (!it.id || seen.has(it.id)) it.id = makeId(prefix);
      seen.add(it.id);
    }
  };
  dedupe(sections, 's_');
  for (const s of sections) dedupe(s.works, 'w_');
  return { sections };
}

// 保存前的严格校验（表单提交 / 本地接口落盘前都会过一遍）
export function validateWorksDoc(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.sections)) {
    return { ok: false, error: '数据格式不对：缺少 sections 数组' };
  }
  if (doc.sections.length > LIMITS.sections) return { ok: false, error: `版块太多了（最多 ${LIMITS.sections} 个）` };
  const sids = new Set();
  const wids = new Set();
  for (const s of doc.sections) {
    if (!s || typeof s !== 'object') return { ok: false, error: '版块数据格式不对' };
    if (typeof s.label !== 'string' || !s.label.trim()) return { ok: false, error: '每个版块都要有名称' };
    if (s.label.trim().length > LIMITS.label) return { ok: false, error: `版块名称太长（最多 ${LIMITS.label} 个字）` };
    if (typeof s.id !== 'string' || !s.id) return { ok: false, error: '版块缺少 id' };
    if (sids.has(s.id)) return { ok: false, error: `版块 id 重复：${s.id}` };
    sids.add(s.id);
    if (s.accent != null && !HEX.test(s.accent)) return { ok: false, error: `版块「${s.label}」的颜色格式不对（应为 #RRGGBB）` };
    if (!Array.isArray(s.works)) return { ok: false, error: `版块「${s.label}」的 works 必须是数组` };
    if (s.works.length > LIMITS.worksPerSection) return { ok: false, error: `版块「${s.label}」的作品太多了` };
    for (const w of s.works) {
      if (!w || typeof w !== 'object') return { ok: false, error: '作品数据格式不对' };
      if (typeof w.title !== 'string' || !w.title.trim()) return { ok: false, error: '每件作品都要有标题' };
      if (w.title.trim().length > LIMITS.title) return { ok: false, error: `作品标题太长（最多 ${LIMITS.title} 个字）` };
      if (typeof w.id !== 'string' || !w.id) return { ok: false, error: '作品缺少 id' };
      if (wids.has(w.id)) return { ok: false, error: `作品 id 重复：${w.id}` };
      wids.add(w.id);
      if (w.tags != null && !Array.isArray(w.tags)) return { ok: false, error: `作品「${w.title}」的 tags 必须是数组` };
      if (w.images != null && !Array.isArray(w.images)) return { ok: false, error: `作品「${w.title}」的 images 必须是数组` };
    }
  }
  return { ok: true, error: '' };
}
