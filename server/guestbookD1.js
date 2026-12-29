// ─────────────────────────────────────────────────────────────
//  server/guestbookD1.js —— 留言板的 Cloudflare D1 存储（SQLite）
//   · 绑定名 DB（在 Cloudflare Pages 项目里加 D1 数据库绑定）；首次访问自动建表 + 3 条示例公开便签
//   · 接口与 guestbookPg.js / guestbookFileStore.js 一致，由 guestbookCore 调用
// ─────────────────────────────────────────────────────────────
import { seedNotes } from './guestbookCore.js';

const CREATE_SQL = `CREATE TABLE IF NOT EXISTS guestbook_notes (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  author TEXT NOT NULL,
  date TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 1,
  doodle TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  pickup TEXT UNIQUE
)`;

const INDEX_SQL = `CREATE INDEX IF NOT EXISTS guestbook_notes_public_idx ON guestbook_notes (is_public, created_at DESC)`;

export function mapD1Row(r) {
  return {
    id: r.id,
    text: r.text,
    author: r.author,
    date: r.date,
    isPublic: !!Number(r.is_public),
    doodle: r.doodle || '',
    createdAt: Number(r.created_at),
    pickup: r.pickup || null,
  };
}

export function createD1Store(db) {
  if (!db) throw new Error('缺少 D1 数据库绑定 DB');

  async function init() {
    const row = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'guestbook_notes'").first();
    if (!row) {
      await db.prepare(CREATE_SQL).run();
      await db.prepare(INDEX_SQL).run();
      const cnt = await db.prepare('SELECT COUNT(*) AS n FROM guestbook_notes').first();
      if (!cnt || !cnt.n) {
        for (const n of seedNotes()) {
          await db
            .prepare('INSERT OR IGNORE INTO guestbook_notes (id, text, author, date, is_public, doodle, created_at, pickup) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(n.id, n.text, n.author, n.date, 1, n.doodle, n.createdAt, null)
            .run();
        }
      }
    }
  }

  let readyPromise = null;
  function ready() {
    if (!readyPromise) {
      readyPromise = init().catch((err) => {
        readyPromise = null;
        throw err;
      });
    }
    return readyPromise;
  }

  return {
    ready,
    async listPublic() {
      await ready();
      const r = await db.prepare('SELECT * FROM guestbook_notes WHERE is_public = 1 ORDER BY created_at DESC LIMIT 500').all();
      return (r.results || []).map(mapD1Row);
    },
    async listAll() {
      await ready();
      const r = await db.prepare('SELECT * FROM guestbook_notes ORDER BY created_at DESC LIMIT 500').all();
      return (r.results || []).map(mapD1Row);
    },
    async count() {
      await ready();
      const row = await db.prepare('SELECT COUNT(*) AS n FROM guestbook_notes').first();
      return (row && row.n) || 0;
    },
    async idExists(id) {
      await ready();
      const row = await db.prepare('SELECT 1 AS x FROM guestbook_notes WHERE id = ? LIMIT 1').bind(id).first();
      return !!row;
    },
    async pickupExists(code) {
      await ready();
      const row = await db.prepare('SELECT 1 AS x FROM guestbook_notes WHERE pickup = ? LIMIT 1').bind(code).first();
      return !!row;
    },
    async insert(note) {
      await ready();
      const row = await db
        .prepare(
          'INSERT INTO guestbook_notes (id, text, author, date, is_public, doodle, created_at, pickup) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *'
        )
        .bind(note.id, note.text, note.author, note.date, note.isPublic ? 1 : 0, note.doodle || '', note.createdAt, note.pickup || null)
        .first();
      return mapD1Row(row);
    },
    async privateByIds(ids) {
      await ready();
      if (!ids || !ids.length) return [];
      const marks = ids.map(() => '?').join(', ');
      const r = await db.prepare(`SELECT * FROM guestbook_notes WHERE is_public = 0 AND id IN (${marks})`).bind(...ids).all();
      return (r.results || []).map(mapD1Row);
    },
    async privateByPickup(code) {
      await ready();
      const row = await db.prepare('SELECT * FROM guestbook_notes WHERE is_public = 0 AND pickup = ? LIMIT 1').bind(code).first();
      return row ? mapD1Row(row) : null;
    },
    async updateVisibility(id, isPublic, pickupOrNull) {
      await ready();
      const row = await db
        .prepare('UPDATE guestbook_notes SET is_public = ?, pickup = COALESCE(?, pickup) WHERE id = ? RETURNING *')
        .bind(isPublic ? 1 : 0, pickupOrNull || null, id)
        .first();
      return row ? mapD1Row(row) : null;
    },
    async remove(id) {
      await ready();
      const row = await db.prepare('DELETE FROM guestbook_notes WHERE id = ? RETURNING id').bind(id).first();
      return !!row;
    },
  };
}
