// ─────────────────────────────────────────────────────────────
//  api/guestbook/[[...path]].js —— Vercel Serverless Function
//  匹配 /api/guestbook 和 /api/guestbook/*，逻辑复用 server/guestbookCore.js
//  存储用 Postgres（Vercel 上文件系统不可持久化）
//  需要环境变量：DATABASE_URL（或 POSTGRES_URL）与 GUESTBOOK_ADMIN_KEY
// ─────────────────────────────────────────────────────────────
import { createGuestbookCore } from '../../server/guestbookCore.js';
import { createPgStore } from '../../server/guestbookPg.js';

let corePromise = null;

function getCore() {
  if (!corePromise) {
    corePromise = (async () => {
      const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL || '';
      if (!url) return null;
      const store = createPgStore({ connectionString: url });
      const core = createGuestbookCore({ store, adminKey: process.env.GUESTBOOK_ADMIN_KEY || '' });
      await store.ready();
      return core;
    })().catch((err) => {
      corePromise = null; // 下次请求允许重试（比如数据库临时连不上）
      throw err;
    });
  }
  return corePromise;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  try {
    const core = await getCore();
    if (!core) {
      sendJson(res, 503, { ok: false, error: '留言板还没有连上数据库（请在 Vercel 设置 DATABASE_URL 和 GUESTBOOK_ADMIN_KEY）' });
      return;
    }
    await core.handle(req, res);
  } catch (err) {
    console.error('[guestbook api]', err);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: '服务器开小差了' });
  }
}
