// ─────────────────────────────────────────────────────────────
//  media.js —— 媒体地址工具（作品页 / 爱好页共用）
//  · resolveAsset：站内相对路径按 BASE_URL 拼成可用地址
//  · safeMediaUrl / safeHref：只放行安全的协议
//  · loadImage：带缓存的图片加载（贴图异步升级用，失败返回 null）
// ─────────────────────────────────────────────────────────────

const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};
const BASE = ENV.BASE_URL || './';

export function resolveAsset(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  if (/^(https?:)?\/\//i.test(s) || /^data:/i.test(s)) return s;
  if (s.startsWith('/')) return s;
  return (BASE.endsWith('/') ? BASE : BASE + '/') + s.replace(/^\.\//, '');
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// 图片 / 视频地址：允许 http(s)、站内相对路径；图片另允许 data:image
export function safeMediaUrl(url, { image = true } = {}) {
  const s = String(url || '').trim();
  if (!s) return false;
  if (SCHEME.test(s)) {
    if (/^https?:\/\//i.test(s)) return true;
    if (image && /^data:image\//i.test(s)) return true;
    return false;
  }
  return true; // works/xxx.jpg、hobbies/xxx.jpg、./xxx、/xxx、//host/xxx
}

// 外链只放行 http(s)
export function safeHref(url) {
  return /^https?:\/\//i.test(String(url || '').trim());
}

// 图片加载 + 缓存（封面贴图升级用；失败返回 null）
const imageCache = new Map();
export function loadImage(src) {
  const url = resolveAsset(src);
  if (!url) return Promise.resolve(null);
  if (!imageCache.has(url)) {
    imageCache.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      })
    );
  }
  return imageCache.get(url);
}
