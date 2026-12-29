// ─────────────────────────────────────────────────────────────
//  server/worker.js —— Cloudflare Workers 入口（带静态资源的新版部署方式）
//   · /api/guestbook* → 留言板（D1 存储，逻辑同 Pages Function）
//   · 其它路径 → env.ASSETS（dist/ 打包结果 + SPA 回退）
//  配置见 wrangler.toml
// ─────────────────────────────────────────────────────────────
import { handleGuestbookFetch } from './guestbookFetch.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/guestbook' || url.pathname.startsWith('/api/guestbook/')) {
      return handleGuestbookFetch(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
