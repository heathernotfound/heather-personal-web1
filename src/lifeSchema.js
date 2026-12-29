// ─────────────────────────────────────────────────────────────
//  lifeSchema.js —— life.json 的校验与规范化（纯 JS，无浏览器依赖）
//  客户端表单、Node 单测、vite.config.js 的本地保存接口共用这一份
// ─────────────────────────────────────────────────────────────

export const LIFE_SHAPES = ['polaroid', 'calendar', 'ticket'];

export const LIFE_LIMITS = {
  items: 200,
  title: 80,
  date: 24,
  place: 40,
  summary: 140,
  body: 4000,
  tags: 6,
  tagLen: 16,
  url: 600,
};

export function makeLifeId() {
  return 'l_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function normalizeLifeItem(raw) {
  const w = raw && typeof raw === 'object' ? raw : {};
  return {
    id: str(w.id, 40) || makeLifeId(),
    shape: LIFE_SHAPES.includes(w.shape) ? w.shape : 'polaroid',
    title: str(w.title, LIFE_LIMITS.title),
    date: str(w.date, LIFE_LIMITS.date),
    place: str(w.place, LIFE_LIMITS.place),
    tags: Array.isArray(w.tags)
      ? w.tags.map((t) => str(t, LIFE_LIMITS.tagLen)).filter(Boolean).slice(0, LIFE_LIMITS.tags)
      : [],
    summary: str(w.summary, LIFE_LIMITS.summary),
    body: str(w.body, LIFE_LIMITS.body),
    image: str(w.image, LIFE_LIMITS.url),
    link: str(w.link, LIFE_LIMITS.url),
  };
}

// 补默认值、裁剪长度、修复重复 / 缺失的 id
export function normalizeLifeDoc(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const items = (Array.isArray(d.items) ? d.items : []).slice(0, LIFE_LIMITS.items).map(normalizeLifeItem);
  const seen = new Set();
  for (const it of items) {
    while (!it.id || seen.has(it.id)) it.id = makeLifeId();
    seen.add(it.id);
  }
  return { items };
}

// 保存前的严格校验（表单提交 / 本地接口落盘前都会过一遍）
export function validateLifeDoc(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.items)) {
    return { ok: false, error: '数据格式不对：缺少 items 数组' };
  }
  if (doc.items.length > LIFE_LIMITS.items) return { ok: false, error: `条目太多了（最多 ${LIFE_LIMITS.items} 条）` };
  const ids = new Set();
  for (const it of doc.items) {
    if (!it || typeof it !== 'object') return { ok: false, error: '条目数据格式不对' };
    if (typeof it.title !== 'string' || !it.title.trim()) return { ok: false, error: '每条内容都要有标题' };
    if (it.title.trim().length > LIFE_LIMITS.title) return { ok: false, error: `标题太长（最多 ${LIFE_LIMITS.title} 个字）` };
    if (typeof it.id !== 'string' || !it.id) return { ok: false, error: '条目缺少 id' };
    if (ids.has(it.id)) return { ok: false, error: `条目 id 重复：${it.id}` };
    ids.add(it.id);
    if (!LIFE_SHAPES.includes(it.shape)) {
      return { ok: false, error: `「${it.title}」的造型不对（只能是 polaroid / calendar / ticket）` };
    }
    if (it.tags != null && !Array.isArray(it.tags)) return { ok: false, error: `「${it.title}」的 tags 必须是数组` };
    for (const key of ['date', 'place', 'summary', 'body', 'image', 'link']) {
      if (it[key] != null && typeof it[key] !== 'string') {
        return { ok: false, error: `「${it.title}」的 ${key} 必须是文字` };
      }
    }
  }
  return { ok: true, error: '' };
}
