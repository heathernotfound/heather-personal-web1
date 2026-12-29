// ─────────────────────────────────────────────────────────────
//  server/guestbookCore.js —— 留言板后端核心（存储无关，可在 Node / Vercel / Cloudflare Workers 运行）
//   · 存储由 store 注入：文件（guestbookFileStore.js）/ Postgres（guestbookPg.js）/ Cloudflare D1（guestbookD1.js）
//   · 公开便签：GET /api/guestbook
//   · 悄悄话：带 id 或 6 位取件码 POST /api/guestbook/private 才取得到
//   · 站主：口令登录拿 HMAC 签名 token（无状态，多实例 / Serverless 通用），可看全部 / 改公开 / 删除
//   · 只依赖 node:crypto 与 Buffer（Cloudflare 需开 nodejs_compat）
// ─────────────────────────────────────────────────────────────
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

const ID_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const PICKUP_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 去掉易混的 0 O 1 I L
const MAX_BODY = 512 * 1024;
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const GB_LIMITS = {
  maxNotes: 500,
  textMax: 200,
  authorMax: 20,
  doodleBytes: 300 * 1024,
  pickupLength: 6,
  idsMax: 50,
  tokenTtlMs: 12 * 60 * 60 * 1000,
};

const SAMPLE_NOTES = [
  { text: '这个烟盒也太酷了，根本舍不得关。', author: '第一位访客', date: '2026.12.28' },
  { text: '祝你的小世界越装越满。', author: '路过的人', date: '2026.12.28' },
  { text: '点开每一个纸筒都像拆礼物。', author: '匿名朋友', date: '2026.12.28' },
];

export function seedNotes(now = Date.now()) {
  return SAMPLE_NOTES.map((n, i) => ({
    id: `seed${i + 1}`,
    text: n.text,
    author: n.author,
    date: n.date,
    isPublic: true,
    doodle: '',
    createdAt: now - (SAMPLE_NOTES.length - i) * 60000,
    pickup: null,
  }));
}

function randFrom(chars, n) {
  const bytes = crypto.randomBytes(n);
  let out = '';
  for (let i = 0; i < n; i++) out += chars[bytes[i] % chars.length];
  return out;
}

function todayStr(now = Date.now()) {
  const d = new Date(now);
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

function textLen(s) {
  return [...s].length;
}

function validDoodle(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl) return { ok: true, value: '' };
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
  if (!m) return { ok: false, error: '涂鸦数据格式不对（需要 PNG）' };
  let buf;
  try {
    buf = Buffer.from(m[1], 'base64');
  } catch {
    return { ok: false, error: '涂鸦数据无法解析' };
  }
  if (buf.length > GB_LIMITS.doodleBytes) return { ok: false, error: '涂鸦太大了（上限 300KB）' };
  if (buf.length < PNG_SIG.length || !buf.subarray(0, PNG_SIG.length).equals(PNG_SIG)) {
    return { ok: false, error: '涂鸦不是有效的 PNG' };
  }
  return { ok: true, value: dataUrl };
}

function publicView(n) {
  return { id: n.id, text: n.text, author: n.author, date: n.date, isPublic: true, doodle: n.doodle || '', createdAt: n.createdAt };
}

function privateView(n) {
  return { id: n.id, text: n.text, author: n.author, date: n.date, isPublic: false, doodle: n.doodle || '', createdAt: n.createdAt };
}

