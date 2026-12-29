// ─────────────────────────────────────────────────────────────
//  server.js —— 生产入口：伺服 dist/ 打包结果 + 留言板接口
//  用法：npm run build && npm start （端口 PORT，默认 4173）
//  便签数据：server/data/guestbook.json；主人口令：server/data/admin-key.txt
// ─────────────────────────────────────────────────────────────
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGuestbookCore } from './server/guestbookCore.js';
import { createFileStore, resolveFileAdminKey } from './server/guestbookFileStore.js';
import { createPgStore } from './server/guestbookPg.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 4173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.mov': 'video/quicktime',
  '.txt': 'text/plain; charset=utf-8',
};

const DATA_DIR = path.join(ROOT, 'server', 'data');
const ADMIN_KEY_FILE = path.join(DATA_DIR, 'admin-key.txt');
const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
// 配了数据库连接串就用 Postgres（和 Vercel 一致），否则用本地文件
const adminKey = resolveFileAdminKey(ADMIN_KEY_FILE);
const store = DB_URL
  ? createPgStore({ connectionString: DB_URL })
  : createFileStore({ dataFile: process.env.GUESTBOOK_DATA || path.join(DATA_DIR, 'guestbook.json') });
const guestbook = createGuestbookCore({ store, adminKey });
const DATA_LABEL = DB_URL ? 'Postgres（DATABASE_URL）' : store.dataFile;

function sendFile(res, file, stat) {
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Content-Length', stat.size);
  // 带 hash 的打包资源可以长缓存，其余每次校验
  res.setHeader('Cache-Control', /\.[0-9a-zA-Z_-]{8,}\.(js|css|woff2?)$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache');
  fs.createReadStream(file).pipe(res);
}

function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('method not allowed');
    return;
  }
  let rel;
  try {
    rel = decodeURIComponent(String(req.url || '/').split('?')[0]);
  } catch {
    res.statusCode = 400;
    res.end('bad request');
    return;
  }
  const safeRel = path.normalize(rel).replace(/^([/\\])+/, '');
  const target = path.join(DIST, safeRel);
  if (!target.startsWith(DIST)) {
    res.statusCode = 403;
    res.end('forbidden');
    return;
  }
  fs.stat(target, (err, stat) => {
    if (!err && stat.isFile()) return sendFile(res, target, stat);
    if (path.extname(safeRel)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('not found');
      return;
    }
    const index = path.join(DIST, 'index.html');
    fs.stat(index, (e2, s2) => {
      if (e2 || !s2.isFile()) {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('dist/ 还没有构建：请先运行 npm run build');
        return;
      }
      sendFile(res, index, s2);
    });
  });
}

const server = http.createServer((req, res) => {
  const pathname = String(req.url || '/').split('?')[0];
  if (pathname === '/api/guestbook' || pathname.startsWith('/api/guestbook/')) {
    guestbook.handle(req, res);
    return;
  }
  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`[Heather] 站点：http://localhost:${PORT}/`);
  console.log(`[Heather] 留言数据：${DATA_LABEL}`);
  console.log(`[Heather] 主人口令文件：${ADMIN_KEY_FILE}（当前口令：${guestbook.getAdminKey()}）`);
});
