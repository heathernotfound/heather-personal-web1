// ─────────────────────────────────────────────────────────────
//  server/guestbookFileStore.js —— 留言板的文件存储（本地开发 / 单机 node server.js）
//   · 数据：server/data/guestbook.json（首次启动自动创建并放入 3 条示例公开便签）
//   · 主人口令：server/data/admin-key.txt（首次启动自动生成 8 位随机口令）
//   · 接口与 guestbookPg.js / guestbookD1.js 的 store 一致，由 guestbookCore 调用
// ─────────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { seedNotes } from './guestbookCore.js';

const PICKUP_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// 读取（或用环境变量）主人口令；文件不存在时自动生成 8 位随机口令写进去
export function resolveFileAdminKey(adminKeyFile, envKey = process.env.GUESTBOOK_ADMIN_KEY || '') {
  let key = String(envKey || '').trim();
  if (key) return key;
  try {
    key = fs.readFileSync(adminKeyFile, 'utf8').trim();
  } catch {
    key = '';
  }
  if (!key) {
    fs.mkdirSync(path.dirname(adminKeyFile), { recursive: true });
    const bytes = crypto.randomBytes(8);
    for (const b of bytes) key += PICKUP_CHARS[b % PICKUP_CHARS.length];
    fs.writeFileSync(adminKeyFile, key + '\n', 'utf8');
  }
  return key;
}

export function createFileStore({ dataFile }) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  let doc = null;
  let lastStamp = '';

  function fileStamp() {
    try {
      const st = fs.statSync(dataFile);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return '';
    }
  }

  function save() {
    const tmp = `${dataFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, dataFile);
    lastStamp = fileStamp();
  }

  function load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
      if (parsed && Array.isArray(parsed.notes)) {
        doc = parsed;
        lastStamp = fileStamp();
        return;
      }
    } catch {
      /* 文件不存在或损坏：重建示例数据 */
    }
    doc = { notes: seedNotes() };
    save();
  }

  // 数据文件被手动改过（或测试还原过）就重新读进来，避免内存里的旧数据把它覆盖掉
  function syncFromDisk() {
    const st = fileStamp();
    if (!st || st === lastStamp) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
      if (parsed && Array.isArray(parsed.notes)) {
        doc = parsed;
        lastStamp = st;
      }
    } catch {
      /* 读到半截 / 坏文件就先用内存里的 */
    }
  }

  load();

  return {
    dataFile,
    async ready() {
      syncFromDisk();
    },
    async listPublic() {
      return doc.notes.filter((n) => n.isPublic).map((n) => ({ ...n, doodle: n.doodle || '', pickup: n.pickup || null }));
    },
    async listAll() {
      return doc.notes.map((n) => ({ ...n, doodle: n.doodle || '', pickup: n.pickup || null }));
    },
    async count() {
      return doc.notes.length;
    },
    async idExists(id) {
      return doc.notes.some((n) => n.id === id);
    },
    async pickupExists(code) {
      return doc.notes.some((n) => n.pickup === code);
    },
    async insert(note) {
      doc.notes.unshift({ ...note, doodle: note.doodle || '' });
      save();
      return { ...note, doodle: note.doodle || '' };
    },
    async privateByIds(ids) {
      const set = new Set(ids);
      return doc.notes.filter((n) => !n.isPublic && set.has(n.id)).map((n) => ({ ...n, doodle: n.doodle || '' }));
    },
    async privateByPickup(code) {
      const n = doc.notes.find((x) => !x.isPublic && x.pickup === code);
      return n ? { ...n, doodle: n.doodle || '' } : null;
    },
    async updateVisibility(id, isPublic, pickupOrNull) {
      const n = doc.notes.find((x) => x.id === id);
      if (!n) return null;
      n.isPublic = isPublic;
      if (!isPublic && !n.pickup) n.pickup = pickupOrNull;
      save();
      return { ...n, doodle: n.doodle || '' };
    },
    async remove(id) {
      const before = doc.notes.length;
      doc.notes = doc.notes.filter((n) => n.id !== id);
      if (doc.notes.length === before) return false;
      save();
      return true;
    },
  };
}