function adminView(n) {
  return { ...n, doodle: n.doodle || '', pickup: n.pickup || '' };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        tooBig = true;
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return reject(Object.assign(new Error('内容太大'), { status: 413 }));
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const obj = JSON.parse(raw);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('bad');
        resolve(obj);
      } catch {
        reject(Object.assign(new Error('不是合法的 JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ── 站主 token：HMAC 签名，不依赖内存（多实例 / Serverless 也能验证）──
function signToken(adminKey, ttlMs) {
  const exp = String(Date.now() + ttlMs);
  const sig = crypto.createHmac('sha256', `gb:${adminKey}`).update(exp).digest('hex');
  return `${exp}.${sig}`;
}
function verifyToken(token, adminKey) {
  if (!token || typeof token !== 'string' || !adminKey) return false;
  const m = /^(\d{10,16})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return false;
  if (Number(m[1]) <= Date.now()) return false;
  const expect = crypto.createHmac('sha256', `gb:${adminKey}`).update(m[1]).digest('hex');
  const a = Buffer.from(m[2], 'hex');
  const b = Buffer.from(expect, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── 留言板核心（存储无关）──────────────────────────────────────
export function createGuestbookCore(options = {}) {
  const store = options.store;
  if (!store) throw new Error('createGuestbookCore 需要传入 store（文件 / Postgres / D1）');
  const adminKey = String(options.adminKey || '').trim();
  const writeLimit = options.writeLimit || { max: 20, windowMs: 10 * 60 * 1000 };
  const codeLimit = options.codeLimit || { max: 30, windowMs: 10 * 60 * 1000 };
  const tokenTtlMs = options.tokenTtlMs ?? GB_LIMITS.tokenTtlMs;
  const buckets = new Map(); // `${kind}:${ip}` → { count, resetAt }（进程内限流，Serverless 下按实例近似）

  function rateLimited(kind, ip, limit) {
    const key = `${kind}:${ip || 'unknown'}`;
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + limit.windowMs };
      buckets.set(key, b);
    }
    b.count += 1;
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    }
    return b.count > limit.max;
  }

  async function uniqueId(len) {
    let id = randFrom(ID_CHARS, len);
    for (let i = 0; i < 5 && (await store.idExists(id)); i++) id = randFrom(ID_CHARS, len);
    return id;
  }

  async function uniquePickup() {
    let code = randFrom(PICKUP_CHARS, GB_LIMITS.pickupLength);
    for (let i = 0; i < 20 && (await store.pickupExists(code)); i++) code = randFrom(PICKUP_CHARS, GB_LIMITS.pickupLength);
    return code;
  }

  function auth(req) {
    return verifyToken(req.headers['x-gb-token'], adminKey);
  }

  function clientIp(req) {
    return (req.socket && req.socket.remoteAddress) || (req.headers && req.headers['x-forwarded-for']) || 'unknown';
  }

  function routePath(req) {
    const raw = String(req.url || '/');
    const p = raw.split('?')[0];
    const base = '/api/guestbook';
    let rel = p.startsWith(base) ? p.slice(base.length) : p;
    if (!rel.startsWith('/')) rel = '/' + rel;
    if (rel.length > 1 && rel.endsWith('/')) rel = rel.slice(0, -1);
    return rel;
  }

  async function handle(req, res) {
    try {
      await store.ready?.();
      const rel = routePath(req);
      const method = String(req.method || 'GET').toUpperCase();

      // ── 公开列表 ──
      if (rel === '/' && method === 'GET') {
        const rows = await store.listPublic();
        return sendJson(res, 200, { notes: rows.map(publicView) });
      }

      // ── 写便签 ──
      if (rel === '/' && method === 'POST') {
        const ip = clientIp(req);
        if (rateLimited('write', ip, writeLimit)) return sendJson(res, 429, { ok: false, error: '贴得太频繁了，歇一会儿再写吧' });
        const body = await readBody(req);
        const text = typeof body.text === 'string' ? body.text.trim() : '';
        if (!text) return sendJson(res, 400, { ok: false, error: '便签内容不能为空' });
        if (textLen(text) > GB_LIMITS.textMax) return sendJson(res, 400, { ok: false, error: `便签最多 ${GB_LIMITS.textMax} 个字` });
        const authorRaw = typeof body.author === 'string' ? body.author.trim() : '';
        const author = authorRaw ? [...authorRaw].slice(0, GB_LIMITS.authorMax).join('') : '访客';
        const isPublic = body.isPublic === false ? false : true;
        const d = validDoodle(body.doodle);
        if (!d.ok) return sendJson(res, 400, { ok: false, error: d.error });
        if ((await store.count()) >= GB_LIMITS.maxNotes) return sendJson(res, 409, { ok: false, error: '留言板已经贴满了' });
        const now = Date.now();
        const note = {
          id: await uniqueId(isPublic ? 10 : 16),
          text,
          author,
          date: todayStr(now),
          isPublic,
          doodle: d.value,
          createdAt: now,
          pickup: null,
        };
        if (!isPublic) note.pickup = await uniquePickup();
        const saved = await store.insert(note);
        if (isPublic) return sendJson(res, 201, { ok: true, note: publicView(saved) });
        return sendJson(res, 201, { ok: true, id: saved.id, pickup: saved.pickup, note: privateView(saved) });
      }

      // ── 取回悄悄话（本机记住的 id 列表 或 6 位取件码）──
      if (rel === '/private' && method === 'POST') {
        const body = await readBody(req);
        const codeRaw = typeof body.code === 'string' ? body.code.replace(/[^0-9A-Za-z]/g, '').toUpperCase() : '';
        const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === 'string').slice(0, GB_LIMITS.idsMax) : [];
        if (codeRaw && rateLimited('code', clientIp(req), codeLimit)) {
          return sendJson(res, 429, { ok: false, error: '试得太多次了，过一会儿再试' });
        }
        const found = new Map();
        if (ids.length) {
          for (const n of await store.privateByIds(ids)) found.set(n.id, n);
        }
        let codeMatched = false;
        if (codeRaw) {
          const n = await store.privateByPickup(codeRaw);
          if (n) {
            codeMatched = true;
            found.set(n.id, n);
          }
        }
        if (codeRaw && !codeMatched) return sendJson(res, 404, { ok: false, error: '取件码不对，再检查一下' });
        return sendJson(res, 200, { ok: true, notes: [...found.values()].map(privateView) });
      }

      // ── 主人登录 ──
      if (rel === '/admin/login' && method === 'POST') {
        if (!adminKey) return sendJson(res, 503, { ok: false, error: '还没有设置主人口令（环境变量 GUESTBOOK_ADMIN_KEY）' });
        const body = await readBody(req);
        const pw = typeof body.password === 'string' ? body.password.trim() : '';
        if (!pw || !safeEqual(pw, adminKey)) {
          await new Promise((r) => setTimeout(r, 250));
          return sendJson(res, 401, { ok: false, error: '口令不对' });
        }
        return sendJson(res, 200, { ok: true, token: signToken(adminKey, tokenTtlMs) });
      }

      // ── 以下都需要主人 token ──
      if (rel === '/admin/notes' && method === 'GET') {
        if (!auth(req)) return sendJson(res, 401, { ok: false, error: '需要主人口令' });
        const rows = await store.listAll();
        return sendJson(res, 200, { notes: rows.map(adminView) });
      }

      const mNote = /^\/notes\/([A-Za-z0-9_-]+)$/.exec(rel);
      if (mNote && (method === 'PATCH' || method === 'DELETE')) {
        if (!auth(req)) return sendJson(res, 401, { ok: false, error: '需要主人口令' });
        const id = mNote[1];
        const existing = (await store.listAll()).find((n) => n.id === id);
        if (!existing) return sendJson(res, 404, { ok: false, error: '这张便签已经不在了' });
        if (method === 'PATCH') {
          const body = await readBody(req);
          if (typeof body.isPublic !== 'boolean') return sendJson(res, 400, { ok: false, error: '缺少 isPublic' });
          let newPickup = null;
          if (!body.isPublic && !existing.pickup) newPickup = await uniquePickup();
          const updated = await store.updateVisibility(id, body.isPublic, newPickup);
          if (!updated) return sendJson(res, 404, { ok: false, error: '这张便签已经不在了' });
          return sendJson(res, 200, { ok: true, note: adminView(updated) });
        }
        const ok = await store.remove(id);
        if (!ok) return sendJson(res, 404, { ok: false, error: '这张便签已经不在了' });
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 404, { ok: false, error: 'not found' });
    } catch (err) {
      const status = (err && err.status) || 500;
      const msg = status === 500 ? '服务器开小差了' : err.message;
      if (status === 500) console.error('[guestbook]', err);
      if (!res.headersSent) sendJson(res, status, { ok: false, error: msg });
    }
  }

  return {
    handle,
    getAdminKey: () => adminKey,
  };
}
