// ─────────────────────────────────────────────────────────────
//  functions/api/guestbook/[[path]].js —— Cloudflare Pages Function
//  匹配 /api/guestbook 和 /api/guestbook/*，实现见 server/guestbookFetch.js（D1 存储）
//  需要在 Pages 项目设置里开启 Functions 的 nodejs_compat 兼容标志
// ─────────────────────────────────────────────────────────────
import { handleGuestbookFetch } from '../../../server/guestbookFetch.js';

export async function onRequest(context) {
  return handleGuestbookFetch(context.request, context.env);
}
