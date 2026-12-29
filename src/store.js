// ─────────────────────────────────────────────────────────────
//  store.js —— 通用的「文档仓库」工厂
//  · 内存里保存一份通过 normalize 处理过的 JSON（打包时 import 进来）
//  · save() 整份 POST 给本地 dev 接口，成功后替换内存数据、version + 1
//  · version 会进卷轴缓存 key，数据一变自动重建页面
// ─────────────────────────────────────────────────────────────

const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};

export function createDocStore({ raw, normalize, apiPath, probeKey = 'sections', itemsKey = 'items', flat = false, section = null }) {
  return {
    data: normalize(raw),
    version: 0, // 每次保存 +1
    editEnabled: false, // 只有本地 dev + ?edit=1 + 接口可用时才为 true
    apiPath,

    findSection(id) {
      if (flat) return section && id === section.id ? section : null;
      return this.data.sections.find((s) => s.id === id) || null;
    },

    findItem(id) {
      if (flat) {
        const item = (this.data.items || []).find((w) => w.id === id);
        return item ? { section, item } : null;
      }
      for (const sec of this.data.sections) {
        const list = sec[itemsKey];
        if (!Array.isArray(list)) continue;
        const item = list.find((w) => w.id === id);
        if (item) return { section: sec, item };
      }
      return null;
    },

    // 当前数据的一份可修改副本
    draft() {
      return JSON.parse(JSON.stringify(this.data));
    },

    replace(nextDoc) {
      this.data = normalize(nextDoc);
      this.version += 1;
    },

    // 整份文档 POST 给本地 dev 接口，成功后替换内存数据
    async save(nextDoc) {
      const doc = normalize(nextDoc);
      let res;
      try {
        res = await fetch(apiPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(doc),
        });
      } catch {
        throw new Error('连不上本地保存接口（请确认是用 npm run dev 打开的页面）');
      }
      let body = null;
      try {
        body = await res.json();
      } catch {
        /* 忽略非 JSON 响应 */
      }
      if (!res.ok || !body || body.ok !== true) {
        throw new Error((body && body.error) || `保存失败（${res.status}）`);
      }
      this.replace(doc);
      return doc;
    },

    // 启动时探测编辑模式（仅 dev 构建里可能成功）
    async probeEdit() {
      if (!ENV.DEV) return false;
      try {
        const res = await fetch(apiPath, { cache: 'no-store' });
        if (!res.ok) return false;
        const body = await res.json();
        return !!body && Array.isArray(body[probeKey]);
      } catch {
        return false;
      }
    },
  };
}
