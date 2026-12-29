// ─────────────────────────────────────────────────────────────
//  server/guestbookPg.js —— 留言板的 Postgres 存储（Vercel / Neon / Supabase）
//   · 首次访问自动建表 guestbook_notes，并在空表里放 3 条示例公开便签
//   · 只依赖 pg（连接串来自环境变量 DATABASE_URL 或 POSTGRES_URL）
//   · 接口和 createFileStore 完全一致，由 guestbookCore 调用
// ─────────────────────────────────────────────────────────────
import pg from 'pg';
import { seedNotes } from './guestbookCore.js';

const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS guestbook_notes (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  author TEXT NOT NULL,
  date TEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  doodle TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  pickup TEXT UNIQUE
)`;

const INDEX_SQL = `CREATE INDEX IF NOT EXISTS guestbook_notes_public_idx ON guestbook_notes (is_public, created_at DESC)`;

export function mapRow(r) {
  return {
    id: r.id,
    text: r.text,
    author: r.author,
    date: r.date,
    isPublic: !!r.is_public,
    doodle: r.doodle || '',
    createdAt: Number(r.created_at),
    pickup: r.pickup || null,
  };
}

export function createPgStore({ connectionString, pool = null } = {}) {
  let ownPool = null;
  let db = pool;
  if (!db) {
    if (!connectionString) throw new Error('缺少数据库连接串（DATABASE_URL / POSTGRES_URL）');
    const local = /localhost|127\.0\.0\.1/.test(connectionString) || /sslmode=disable/i.test(connectionString);
    ownPool = new pg.Pool({
      connectionString,
      ssl: local ? false : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
    });
    db = ownPool;
  }

  async function init() {
    const t = await db.query("SELECT to_regclass('public.guestbook_notes') AS t");
    const existed = !!(t.rows && t.rows[0] && t.rows[0].t);
    if (!existed) {
      await db.query(CREATE_SQL);
      await db.query(INDEX_SQL);
      const cnt = await db.query('SELECT COUNT(*)::int AS n FROM guestbook_notes');
      if (!cnt.rows[0] || !cnt.rows[0].n) {
        for (const n of seedNotes()) {
          await db.query(
            `INSERT INTO guestbook_notes (id, text, author, date, is_public, doodle, created_at, pickup)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
            [n.id, n.text, n.author, n.date, n.isPublic, n.doodle, n.createdAt, n.pickup]
          );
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
      const r = await db.query('SELECT * FROM guestbook_notes WHERE is_public = TRUE ORDER BY created_at DESC LIMIT 500');
      return r.rows.map(mapRow);
    },
    async listAll() {
      await ready();
      const r = await db.query('SELECT * FROM guestbook_notes ORDER BY created_at DESC LIMIT 500');
      return r.rows.map(mapRow);
    },
    async count() {
      await ready();
      const r = await db.query('SELECT COUNT(*)::int AS n FROM guestbook_notes');
      return (r.rows[0] && r.rows[0].n) || 0;
    },
    async idExists(id) {
      await ready();
      const r = await db.query('SELECT 1 FROM guestbook_notes WHERE id = $1 LIMIT 1', [id]);
      return r.rows.length > 0;
    },
    async pickupExists(code) {
      await ready();
      const r = await db.query('SELECT 1 FROM guestbook_notes WHERE pickup = $1 LIMIT 1', [code]);
      return r.rows.length > 0;
    },
    async insert(note) {
      await ready();
      const r = await db.query(
        `INSERT INTO guestbook_notes (id, text, author, date, is_public, doodle, created_at, pickup)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [note.id, note.text, note.author, note.date, !!note.isPublic, note.doodle || '', note.createdAt, note.pickup || null]
      );
      return mapRow(r.rows[0]);
    },
    async privateByIds(ids) {
      await ready();
      if (!ids || !ids.length) return [];
      const r = await db.query('SELECT * FROM guestbook_notes WHERE is_public = FALSE AND id = ANY($1::text[])', [ids]);
      return r.rows.map(mapRow);
    },
    async privateByPickup(code) {
      await ready();
      const r = await db.query('SELECT * FROM guestbook_notes WHERE is_public = FALSE AND pickup = $1 LIMIT 1', [code]);
      return r.rows[0] ? mapRow(r.rows[0]) : null;
    },
    async updateVisibility(id, isPublic, pickupOrNull) {
      await ready();
      const r = await db.query(
        'UPDATE guestbook_notes SET is_public = $2, pickup = COALESCE($3, pickup) WHERE id = $1 RETURNING *',
        [id, !!isPublic, pickupOrNull || null]
      );
      return r.rows[0] ? mapRow(r.rows[0]) : null;
    },
    async remove(id) {
      await ready();
      const r = await db.query('DELETE FROM guestbook_notes WHERE id = $1 RETURNING id', [id]);
      return r.rows.length > 0;
    },
    async close() {
      if (ownPool) await ownPool.end();
    },
  };
}
