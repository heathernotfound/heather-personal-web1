import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateWorksDoc } from './src/worksSchema.js';
import { validateHobbiesDoc } from './src/hobbiesSchema.js';
import { validateLifeDoc } from './src/lifeSchema.js';
import { createGuestbookCore } from './server/guestbookCore.js';
import { createFileStore, resolveFileAdminKey } from './server/guestbookFileStore.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 1.5 * 1024 * 1024;

// ── 仅本地开发服务器提供的数据保存接口 ──────────────────────────
// GET  /api/<name> → 返回 src/<file>
// POST /api/<name> → 校验整份文档后写回 src/<file>（页面内编辑模式用）
// 生产构建里没有这些中间件，静态站点只读打包进去的 json
function docDevApi({ name, api, file, validate }) {
  const target = path.join(ROOT, 'src', file);

  const handler = (req, res) => {
    const send = (status, body) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(body));
    };

    if (req.method === 'GET') {
      try {
        send(200, JSON.parse(fs.readFileSync(target, 'utf8')));
      } catch (err) {
        send(500, { ok: false, error: `读取 ${file} 失败：` + err.message });
      }
      return;
    }

    if (req.method === 'POST') {
      const chunks = [];
      let size = 0;
      let tooBig = false;
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          tooBig = true;
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (tooBig) {
          send(413, { ok: false, error: '内容太大（上限 1.5MB）' });
          return;
        }
        let doc;
        try {
          doc = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          send(400, { ok: false, error: '不是合法的 JSON' });
          return;
        }
        const check = validate(doc);
        if (!check.ok) {
          send(400, check);
          return;
        }
        try {
          fs.writeFileSync(target, JSON.stringify(doc, null, 2) + '\n', 'utf8');
          send(200, { ok: true });
        } catch (err) {
          send(500, { ok: false, error: `写入 ${file} 失败：` + err.message });
        }
      });
      return;
    }

    send(405, { ok: false, error: 'method not allowed' });
  };

  return {
    name: `heather-${name}-dev-api`,
    configureServer(server) {
      server.middlewares.use(api, handler);
    },
    // 页面内保存时 json 会被改写；客户端在内存里已经是最新数据，
    // 这里不要让 Vite 因为文件变化整页刷新，免得编辑到一半被打断
    handleHotUpdate(ctx) {
      if (path.normalize(ctx.file).toLowerCase() === path.normalize(target).toLowerCase()) return [];
    },
  };
}

// ── 仅本地开发服务器提供的留言板接口（与 server.js 共用 server/guestbookCore.js）──
function guestbookDevApi() {
  return {
    name: 'heather-guestbook-dev-api',
    configureServer(server) {
      // 只在真正跑 dev server 时才创建（npm run build 不会碰 server/data）
      const dataDir = path.join(ROOT, 'server', 'data');
      const dataFile = path.join(dataDir, 'guestbook.json');
      const adminKeyFile = path.join(dataDir, 'admin-key.txt');
      const store = createFileStore({ dataFile });
      const core = createGuestbookCore({ store, adminKey: resolveFileAdminKey(adminKeyFile) });
      server.middlewares.use('/api/guestbook', (req, res) => core.handle(req, res));
      server.httpServer?.once('listening', () => {
        console.log(`[Heather] 留言数据：${dataFile}`);
        console.log(`[Heather] 主人口令文件：${adminKeyFile}（当前口令：${core.getAdminKey()}）`);
      });
    },
  };
}

export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: { chunkSizeWarningLimit: 1000 }, // three.js 本体约 600kB，属正常
  plugins: [
    docDevApi({ name: 'works', api: '/api/works', file: 'works.json', validate: validateWorksDoc }),
    docDevApi({ name: 'hobbies', api: '/api/hobbies', file: 'hobbies.json', validate: validateHobbiesDoc }),
    docDevApi({ name: 'life', api: '/api/life', file: 'life.json', validate: validateLifeDoc }),
    guestbookDevApi(),
  ],
});
