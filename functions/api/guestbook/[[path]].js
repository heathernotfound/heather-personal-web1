// ─────────────────────────────────────────────────────────────
//  functions/api/guestbook/[[path]].js —— Cloudflare Pages Function
//  匹配 /api/guestbook 和 /api/guestbook/*，逻辑复用 server/guestbookCore.js
//  存储用 Cloudflare D1（绑定名 DB）；主人口令在 Pages 环境变量 GUESTBOOK_ADMIN_KEY
//  需要在 Pages 项目设置里开启 Functions 的 nodejs_compat 兼容标志
// ─────────────────────────────────────────────────────────────
import { Buffer } from 'node:buffer';
import { createGuestbookCore } from '../../../server/guestbookCore.js';
import { createD1Store } from '../../../server/guestbookD1.js';

let corePromise = null;

function getCore(env) {
  if (!corePromise) {
    corePromise = (async () => {
      if (!env || !env.DB) return null;
      const store = createD1Store(env.DB);
      const core = createGuestbookCore({ store, adminKey: env.GUESTBOOK_ADMIN_KEY || '' });
      await store.ready();
      return core;
    })().catch((err) => {
      corePromise = null; // 数据库临时出错时允许下次请求重试
      throw err;
    });
  }
  return corePromise;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// 把 Fetch Request 包成 core 认识的 Node 风格 req/res，复用同一份业务逻辑
async function invokeCore(core, request, url) {
  const method = request.method.toUpperCase();
  const rawBody = method === 'GET' || method === 'HEAD' ? null : new Uint8Array(await request.arrayBuffer());
  const headers = {};
  request.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });
  const ip = headers['cf-connecting-ip'] || 'unknown';

  let errored = false;
  const listeners = { data: [], end: [], error: [] };
  const req = {
    method,
    url: url.pathname + url.search,
    headers,
    socket: { remoteAddress: ip },
    on(ev, fn) {
      (listeners[ev] || (listeners[ev] = [])).push(fn);
      if (ev === 'data') {
        queueMicrotask(() => {
          if (rawBody && rawBody.byteLength) {
            try {
              fn(Buffer.from(rawBody));
            } catch (e) {
              errored = true;
              listeners.error.forEach((f) => f(e));
            }
          }
        });
      } else if (ev === 'end') {
        queueMicrotask(() => {
          if (!errored) listeners.end.forEach((f) => f());
        });
      }
      return req;
    },
  };

  let bodyText = '';
  const res = {
    statusCode: 200,
    headers: {},
    headersSent: false,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(chunk) {
      if (chunk != null) bodyText += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
      this.headersSent = true;
    },
  };

  await core.handle(req, res);
  return new Response(bodyText || null, { status: res.statusCode, headers: res.headers });
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  try {
    const core = await getCore(env);
    if (!core) {
      return json(503, { ok: false, error: '留言板还没有连上 D1 数据库（请在 Pages 项目里绑定变量名为 DB 的 D1 数据库）' });
    }
    return await invokeCore(core, request, url);
  } catch (err) {
    console.error('[guestbook d1]', err);
    return json(500, { ok: false, error: '服务器开小差了' });
  }
}
