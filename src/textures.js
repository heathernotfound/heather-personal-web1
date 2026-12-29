// ─────────────────────────────────────────────────────────────
//  textures.js —— 所有贴图都在这里用 Canvas 2D 现画，没有图片素材
//  改版面、配色、字体只需要动这个文件
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { config } from './config.js';
import { CATEGORIES } from './content.js';

const TAU = Math.PI * 2;
const WORD_FONT = '"Grenze Gotisch", Georgia, "Times New Roman", serif';
const SANS = '"Arial Narrow", "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
const CJK = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Noto Sans CJK SC", sans-serif';
// 拉丁字母走 Arial Narrow，中文自动回落到系统黑体
const UI_FONT = `"Arial Narrow", "Helvetica Neue", Arial, ${CJK}`;

// ── 小工具 ────────────────────────────────────────────────────

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return { canvas, ctx: canvas.getContext('2d') };
}

function toTexture(canvas, { srgb = true, anisotropy = 8, repeat = null } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  tex.needsUpdate = true;
  return tex;
}

function hexToRgba(hex, a) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function hexToRgb(hex) {
  const h = String(hex || '#000000').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

// 两色混合：t = 0 取 a，t = 1 取 b
function mixHex(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}

// 变深（amt < 0）或变浅（amt > 0），走混白 / 混黑
function shade(hex, amt) {
  return amt >= 0 ? mixHex(hex, '#FFFFFF', amt) : mixHex(hex, '#000000', -amt);
}

function noiseTile(rand, size = 256, contrast = 110) {
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.max(0, Math.min(255, 128 + (rand() - 0.5) * contrast));
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// 可平铺的模糊：先 3×3 铺开再裁回原尺寸，边缘无缝
function wrapBlur(src, size, px) {
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.filter = `blur(${px}px)`;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) ctx.drawImage(src, dx * size, dy * size);
  }
  return canvas;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// 逐字折行（中英文混排都按字宽来断）
function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const ch of String(text)) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// 单行放不下时截断加省略号
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
  return s + '…';
}

// ── 文字绘制 ──────────────────────────────────────────────────

function measureTracked(ctx, text, tracking = 0) {
  const chars = [...text];
  let w = 0;
  for (const ch of chars) w += ctx.measureText(ch).width + tracking;
  return w - tracking;
}

function drawTracked(ctx, text, x, baseline, tracking = 0) {
  let cur = x;
  for (const ch of text) {
    ctx.fillText(ch, cur, baseline);
    cur += ctx.measureText(ch).width + tracking;
  }
}

// 居中的一行文字（超出 maxWidth 时先收紧字距，再缩字号）
function drawLine(ctx, text, cx, baseline, { size, weight = 700, family = SANS, tracking = 0, color, maxWidth = 9999, alpha = 1 }) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let s = size;
  let tr = tracking;
  ctx.font = `${weight} ${s}px ${family}`;
  let w = measureTracked(ctx, text, tr);
  if (w > maxWidth) {
    const n = Math.max(1, [...text].length - 1);
    const base = w - tr * n;
    tr = Math.max(0, (maxWidth - base) / n);
    w = measureTracked(ctx, text, tr);
    if (w > maxWidth) {
      s *= maxWidth / w;
      ctx.font = `${weight} ${s}px ${family}`;
      w = measureTracked(ctx, text, tr);
    }
  }
  drawTracked(ctx, text, cx - w / 2, baseline, tr);
  ctx.restore();
  return w;
}

// 左对齐的一行文字（同样会自动收紧以放进 maxWidth）
function drawLeft(ctx, text, x, baseline, { size, weight = 700, family = SANS, tracking = 0, color, maxWidth = 9999, alpha = 1 }) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let s = size;
  let tr = tracking;
  ctx.font = `${weight} ${s}px ${family}`;
  let w = measureTracked(ctx, text, tr);
  if (w > maxWidth) {
    const n = Math.max(1, [...text].length - 1);
    const base = w - tr * n;
    tr = Math.max(0, (maxWidth - base) / n);
    w = measureTracked(ctx, text, tr);
    if (w > maxWidth) {
      tr = 0;
      s *= maxWidth / measureTracked(ctx, text, 0);
      ctx.font = `${weight} ${s}px ${family}`;
      w = measureTracked(ctx, text, 0);
    }
  }
  drawTracked(ctx, text, x, baseline, tr);
  ctx.restore();
  return w;
}

// 哥特体品牌字：按目标宽度 / 最大高度自动定字号，视觉居中
function drawWordmark(ctx, text, cx, cy, { width = 860, maxHeight = 240, color, weight = 800, trackingRatio = 0.03, alpha = 1 }) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;

  // 用实际墨迹包围盒（ascent + descent）来定字号和垂直居中，避免哥特体的下伸笔画探出白底
  const probeSize = 200;
  ctx.font = `${weight} ${probeSize}px ${WORD_FONT}`;
  const probe = ctx.measureText(text);
  const ascPer = (probe.actualBoundingBoxAscent || probeSize * 0.7) / probeSize;
  const descPer = Math.max(0, probe.actualBoundingBoxDescent || 0) / probeSize;
  const wPer = measureTracked(ctx, text, probeSize * trackingRatio) / probeSize;

  const size = Math.max(8, Math.min(width / wPer, maxHeight / (ascPer + descPer)));
  const tracking = size * trackingRatio;
  ctx.font = `${weight} ${size}px ${WORD_FONT}`;
  const m = ctx.measureText(text);
  const asc = m.actualBoundingBoxAscent || ascPer * size;
  const desc = Math.max(0, m.actualBoundingBoxDescent || 0);
  const w = measureTracked(ctx, text, tracking);
  const baseline = cy + (asc - desc) / 2;
  drawTracked(ctx, text, cx - w / 2, baseline, tracking);
  ctx.restore();
  return { width: w, height: asc + desc };
}

// ── 纸张质感（叠加在每块版面最后）────────────────────────────

function finishCanvas(canvas, rand, { grain = 0.55, fibres = 1, vignette = 0.1 } = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  if (grain > 0) {
    const tile = noiseTile(rand, 256, 95);
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = Math.min(1, grain * 0.22);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat');
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (fibres > 0) {
    ctx.save();
    ctx.globalAlpha = 0.045;
    ctx.strokeStyle = '#1a0a06';
    ctx.lineWidth = 1;
    const count = Math.round(((w * h) / 7000) * fibres);
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const a = rand() * TAU;
      const l = 4 + rand() * 14;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (vignette > 0) {
    const g = ctx.createRadialGradient(w / 2, h * 0.5, Math.min(w, h) * 0.32, w / 2, h * 0.5, Math.hypot(w, h) * 0.58);
    g.addColorStop(0, 'rgba(40, 0, 10, 0)');
    g.addColorStop(1, `rgba(40, 0, 10, ${vignette})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

// 透明底的折卡（书 / 磁带 / 酒杯）：只用 source-atop 做纸感，保住轮廓外的透明区域
function finishAlphaCanvas(canvas, rand, { grain = 0.35, fibres = 0.35 } = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  if (grain > 0) {
    const tile = noiseTile(rand, 256, 95);
    ctx.globalAlpha = Math.min(1, grain * 0.22);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat');
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  if (fibres > 0) {
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = '#1a0a06';
    ctx.lineWidth = 1;
    const count = Math.round(((w * h) / 7000) * fibres);
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const a = rand() * TAU;
      const l = 4 + rand() * 12;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ═════════════════════════════════════════════════════════════
//  一、烟盒六面
// ═════════════════════════════════════════════════════════════

function paintFace(rand, isBack) {
  const W = 1000;
  const H = 1600;
  const { canvas, ctx } = makeCanvas(W, H);
  const { red, white, ink } = config.colors;
  const { copy } = config;

  // 红底 + 上下微弱明暗，避免大色块呆板
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, W, H);
  const sheen = ctx.createLinearGradient(0, 0, 0, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.07)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.10)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // 白色 V 形雪佛龙：两侧高、中线低。厚度要盖过“V 形落差 + 字标高度”，
  // 这样横排字标的左右两端才都能稳稳落在白底上
  const sideTop = 0.285 * H; // 456
  const centerTop = 0.452 * H; // 723
  const thick = 0.3125 * H; // 500 → 两侧白带 456..956，中线 723..1223
  ctx.beginPath();
  ctx.moveTo(-4, sideTop);
  ctx.lineTo(W / 2, centerTop);
  ctx.lineTo(W + 4, sideTop);
  ctx.lineTo(W + 4, sideTop + thick);
  ctx.lineTo(W / 2, centerTop + thick);
  ctx.lineTo(-4, sideTop + thick);
  ctx.closePath();
  ctx.fillStyle = white;
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 20, 20, 0.10)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 品牌字（黑色哥特体压在白色雪佛龙上）：墨迹范围约 742..938，四周都留在白底内
  drawWordmark(ctx, config.name, W / 2, 840, { width: 840, maxHeight: 196, color: ink, trackingRatio: 0.035 });

  // 雪佛龙下方的个人文案
  const line1 = isBack ? copy.backLine1 : copy.frontLine1;
  const line2 = isBack ? copy.backLine2 : copy.frontLine2;
  const small = isBack ? copy.backSmall : copy.frontSmall;
  drawLine(ctx, line1, W / 2, 1312, { size: 52, weight: 700, family: SANS, tracking: 7, color: ink, maxWidth: 860 });
  drawLine(ctx, line2, W / 2, 1380, { size: 34, weight: 700, family: SANS, tracking: 11, color: ink, maxWidth: 830 });
  drawLine(ctx, small, W / 2, 1534, { size: 26, weight: 700, family: SANS, tracking: 11, color: white, maxWidth: 830, alpha: 0.94 });

  finishCanvas(canvas, rand, { grain: 0.6, fibres: 1, vignette: 0.1 });
  return canvas;
}

function paintSide(rand, { body, lid }) {
  const W = 420;
  const H = 1600;
  const { canvas, ctx } = makeCanvas(W, H);
  const { red, white } = config.colors;

  ctx.fillStyle = red;
  ctx.fillRect(0, 0, W, H);
  const sheen = ctx.createLinearGradient(0, 0, 0, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.07)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.10)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // 盒身竖排字：底 → 顶方向阅读
  ctx.save();
  ctx.translate(W / 2, 1000);
  ctx.rotate(-Math.PI / 2);
  drawLine(ctx, body, 0, 10, { size: 30, weight: 700, family: SANS, tracking: 10, color: white, maxWidth: 1080, alpha: 0.92 });
  ctx.restore();

  // 盒盖竖排字
  ctx.save();
  ctx.translate(W / 2, 206);
  ctx.rotate(-Math.PI / 2);
  drawLine(ctx, lid, 0, 10, { size: 30, weight: 700, family: SANS, tracking: 9, color: white, maxWidth: 340, alpha: 0.92 });
  ctx.restore();

  finishCanvas(canvas, rand, { grain: 0.6, fibres: 0.8, vignette: 0.1 });
  return canvas;
}

function paintTop(rand) {
  const W = 1000;
  const H = 418;
  const { canvas, ctx } = makeCanvas(W, H);
  const { red, white } = config.colors;

  ctx.fillStyle = red;
  ctx.fillRect(0, 0, W, H);

  // 细线框
  ctx.strokeStyle = 'rgba(247,244,238,0.5)';
  ctx.lineWidth = 2.5;
  const inset = 26;
  const r = 16;
  ctx.beginPath();
  ctx.moveTo(inset + r, inset);
  ctx.arcTo(W - inset, inset, W - inset, H - inset, r);
  ctx.arcTo(W - inset, H - inset, inset, H - inset, r);
  ctx.arcTo(inset, H - inset, inset, inset, r);
  ctx.arcTo(inset, inset, W - inset, inset, r);
  ctx.closePath();
  ctx.stroke();

  drawWordmark(ctx, config.name, W / 2, 176, { width: 420, maxHeight: 140, color: white });
  drawLine(ctx, config.copy.lidTopSub, W / 2, 322, { size: 27, weight: 700, family: SANS, tracking: 13, color: white, maxWidth: 760, alpha: 0.9 });

  finishCanvas(canvas, rand, { grain: 0.5, fibres: 0.7, vignette: 0.08 });
  return canvas;
}

function paintBottom(rand) {
  const W = 1000;
  const H = 418;
  const { canvas, ctx } = makeCanvas(W, H);
  const { red } = config.colors;

  ctx.fillStyle = '#F4F0E7';
  ctx.fillRect(0, 0, W, H);

  drawWordmark(ctx, config.name, W / 2, 168, { width: 450, maxHeight: 146, color: red });
  drawLine(ctx, config.copy.bottomLine, W / 2, 316, { size: 27, weight: 700, family: SANS, tracking: 13, color: red, maxWidth: 760 });

  finishCanvas(canvas, rand, { grain: 0.35, fibres: 0.6, vignette: 0.06 });
  return canvas;
}

// ═════════════════════════════════════════════════════════════
//  二、锡纸褶皱（bump + roughness，可平铺）
// ═════════════════════════════════════════════════════════════

function paintFoil(seed) {
  const S = 512;
  const rand = mulberry32(seed);
  const bump = makeCanvas(S, S);
  const rough = makeCanvas(S, S);

  bump.ctx.fillStyle = 'rgb(128,128,128)';
  bump.ctx.fillRect(0, 0, S, S);
  rough.ctx.fillStyle = 'rgb(205,205,205)';
  rough.ctx.fillRect(0, 0, S, S);

  const strokes = [];
  for (let i = 0; i < 64; i++) {
    strokes.push({
      x0: rand() * S,
      y0: rand() * S,
      ang: (rand() * 0.9 - 0.45) * Math.PI,
      len: 50 + rand() * 190,
      bend: (rand() - 0.5) * 40,
      w: 1.2 + rand() * 4.2,
      bright: rand() > 0.5,
    });
  }

  const strokeAll = (ctx, filter, colorFor) => {
    ctx.save();
    ctx.filter = filter;
    ctx.lineCap = 'round';
    for (const d of strokes) {
      ctx.strokeStyle = colorFor(d);
      ctx.lineWidth = d.w;
      const dx = Math.cos(d.ang) * d.len;
      const dy = Math.sin(d.ang) * d.len;
      const mx = d.x0 + dx * 0.5 - Math.sin(d.ang) * d.bend;
      const my = d.y0 + dy * 0.5 + Math.cos(d.ang) * d.bend;
      for (let ox = -S; ox <= S; ox += S) {
        for (let oy = -S; oy <= S; oy += S) {
          ctx.beginPath();
          ctx.moveTo(d.x0 + ox, d.y0 + oy);
          ctx.quadraticCurveTo(mx + ox, my + oy, d.x0 + dx + ox, d.y0 + dy + oy);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  strokeAll(bump.ctx, 'blur(1.6px)', (d) => (d.bright ? 'rgba(200,200,200,0.55)' : 'rgba(52,52,52,0.5)'));
  strokeAll(rough.ctx, 'blur(2.2px)', (d) => (d.bright ? 'rgba(255,255,255,0.6)' : 'rgba(135,135,135,0.5)'));

  const grain = noiseTile(mulberry32(seed + 1), 256, 90);
  for (const { ctx } of [bump, rough]) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = ctx.createPattern(grain, 'repeat');
    ctx.fillRect(0, 0, S, S);
    ctx.restore();
  }

  return { bump: bump.canvas, rough: rough.canvas };
}

// ═════════════════════════════════════════════════════════════
//  三、纸筒（外皮 = 卷起来的纸条背面；顶面 = 螺旋卷层）
// ═════════════════════════════════════════════════════════════

function paintTubeWrap(rand, { accent, label }) {
  const W = 512;
  const H = 1024;
  const { canvas, ctx } = makeCanvas(W, H);
  const C = config.colors;

  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);

  // 靠顶端（画布顶部）一圈分类色带 + 小字
  const bandY = 36;
  const bandH = 116;
  ctx.fillStyle = accent;
  ctx.fillRect(0, bandY, W, bandH);
  drawLine(ctx, label, W / 2, bandY + bandH / 2 + 15, { size: 43, weight: 800, family: UI_FONT, tracking: 5, color: '#FFFFFF', maxWidth: W - 36, alpha: 0.97 });

  // 色带下方一条细线
  ctx.fillStyle = hexToRgba(accent, 0.5);
  ctx.fillRect(40, bandY + bandH + 24, W - 80, 3);

  finishCanvas(canvas, rand, { grain: 0.4, fibres: 0.6, vignette: 0 });
  return canvas;
}

function paintTubeTop(rand, accent) {
  const S = 512;
  const { canvas, ctx } = makeCanvas(S, S);
  const C = config.colors;
  const cx = S / 2;
  const cy = S / 2;
  const R = S / 2;

  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, S, S);

  // 螺旋线：先画一层半透明宽线当纸层阴影，再画细线
  const turns = 7.25;
  const rMax = R * 0.72;
  const rMin = 5;
  const steps = 460;
  const spiral = () => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = t * turns * TAU;
      const r = rMin + (rMax - rMin) * t;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  ctx.lineJoin = 'round';
  ctx.strokeStyle = hexToRgba(C.paperInk, 0.13);
  ctx.lineWidth = 11;
  spiral();
  ctx.strokeStyle = hexToRgba(C.paperInk, 0.62);
  ctx.lineWidth = 3.4;
  spiral();

  // 外圈色环（认类别用）
  ctx.strokeStyle = accent;
  ctx.lineWidth = 48;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 31, 0, TAU);
  ctx.stroke();

  // 中心小圆点
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, TAU);
  ctx.fill();

  return canvas;
}

// ═════════════════════════════════════════════════════════════
//  四、长卷与立体折卡
// ═════════════════════════════════════════════════════════════

// 4.1 长卷底图：印刷的标题、折痕、虚线折卡位、页脚
export function makeStripTexture({ content, plan, cat, cfg, anisotropy = 8 }) {
  const W = cfg.spread.width;
  const L = cfg.spread.length;
  const PX = 1200 / W; // 每厘米像素
  const CW = 1200;
  const CH = Math.round(L * PX);
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`strip:${content.id}`));
  const C = config.colors;
  const accent = cat.accent;
  const soft = C.paperSoft;
  const ink = C.ink;
  const cm = (v) => v * PX;
  const cy = (s) => cm(s);

  // 纸底（比折卡略深一点，让弹起的卡片更跳出来）
  ctx.fillStyle = '#F1E9DB';
  ctx.fillRect(0, 0, CW, CH);

  // 上下色带
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, CW, cm(0.16));
  ctx.fillRect(0, CH - cm(0.16), CW, cm(0.16));

  // 右上角淡淡的大编号
  ctx.save();
  ctx.globalAlpha = 0.11;
  ctx.fillStyle = accent;
  ctx.font = `800 ${cm(0.92)}px ${WORD_FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(plan.indexLabel || '01', CW - cm(0.34), cm(0.34));
  ctx.restore();

  // 顶部小字
  drawLine(ctx, `${config.name.toUpperCase()} · PERSONAL PACK`, CW / 2, cy(0.62), {
    size: cm(0.125), weight: 700, family: UI_FONT, tracking: cm(0.045), color: soft, maxWidth: CW - cm(1.2), alpha: 0.95,
  });

  // 虚线折痕（板块分界）
  ctx.save();
  ctx.strokeStyle = 'rgba(60,45,30,0.18)';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([13, 15]);
  for (const gs of plan.guides) {
    ctx.beginPath();
    ctx.moveTo(cm(0.44), cy(gs));
    ctx.lineTo(CW - cm(0.44), cy(gs));
    ctx.stroke();
  }
  ctx.restore();

  // 板块小标题（左对齐）
  for (const sec of plan.sections) {
    drawLeft(ctx, sec.text, cm(0.52), cy(sec.s), { size: cm(0.155), weight: 800, family: UI_FONT, tracking: cm(0.05), color: accent, maxWidth: CW - cm(2.6), alpha: 0.95 });
  }

  // 副标题 + 短色线
  ctx.fillStyle = accent;
  ctx.fillRect(CW / 2 - cm(0.36), cy(plan.subtitleS - 0.36), cm(0.72), 6);
  drawLine(ctx, content.subtitle, CW / 2, cy(plan.subtitleS), {
    size: cm(0.19), weight: 700, family: UI_FONT, tracking: cm(0.035), color: ink, maxWidth: CW - cm(1.2),
  });

  // 页码（翻页时印在两枚翻页小纸条中间）
  if (plan.pageInfo) {
    const pi = plan.pageInfo;
    const label = `${String(pi.cur).padStart(2, '0')} / ${String(pi.total).padStart(2, '0')}`;
    drawLine(ctx, label, CW / 2, cy(pi.s), { size: cm(0.2), weight: 800, family: UI_FONT, tracking: cm(0.06), color: accent, maxWidth: 250 });
    ctx.fillStyle = hexToRgba(accent, 0.45);
    ctx.fillRect(CW / 2 - cm(0.98), cy(pi.s - 0.07), cm(0.42), 4);
    ctx.fillRect(CW / 2 + cm(0.56), cy(pi.s - 0.07), cm(0.42), 4);
  }

  // 折卡位置的虚线轮廓
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.34);
  ctx.lineWidth = 3.2;
  ctx.setLineDash([11, 11]);
  for (const sl of plan.slots) {
    roundRectPath(ctx, cm(W / 2 + sl.x - sl.w / 2), cy(sl.s), cm(sl.w), cm(sl.h), 16);
    ctx.stroke();
  }
  ctx.restore();

  // 留言板：空便签墙（四个淡淡的空位 + 提示）
  if (plan.emptySticky) {
    const st = plan.stickyLayout;
    ctx.save();
    ctx.strokeStyle = hexToRgba(accent, 0.22);
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    for (const sl of st.slots) {
      roundRectPath(ctx, cm(W / 2 + sl.x - sl.w / 2), cy(sl.s), cm(sl.w), cm(sl.h), 14);
      ctx.stroke();
    }
    ctx.restore();
    drawLine(ctx, config.ui.gbEmpty, CW / 2, cy(st.slots[0].s + 1.25), {
      size: cm(0.2), weight: 700, family: UI_FONT, tracking: cm(0.04), color: soft, maxWidth: CW - cm(1.4),
    });
  }

  // 留言板：操作条投影区（虚线框 + 提示）
  if (plan.form) {
    const f = plan.form;
    ctx.save();
    ctx.strokeStyle = 'rgba(60,45,30,0.24)';
    ctx.lineWidth = 3.2;
    ctx.setLineDash([11, 11]);
    roundRectPath(ctx, cm(W / 2 - f.w / 2), cy(f.s), cm(f.w), cm(f.h), 16);
    ctx.stroke();
    ctx.restore();
    drawLine(ctx, config.ui.gbNoteInput, CW / 2, cy(f.s - 0.13), {
      size: cm(0.155), weight: 800, family: UI_FONT, tracking: cm(0.05), color: accent, maxWidth: CW - cm(1.4),
    });
  }

  // 只有卡片板块的内容：下半张纸印一个淡色水印（品牌字 + 细线 + 一句小字）
  if (plan.ornament) {
    const oy = plan.ornament.s;
    drawWordmark(ctx, config.name, CW / 2, cy(oy), { width: cm(4.6), maxHeight: cm(1.3), color: accent, alpha: 0.12 });
    // 水印两侧的小菱形
    for (const sx of [-1, 1]) {
      ctx.save();
      ctx.translate(CW / 2 + sx * cm(2.85), cy(oy));
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = hexToRgba(accent, 0.55);
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
    ctx.fillStyle = hexToRgba(accent, 0.55);
    ctx.fillRect(CW / 2 - cm(1.0), cy(oy + 1.08), cm(2.0), 4);
    drawLine(ctx, plan.ornament.text, CW / 2, cy(oy + 1.52), {
      size: cm(0.17), weight: 700, family: UI_FONT, tracking: cm(0.06), color: soft, maxWidth: CW - cm(1.4),
    });
    // 再往下几条很淡的横线，像便签本的格线
    ctx.save();
    ctx.strokeStyle = 'rgba(60,45,30,0.1)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const ly = cy(oy + 2.15 + i * 0.42);
      ctx.beginPath();
      ctx.moveTo(cm(1.2), ly);
      ctx.lineTo(CW - cm(1.2), ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 页脚
  const footS = L - 0.5;
  ctx.save();
  ctx.translate(CW / 2, cy(footS - 0.32));
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = accent;
  ctx.fillRect(-7, -7, 14, 14);
  ctx.restore();
  drawLine(ctx, `HEATHER · ${content.en} · PERSONAL PACK`, CW / 2, cy(footS), {
    size: cm(0.125), weight: 700, family: UI_FONT, tracking: cm(0.055), color: soft, maxWidth: CW - cm(1.2), alpha: 0.95,
  });

  finishCanvas(canvas, rand, { grain: 0.45, fibres: 0.6, vignette: 0.08 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.2 镂空标题层（透明底，靠 alphaTest 裁出字形）
export function makeCutoutTexture(item, anisotropy = 8) {
  const CW = 1400;
  const CH = Math.round((CW * item.h) / item.w);
  const { canvas, ctx } = makeCanvas(CW, CH);
  const pad = 22;

  const cjk = item.cjk || '';
  const en = item.en || '';
  const sub = item.sub || '';

  let cjkSize = CH * 0.72;
  let enSize = CH * 0.5;
  let gap = CH * 0.1;
  const subSize = CH * 0.135;

  const measure = () => {
    ctx.font = `900 ${cjkSize}px ${CJK}`;
    const w1 = cjk ? measureTracked(ctx, cjk, cjkSize * 0.02) : 0;
    ctx.font = `800 ${enSize}px ${WORD_FONT}`;
    const w2 = en ? measureTracked(ctx, en, enSize * 0.03) : 0;
    return { w1, w2, total: w1 + (w1 && w2 ? gap : 0) + w2 };
  };

  let m = measure();
  const maxW = CW - pad * 2;
  const maxH = sub ? CH - subSize * 1.7 : CH * 0.94;
  if (m.total > maxW) {
    const k = maxW / m.total;
    cjkSize *= k;
    enSize *= k;
    gap *= k;
    m = measure();
  }
  // 高度限制：按主行的大致行高（0.86 × 字号）估
  const lineH = Math.max(cjk ? cjkSize * 0.9 : 0, en ? enSize * 0.86 : 0);
  if (lineH > maxH) {
    const k = maxH / lineH;
    cjkSize *= k;
    enSize *= k;
    gap *= k;
    m = measure();
  }

  // 主行基线：用实际墨迹垂直居中（有副标题时整体略上移）
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  let asc = 0;
  let desc = 0;
  if (cjk) {
    ctx.font = `900 ${cjkSize}px ${CJK}`;
    const mm = ctx.measureText(cjk);
    asc = Math.max(asc, mm.actualBoundingBoxAscent || cjkSize * 0.86);
    desc = Math.max(desc, mm.actualBoundingBoxDescent || 0);
  }
  if (en) {
    ctx.font = `800 ${enSize}px ${WORD_FONT}`;
    const mm = ctx.measureText(en);
    asc = Math.max(asc, mm.actualBoundingBoxAscent || enSize * 0.72);
    desc = Math.max(desc, mm.actualBoundingBoxDescent || 0);
  }
  const mainCenter = sub ? CH * 0.42 : CH * 0.5;
  const baseline = mainCenter + (asc - desc) / 2;

  ctx.fillStyle = item.color || '#161412';
  let x = (CW - m.total) / 2;
  if (cjk) {
    ctx.font = `900 ${cjkSize}px ${CJK}`;
    drawTracked(ctx, cjk, x, baseline, cjkSize * 0.02);
    x += m.w1 + gap;
  }
  if (en) {
    ctx.font = `800 ${enSize}px ${WORD_FONT}`;
    drawTracked(ctx, en, x, baseline, enSize * 0.03);
  }
  if (sub) {
    drawLine(ctx, sub, CW / 2, CH - subSize * 0.62, { size: subSize, weight: 800, family: UI_FONT, tracking: subSize * 0.28, color: item.color || '#161412', maxWidth: CW - pad * 2 });
  }

  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.3 立体卡片（竖卡；画布比例 420:700 = 1.95:3.25）
export function makeCardTexture(item, cat, anisotropy = 8) {
  const CW = 420;
  const CH = 700;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`card:${cat.key}:${item.no}:${item.title}`));
  const C = config.colors;
  const accent = cat.accent;
  const P = 32;

  ctx.fillStyle = '#FBF7EF';
  ctx.fillRect(0, 0, CW, CH);

  // 顶部色带 + 编号
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, CW, 92);
  drawLeft(ctx, `NO. ${item.no || '00'}`, P, 62, { size: 38, weight: 800, family: UI_FONT, tracking: 4, color: '#FFFFFF' });
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `700 26px ${UI_FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(fitText(ctx, `${cat.en}`, 190), CW - P, 61);
  ctx.restore();

  // 标题
  let y = 180;
  ctx.font = `700 56px ${CJK}`;
  ctx.fillStyle = C.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const titleLines = wrapText(ctx, item.title || '', CW - P * 2).slice(0, 2);
  for (const line of titleLines) {
    ctx.fillText(fitText(ctx, line, CW - P * 2), P, y);
    y += 68;
  }

  // meta
  y += 2;
  drawLeft(ctx, item.meta || '', P, y, { size: 28, weight: 800, family: UI_FONT, tracking: 1.2, color: accent, maxWidth: CW - P * 2 });
  y += 30;

  // 分隔线
  ctx.fillStyle = 'rgba(30,25,20,0.14)';
  ctx.fillRect(P, y, CW - P * 2, 2);
  y += 64;

  // 正文
  ctx.font = `400 36px ${CJK}`;
  ctx.fillStyle = '#4f463d';
  const bodyLines = wrapText(ctx, item.text || '', CW - P * 2).slice(0, 4);
  for (const line of bodyLines) {
    ctx.fillText(line, P, y);
    y += 50;
  }

  // 标签
  const tags = item.tags || [];
  if (tags.length) {
    let tx = P;
    const ty = CH - 80;
    ctx.font = `700 26px ${UI_FONT}`;
    for (const tag of tags.slice(0, 3)) {
      const tw = ctx.measureText(tag).width + 34;
      if (tx + tw > CW - P + 6) break;
      roundRectPath(ctx, tx, ty, tw, 48, 24);
      ctx.strokeStyle = hexToRgba(accent, 0.75);
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.fillText(tag, tx + 17, ty + 34);
      tx += tw + 10;
    }
  }

  finishCanvas(canvas, rand, { grain: 0.35, fibres: 0.4, vignette: 0.04 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.4 横条纸签（生活时间线 1120×230 / 留言 1080×210 / 占位说明）
export function makeSlipTexture(item, cat, anisotropy = 8) {
  const isNote = item.kind === 'note';
  const CW = isNote ? 1080 : 1120;
  const CH = isNote ? 210 : 230;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`slip:${item.kind}:${item.label || ''}:${item.text || ''}`));
  const C = config.colors;
  const accent = cat.accent;

  if (isNote) {
    // 留言纸签：随机浅色纸底
    const tints = ['#FBF3DF', '#F4EEE2', '#ECF2EA', '#F4ECEE', '#EEF1F6'];
    ctx.fillStyle = tints[Math.floor(rand() * tints.length)];
    ctx.fillRect(0, 0, CW, CH);
    // 左侧色边 + 大引号
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 10, CH);
    ctx.save();
    ctx.fillStyle = accent;
    ctx.font = '800 140px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = 0.85;
    ctx.fillText('“', 28, 150);
    ctx.restore();

    // 正文（最多两行）
    ctx.font = `500 38px ${CJK}`;
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const lines = wrapText(ctx, item.text || '', 730).slice(0, 2);
    if (lines.length === 1) ctx.fillText(lines[0], 130, 124);
    else {
      ctx.fillText(lines[0], 130, 98);
      ctx.fillText(lines[1], 130, 142);
    }
    // 署名 · 日期
    ctx.font = `700 25px ${UI_FONT}`;
    ctx.fillStyle = C.paperSoft;
    ctx.textAlign = 'right';
    const sign = `— ${item.author || '访客'}${item.date ? ' · ' + item.date : ''}`;
    ctx.fillText(fitText(ctx, sign, 440), CW - 34, 184);
  } else {
    // 时间线 / 占位说明：米白底 + 左侧大标签
    ctx.fillStyle = '#FBF7EF';
    ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 10, CH);
    // 标签（年份 / TBD）
    ctx.save();
    ctx.font = `800 84px ${WORD_FONT}`;
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fitText(ctx, item.label || '', 196), 136, 152);
    ctx.restore();
    // 竖分隔线
    ctx.fillStyle = hexToRgba(accent, 0.4);
    ctx.fillRect(252, 44, 3, CH - 88);
    // 标题 + 正文
    drawLeft(ctx, item.title || '', 290, 104, { size: 44, weight: 700, family: CJK, color: C.ink, maxWidth: 780 });
    drawLeft(ctx, item.text || '', 290, 168, { size: 33, weight: 500, family: CJK, color: '#4f463d', maxWidth: 780 });
  }

  finishCanvas(canvas, rand, { grain: 0.3, fibres: 0.3, vignette: 0.03 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.4b 立体便签（留言板）：500×500 = 2.3×2.3cm，透明底剪影（右下角翘起折角）
// 返回 { tex, drawDoodle(img) }：涂鸦是异步加载的 PNG，到了以后整张重画
export function makeStickyTexture(item, cat, anisotropy = 8) {
  const CW = 500;
  const CH = 500;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`sticky:${item.id}:${item.text || ''}`));
  const accent = cat.accent || config.colors.ink;
  const ink = config.colors.ink;
  const soft = config.colors.paperSoft;
  const TINTS = ['#FFF3B0', '#FFD9E1', '#D9ECFF', '#DDF3D3', '#FFE7C7'];
  const hash = seedFrom(String(item.id || item.text || 'note'));
  const tint = TINTS[hash % TINTS.length];
  const isPrivate = item.isPublic === false;
  const tex = toTexture(canvas, { srgb: true, anisotropy });

  const X = 14;
  const Y = 10;
  const W = 472;
  const H = 476;
  const FOLD = 62;
  const R = 10;

  function notePath() {
    ctx.beginPath();
    ctx.moveTo(X + R, Y);
    ctx.lineTo(X + W - R, Y);
    ctx.quadraticCurveTo(X + W, Y, X + W, Y + R);
    // 右下角斜切（翘起的折角处透明）
    ctx.lineTo(X + W, Y + H - FOLD);
    ctx.lineTo(X + W - FOLD, Y + H);
    ctx.lineTo(X + R, Y + H);
    ctx.quadraticCurveTo(X, Y + H, X, Y + H - R);
    ctx.lineTo(X, Y + R);
    ctx.quadraticCurveTo(X, Y, X + R, Y);
    ctx.closePath();
  }

  function paint(doodle) {
    ctx.clearRect(0, 0, CW, CH);

    // ── 便签纸底 ──
    notePath();
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.save();
    notePath();
    ctx.clip();
    // 顶部微微压暗（像胶带粘住的地方），底部一点点阴影
    const g = ctx.createLinearGradient(0, Y, 0, Y + H);
    g.addColorStop(0, 'rgba(90,70,30,0.12)');
    g.addColorStop(0.12, 'rgba(90,70,30,0)');
    g.addColorStop(0.85, 'rgba(90,70,30,0)');
    g.addColorStop(1, 'rgba(90,70,30,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(X, Y, W, H);
    ctx.restore();

    // ── 翘起的折角 ──
    ctx.beginPath();
    ctx.moveTo(X + W - FOLD, Y + H);
    ctx.lineTo(X + W, Y + H - FOLD);
    ctx.lineTo(X + W - FOLD, Y + H - FOLD);
    ctx.closePath();
    ctx.fillStyle = shade(tint, 0.55);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,45,30,0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 折角盖住纸面的那条边投一点阴影
    ctx.save();
    ctx.strokeStyle = 'rgba(60,45,30,0.12)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(X + W - FOLD, Y + H);
    ctx.lineTo(X + W - FOLD, Y + H - FOLD);
    ctx.lineTo(X + W, Y + H - FOLD);
    ctx.stroke();
    ctx.restore();

    // ── 顶部纸胶带 ──
    ctx.save();
    ctx.translate(CW / 2, 20);
    ctx.rotate(-0.045);
    roundRectPath(ctx, -80, -17, 160, 36, 4);
    ctx.fillStyle = hexToRgba(accent, 0.8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 4;
    for (let x = -58; x <= 56; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, -15);
      ctx.lineTo(x - 14, 17);
      ctx.stroke();
    }
    ctx.restore();

    // ── 页眉：悄悄话封蜡 / FOR HEATHER + 编号 ──
    if (isPrivate) {
      ctx.beginPath();
      ctx.arc(82, 94, 33, 0, TAU);
      ctx.fillStyle = '#C8102E';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(82, 94, 27, 0, TAU);
      ctx.stroke();
      drawLine(ctx, '悄悄话', 82, 101, { size: 18, weight: 800, family: CJK, color: '#FFF8EC', maxWidth: 52 });
    } else {
      drawLeft(ctx, 'FOR HEATHER', 44, 102, { size: 15, weight: 800, family: UI_FONT, tracking: 2.4, color: hexToRgba(accent, 0.7), maxWidth: 150 });
    }
    ctx.save();
    ctx.font = `800 18px ${UI_FONT}`;
    ctx.fillStyle = hexToRgba(accent, 0.85);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`NO.${item.no || '00'}`, X + W - 30, 102);
    ctx.restore();

    // ── 正文 ──
    const hasDoodle = !!doodle;
    const maxLines = hasDoodle ? 4 : 7;
    ctx.font = `500 32px ${CJK}`;
    const all = wrapText(ctx, item.text || '', 412);
    // 标点不单独掉到下一行
    if (all.length > 1 && /^[，。！？、；：…」』）》]+$/.test(all[all.length - 1])) {
      all[all.length - 2] += all.pop();
    }
    const lines = all.slice(0, maxLines);
    if (all.length > maxLines) lines[maxLines - 1] = fitText(ctx, lines[maxLines - 1] + '…', 412);
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((ln, i) => drawLeft(ctx, fitText(ctx, ln, 412), 44, 152 + i * 42, { size: 32, weight: 500, family: CJK, tracking: 0.5, color: ink, maxWidth: 412 }));

    // ── 底部署名 · 日期 ──
    drawLeft(ctx, `— ${item.author || '访客'}`, 44, 456, { size: 24, weight: 700, family: CJK, tracking: 1, color: '#54483d', maxWidth: 260 });
    if (item.date) {
      ctx.save();
      ctx.font = `800 19px ${UI_FONT}`;
      ctx.fillStyle = soft;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(item.date, X + W - 30, 456);
      ctx.restore();
    }

    finishAlphaCanvas(canvas, rand, { grain: 0.3, fibres: 0.25 });

    // ── 涂鸦（画在纸面上层，裁在便签形状内）──
    if (doodle && doodle.width) {
      ctx.save();
      notePath();
      ctx.clip();
      const boxX = 62;
      const boxY = 298;
      const boxW = 376;
      const boxH = 114;
      const s = Math.min(boxW / doodle.width, boxH / doodle.height, 1);
      const dw = doodle.width * s;
      const dh = doodle.height * s;
      ctx.drawImage(doodle, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);
      ctx.restore();
    }
  }

  paint(null);
  return {
    tex,
    canvas,
    drawDoodle(img) {
      paint(img);
      tex.needsUpdate = true;
    },
  };
}

// 4.5 版块折页（作品首页的“文件夹”卡片，420×566 = 1.9×2.56cm）
export function makeFolderTexture(item, cat, anisotropy = 8) {
  const CW = 420;
  const CH = 566;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`folder:${item.id}:${item.label}`));
  const C = config.colors;
  const accent = item.accent || cat.accent;

  ctx.fillStyle = '#FBF7EF';
  ctx.fillRect(0, 0, CW, CH);

  // 文件夹页签（左上角突起）
  ctx.fillStyle = accent;
  ctx.beginPath();
  const tr = 15;
  ctx.moveTo(20, 70);
  ctx.lineTo(20, 22 + tr);
  ctx.arcTo(20, 22, 20 + tr, 22, tr);
  ctx.lineTo(196, 22);
  ctx.arcTo(212, 22, 216, 38, 10);
  ctx.lineTo(236, 70);
  ctx.closePath();
  ctx.fill();
  drawLeft(ctx, 'SECTION', 40, 58, { size: 20, weight: 800, family: UI_FONT, tracking: 4, color: '#FFFFFF', alpha: 0.95 });

  // 主体描边
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  roundRectPath(ctx, 20, 66, CW - 40, CH - 88, 16);
  ctx.stroke();

  // 大号英文名（Grenze）
  drawWordmark(ctx, item.en || item.label || '', CW / 2, 170, { width: 320, maxHeight: 90, color: accent, weight: 800, trackingRatio: 0.045 });

  // 中文名
  drawLine(ctx, item.label || '', CW / 2, 264, { size: 70, weight: 700, family: CJK, tracking: 4, color: C.ink, maxWidth: 330 });

  // 简介（一行，放不下截断）
  ctx.font = `500 26px ${CJK}`;
  ctx.fillStyle = C.paperSoft;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(fitText(ctx, item.desc || '', 330), CW / 2, 314);

  // 虚线
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.45);
  ctx.lineWidth = 2.5;
  ctx.setLineDash([9, 9]);
  ctx.beginPath();
  ctx.moveTo(52, 348);
  ctx.lineTo(CW - 52, 348);
  ctx.stroke();
  ctx.restore();

  // 数量
  ctx.font = `800 30px ${UI_FONT}`;
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.fillText(`${String(item.count || 0).padStart(2, '0')} ${item.unit || '件作品'}`, CW / 2, 400);

  // 叠纸示意
  ctx.fillStyle = hexToRgba(accent, 0.22);
  roundRectPath(ctx, 110, 420, 200, 8, 4);
  ctx.fill();
  ctx.fillStyle = hexToRgba(accent, 0.15);
  roundRectPath(ctx, 90, 436, 240, 8, 4);
  ctx.fill();

  // 底部「进入 ›」胶囊
  roundRectPath(ctx, CW / 2 - 78, 464, 156, 52, 26);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 28px ${UI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('进入 ›', CW / 2, 491);
  ctx.textBaseline = 'alphabetic';

  finishCanvas(canvas, rand, { grain: 0.35, fibres: 0.4, vignette: 0.04 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.6 作品卡片（上半封面图 + 下半文字，420×534 = 1.86×2.36cm）
// 封面图是异步加载的：先画占位封面，图片到了再调 drawCover(img) 重画整张卡
export function makeWorkCardTexture(item, cat, anisotropy = 8) {
  const CW = 420;
  const CH = 534;
  const COVER_H = 236;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`work:${item.id}:${item.title}`));
  const C = config.colors;
  const accent = item.accent || cat.accent;
  const tex = toTexture(canvas, { srgb: true, anisotropy });

  function drawBadge() {
    roundRectPath(ctx, 16, 16, 112, 42, 12);
    ctx.fillStyle = 'rgba(26, 21, 18, 0.62)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 24px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`NO. ${item.no || '00'}`, 72, 38);
    ctx.textBaseline = 'alphabetic';
  }

  function paint(coverImg) {
    ctx.fillStyle = '#FBF7EF';
    ctx.fillRect(0, 0, CW, CH);

    // ── 封面区 ──
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CW, COVER_H);
    ctx.clip();
    ctx.fillStyle = hexToRgba(accent, 0.14);
    ctx.fillRect(0, 0, CW, COVER_H);
    if (coverImg && coverImg.width) {
      const s = Math.max(CW / coverImg.width, COVER_H / coverImg.height);
      const sw = CW / s;
      const sh = COVER_H / s;
      ctx.drawImage(coverImg, (coverImg.width - sw) / 2, (coverImg.height - sh) / 2, sw, sh, 0, 0, CW, COVER_H);
    } else {
      // 没有封面：斜条纹 + 大号淡序号
      ctx.strokeStyle = hexToRgba(accent, 0.13);
      ctx.lineWidth = 22;
      for (let x = -COVER_H; x < CW + COVER_H; x += 78) {
        ctx.beginPath();
        ctx.moveTo(x, COVER_H);
        ctx.lineTo(x + COVER_H, 0);
        ctx.stroke();
      }
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = accent;
      ctx.font = `800 190px ${WORD_FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(item.no || '00', CW - 14, COVER_H - 16);
      ctx.restore();
      ctx.fillStyle = hexToRgba(accent, 0.85);
      ctx.font = `800 24px ${UI_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(cat.en || 'WORK', 28, COVER_H - 26);
    }
    ctx.restore();
    drawBadge();

    // 色线
    ctx.fillStyle = accent;
    ctx.fillRect(0, COVER_H, CW, 5);

    // ── 文字区 ──
    let ty = COVER_H + 62;
    ctx.font = `700 42px ${CJK}`;
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const titleLines = wrapText(ctx, item.title || '', CW - 56).slice(0, 2);
    for (const line of titleLines) {
      ctx.fillText(fitText(ctx, line, CW - 56), 28, ty);
      ty += 46;
    }
    ty += 2;

    // 日期
    if (item.date) {
      drawLeft(ctx, item.date, 28, ty, { size: 24, weight: 800, family: UI_FONT, tracking: 1.5, color: accent, maxWidth: CW - 56 });
      ty += 36;
    }

    // 一句话简介（最多两行）
    if (item.summary) {
      ctx.font = `500 27px ${CJK}`;
      ctx.fillStyle = '#574e44';
      const sumLines = wrapText(ctx, item.summary, CW - 56).slice(0, 2);
      for (const line of sumLines) {
        ctx.fillText(fitText(ctx, line, CW - 56), 28, ty);
        ty += 34;
      }
    }

    // 标签（最多 2 个）
    const tags = item.tags || [];
    if (tags.length) {
      let tx = 28;
      const gy = CH - 56;
      ctx.font = `700 21px ${UI_FONT}`;
      for (const tag of tags.slice(0, 2)) {
        const tw = ctx.measureText(tag).width + 26;
        if (tx + tw > CW - 28 + 6) break;
        roundRectPath(ctx, tx, gy, tw, 36, 18);
        ctx.strokeStyle = hexToRgba(accent, 0.75);
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.textAlign = 'left';
        ctx.fillText(tag, tx + 13, gy + 25);
        tx += tw + 8;
      }
    }

    finishCanvas(canvas, rand, { grain: 0.32, fibres: 0.35, vignette: 0.04 });
  }

  paint(null);
  return {
    tex,
    canvas,
    drawCover(img) {
      paint(img);
      tex.needsUpdate = true;
    },
  };
}

// 4.6b 书（阅读板块的入口）：420×566 = 1.86×2.5cm，透明底剪影
// 不填封面图时用板块色 + 书名 + 作者排一本精装书；填了封面图则图片铺满、书名压在下方深色渐变条上
export function makeBookTexture(item, cat, anisotropy = 8) {
  const CW = 420;
  const CH = 566;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`book:${item.id}:${item.title}`));
  const accent = item.accent || cat.accent;
  const deep = shade(accent, -0.28);
  const cream = '#FFF8EC';
  const tex = toTexture(canvas, { srgb: true, anisotropy });
  const cx = 218;
  const stars = '★'.repeat(Math.max(0, Math.min(5, item.rating | 0))) + '☆'.repeat(5 - Math.max(0, Math.min(5, item.rating | 0)));

  function paint(coverImg) {
    ctx.clearRect(0, 0, CW, CH);
    const hasCover = !!(coverImg && coverImg.width);

    // 书页块（在封面后面，右侧和底边露出一圈）
    ctx.fillStyle = '#EFE5D0';
    roundRectPath(ctx, 30, 22, 374, 520, 14);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = 'rgba(110,88,60,0.28)';
    ctx.lineWidth = 1.6;
    for (let x = 392; x <= 400; x += 4) {
      ctx.beginPath();
      ctx.moveTo(x, 40);
      ctx.lineTo(x, 530);
      ctx.stroke();
    }
    for (let y = 532; y <= 540; y += 3.5) {
      ctx.beginPath();
      ctx.moveTo(48, y);
      ctx.lineTo(396, y);
      ctx.stroke();
    }
    ctx.restore();

    // 封面
    const cx0 = 14;
    const cy0 = 10;
    const cw = 376;
    const ch = 516;
    ctx.save();
    roundRectPath(ctx, cx0, cy0, cw, ch, 12);
    ctx.clip();
    if (hasCover) {
      const s = Math.max(cw / coverImg.width, ch / coverImg.height);
      const sw = cw / s;
      const sh = ch / s;
      ctx.drawImage(coverImg, (coverImg.width - sw) / 2, (coverImg.height - sh) / 2, sw, sh, cx0, cy0, cw, ch);
      const g = ctx.createLinearGradient(0, 210, 0, cy0 + ch);
      g.addColorStop(0, 'rgba(16,11,8,0)');
      g.addColorStop(0.45, 'rgba(16,11,8,0.58)');
      g.addColorStop(1, 'rgba(16,11,8,0.92)');
      ctx.fillStyle = g;
      ctx.fillRect(cx0, 210, cw, cy0 + ch - 210);
      // 书脊暗条
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect(cx0, cy0, 30, ch);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(cx0 + 30, cy0, 3, ch);
    } else {
      ctx.fillStyle = accent;
      ctx.fillRect(cx0, cy0, cw, ch);
      ctx.fillStyle = deep;
      ctx.fillRect(cx0, cy0, 34, ch);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(cx0 + 27, cy0, 3, ch);
      ctx.fillStyle = 'rgba(255,255,255,0.17)';
      ctx.fillRect(cx0 + 35, cy0, 3, ch);
      const rg = ctx.createRadialGradient(250, 150, 20, 250, 270, 370);
      rg.addColorStop(0, 'rgba(255,255,255,0.15)');
      rg.addColorStop(1, 'rgba(0,0,0,0.14)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx0 + 38, cy0, cw - 38, ch);
    }
    ctx.restore();

    const badgeText = `${(cat.en || 'READING').toUpperCase()} · NO.${item.no || '00'}`;

    if (hasCover) {
      // 左上角小徽标
      roundRectPath(ctx, 58, 36, 190, 38, 19);
      ctx.fillStyle = 'rgba(18,12,8,0.62)';
      ctx.fill();
      drawLine(ctx, badgeText, 153, 62, { size: 17, weight: 800, family: UI_FONT, tracking: 2.2, color: cream, maxWidth: 168 });

      // 书名（最多两行，白字压在渐变上）
      ctx.font = `700 44px ${CJK}`;
      const lines = wrapText(ctx, item.title || '未命名', 290).slice(0, 2);
      const bases = lines.length > 1 ? [444, 496] : [474];
      lines.forEach((ln, i) => drawLine(ctx, ln, cx, bases[i], { size: 44, weight: 700, family: CJK, tracking: 1.5, color: cream, maxWidth: 300 }));
      const authorLine = [item.creator, stars].filter(Boolean).join('  ');
      if (authorLine) {
        drawLine(ctx, authorLine, cx, bases[0] - 50, { size: 22, weight: 700, family: CJK, tracking: 1.5, color: 'rgba(255,248,236,0.9)', maxWidth: 290 });
      }
    } else {
      // 装饰边框
      ctx.save();
      ctx.strokeStyle = 'rgba(255,248,236,0.38)';
      ctx.lineWidth = 2.4;
      roundRectPath(ctx, 70, 70, 296, 396, 8);
      ctx.stroke();
      ctx.restore();

      drawLine(ctx, badgeText, cx, 108, { size: 17, weight: 800, family: UI_FONT, tracking: 2.4, color: 'rgba(255,248,236,0.74)', maxWidth: 270 });

      // 书名：大号中文，最多三行
      let size = 52;
      ctx.font = `700 ${size}px ${CJK}`;
      let lines = wrapText(ctx, item.title || '未命名', 268);
      if (lines.length > 3) {
        size = 42;
        ctx.font = `700 ${size}px ${CJK}`;
        lines = wrapText(ctx, item.title || '未命名', 280);
      }
      lines = lines.slice(0, 3);
      const lh = size + 14;
      const first = 250 - ((lines.length - 1) * lh) / 2 + size * 0.32;
      lines.forEach((ln, i) => drawLine(ctx, ln, cx, first + i * lh, { size, weight: 700, family: CJK, tracking: 2, color: cream, maxWidth: 280 }));

      // 分隔线 + 小菱形
      const divY = first + (lines.length - 1) * lh + 46;
      ctx.fillStyle = 'rgba(255,248,236,0.55)';
      ctx.fillRect(cx - 50, divY, 38, 3);
      ctx.fillRect(cx + 12, divY, 38, 3);
      ctx.save();
      ctx.translate(cx, divY + 1.5);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();

      // 作者
      if (item.creator) {
        drawLine(ctx, item.creator, cx, divY + 46, { size: 25, weight: 700, family: CJK, tracking: 2, color: 'rgba(255,248,236,0.88)', maxWidth: 260 });
      } else {
        drawLine(ctx, cat.label || '阅读', cx, divY + 44, { size: 20, weight: 800, family: UI_FONT, tracking: 5, color: 'rgba(255,248,236,0.72)', maxWidth: 240 });
      }

      // 底部丝带：一句话短评，没有就放评分
      const ribbonText = item.summary || (item.rating > 0 ? stars : '');
      if (ribbonText) {
        roundRectPath(ctx, 62, 452, 312, 54, 10);
        ctx.fillStyle = 'rgba(18,12,8,0.28)';
        ctx.fill();
        drawLine(ctx, ribbonText, cx, 487, {
          size: item.summary ? 23 : 26,
          weight: 700,
          family: item.summary ? CJK : UI_FONT,
          tracking: item.summary ? 1 : 3,
          color: cream,
          maxWidth: 280,
        });
      }
    }

    finishAlphaCanvas(canvas, rand, { grain: 0.35, fibres: 0.3 });
  }

  paint(null);
  return {
    tex,
    canvas,
    drawCover(img) {
      paint(img);
      tex.needsUpdate = true;
    },
  };
}

// 4.6c 录音磁带（观影板块的入口）：520×340 = 2.0×1.3cm，透明底剪影
export function makeTapeTexture(item, cat, anisotropy = 8) {
  const CW = 520;
  const CH = 340;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`tape:${item.id}:${item.title}`));
  const accent = item.accent || cat.accent;
  const shell = shade(mixHex(accent, '#15151a', 0.55), -0.1);
  const shellHi = shade(accent, 0.18);
  const ink = config.colors.ink;
  const soft = config.colors.paperSoft;
  const stars = '★'.repeat(Math.max(0, Math.min(5, item.rating | 0))) + '☆'.repeat(5 - Math.max(0, Math.min(5, item.rating | 0)));

  // 外壳
  roundRectPath(ctx, 18, 22, 484, 296, 26);
  ctx.fillStyle = shell;
  ctx.fill();
  roundRectPath(ctx, 25, 29, 470, 282, 21);
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 四角螺丝
  for (const [sx, sy] of [[44, 48], [476, 48], [44, 292], [476, 292]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 9, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sx - 5, sy - 5);
    ctx.lineTo(sx + 5, sy + 5);
    ctx.moveTo(sx + 5, sy - 5);
    ctx.lineTo(sx - 5, sy + 5);
    ctx.stroke();
  }

  // 标签贴纸
  roundRectPath(ctx, 50, 42, 420, 152, 7);
  ctx.fillStyle = '#FBF5E6';
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, 50, 42, 420, 152, 7);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(50, 42, 420, 10);
  ctx.restore();

  drawLeft(ctx, `${(cat.en || 'FILM').toUpperCase()} · NO.${item.no || '00'}`, 66, 84, { size: 18, weight: 800, family: UI_FONT, tracking: 2.2, color: accent, maxWidth: 280 });
  if (item.date || item.rating > 0) {
    const right = [item.date, item.rating > 0 ? stars : ''].filter(Boolean).join('  ');
    ctx.save();
    ctx.font = `800 17px ${UI_FONT}`;
    const tw = ctx.measureText(right).width;
    ctx.restore();
    drawLeft(ctx, right, 456 - tw, 84, { size: 17, weight: 800, family: UI_FONT, tracking: 0.6, color: soft, maxWidth: 240 });
  }

  // 片名：放在标签贴纸上，最多两行；两行时如果第二行只剩一两个字，先缩一号字试着挤进一行
  const title = item.title || '未命名';
  let titleSize = 46;
  ctx.font = `700 ${titleSize}px ${CJK}`;
  let lines = wrapText(ctx, title, 388);
  if (lines.length > 1) {
    ctx.font = `700 34px ${CJK}`;
    const one = wrapText(ctx, title, 388);
    if (one.length === 1 && [...title].length <= 14) {
      titleSize = 38;
      lines = [title];
    } else {
      ctx.font = `700 42px ${CJK}`;
      lines = wrapText(ctx, title, 388).slice(0, 2);
    }
  } else {
    lines = lines.slice(0, 1);
  }
  if (lines.length > 1) {
    lines.forEach((ln, i) => drawLeft(ctx, fitText(ctx, ln, 388), 66, 128 + i * 46, { size: 42, weight: 700, family: CJK, tracking: 1.5, color: ink, maxWidth: 388 }));
  } else {
    drawLeft(ctx, fitText(ctx, title, 388), 66, 154, { size: titleSize, weight: 700, family: CJK, tracking: 2, color: ink, maxWidth: 388 });
    if (item.summary) {
      ctx.save();
      ctx.font = `500 21px ${CJK}`;
      ctx.fillStyle = soft;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(fitText(ctx, item.summary, 388), 66, 184);
      ctx.restore();
    }
  }

  // 透明窗 + 两个转轴
  roundRectPath(ctx, 120, 208, 280, 60, 30);
  ctx.fillStyle = 'rgba(14,14,20,0.58)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // 两轴之间的磁带
  ctx.fillStyle = 'rgba(52,42,38,0.85)';
  roundRectPath(ctx, 200, 222, 120, 32, 10);
  ctx.fill();
  for (const rx of [190, 330]) {
    ctx.beginPath();
    ctx.arc(rx, 238, 25, 0, TAU);
    ctx.fillStyle = '#2c2622';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(rx, 238, 15, 0, TAU);
    ctx.fillStyle = '#FBF5E6';
    ctx.fill();
    ctx.strokeStyle = '#2c2622';
    ctx.lineWidth = 4;
    for (let k = 0; k < 3; k++) {
      const a = (k * TAU) / 3 + 0.3;
      ctx.beginPath();
      ctx.moveTo(rx, 238);
      ctx.lineTo(rx + Math.cos(a) * 13, 238 + Math.sin(a) * 13);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(rx, 238, 4.5, 0, TAU);
    ctx.fillStyle = '#2c2622';
    ctx.fill();
  }

  // 底部梯形（磁头开口）
  ctx.beginPath();
  ctx.moveTo(128, 318);
  ctx.lineTo(152, 280);
  ctx.lineTo(368, 280);
  ctx.lineTo(392, 318);
  ctx.closePath();
  ctx.fillStyle = shade(shell, 0.12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  for (const hx of [206, 314]) {
    ctx.beginPath();
    ctx.arc(hx, 300, 7, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();
  }
  roundRectPath(ctx, 238, 294, 44, 18, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fill();

  // 外壳上的小字与高光
  drawLeft(ctx, shellHi, 66, 270, { size: 16, weight: 800, family: UI_FONT, tracking: 3, color: shellHi, maxWidth: 60, alpha: 0.55 });
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 272);
  ctx.lineTo(100, 272);
  ctx.stroke();
  ctx.restore();

  finishAlphaCanvas(canvas, rand, { grain: 0.3, fibres: 0.25 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.6d 一杯酒（饮酒板块的入口）：380×480 = 1.72×2.2cm，透明底剪影
// 杯型：rocks 古典杯 / highball 高球杯 / martini 马天尼杯 / wine 葡萄酒杯；酒液颜色取 item.tint
export function makeGlassTexture(item, cat, anisotropy = 8) {
  const CW = 380;
  const CH = 480;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`glass:${item.id}:${item.title}`));
  const accent = item.accent || cat.accent;
  const ink = config.colors.ink;
  const tint = /^#[0-9a-f]{6}$/i.test(item.tint || '') ? item.tint : mixHex(accent, '#FFFFFF', 0.55);
  const glassFill = 'rgba(236,242,245,0.84)';
  const glassEdge = 'rgba(72,66,60,0.62)';
  const x = 190;
  const type = ['rocks', 'highball', 'martini', 'wine'].includes(item.glass) ? item.glass : 'rocks';
  const stars = '★'.repeat(Math.max(0, Math.min(5, item.rating | 0))) + '☆'.repeat(5 - Math.max(0, Math.min(5, item.rating | 0)));

  function liquidGradient(y0, y1) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, shade(tint, 0.22));
    g.addColorStop(0.5, tint);
    g.addColorStop(1, shade(tint, -0.2));
    return g;
  }
  function strokeGlass(build, lw = 4) {
    build();
    ctx.strokeStyle = glassEdge;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  function highlight(pts) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.restore();
  }
  function stemAndBase(topY, baseY, rx) {
    ctx.fillStyle = glassFill;
    ctx.fillRect(x - 4, topY, 8, baseY - topY);
    ctx.beginPath();
    ctx.ellipse(x, baseY, rx, 12, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = glassEdge;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x - 4, topY);
    ctx.lineTo(x - 4, baseY);
    ctx.moveTo(x + 4, topY);
    ctx.lineTo(x + 4, baseY);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, baseY, rx, 12, 0, 0, TAU);
    ctx.stroke();
  }

  if (type === 'highball') {
    const topY = 34;
    const botY = 372;
    const topHalf = 76;
    const botHalf = 58;
    const halfAt = (y) => topHalf + ((botHalf - topHalf) * (y - topY)) / (botY - topY);
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(x - topHalf, topY);
      ctx.lineTo(x - botHalf, botY - 14);
      ctx.quadraticCurveTo(x - botHalf, botY, x - botHalf + 14, botY);
      ctx.lineTo(x + botHalf - 14, botY);
      ctx.quadraticCurveTo(x + botHalf, botY, x + botHalf, botY - 14);
      ctx.lineTo(x + topHalf, topY);
      ctx.closePath();
    };
    shape();
    ctx.fillStyle = glassFill;
    ctx.fill();
    const liqY = 98;
    ctx.save();
    shape();
    ctx.clip();
    ctx.fillStyle = liquidGradient(liqY, botY);
    ctx.fillRect(x - 90, liqY, 180, botY - liqY);
    ctx.fillStyle = shade(tint, 0.4);
    ctx.beginPath();
    ctx.ellipse(x, liqY, halfAt(liqY) - 8, 9, 0, 0, TAU);
    ctx.fill();
    // 小气泡
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (const [bx, by, br] of [[168, 140, 4], [210, 172, 3], [176, 222, 3.5], [204, 272, 4], [162, 312, 3], [216, 332, 2.6]]) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    strokeGlass(shape);
    ctx.beginPath();
    ctx.ellipse(x, topY, topHalf, 11, 0, 0, TAU);
    ctx.fillStyle = 'rgba(244,248,250,0.86)';
    ctx.fill();
    ctx.strokeStyle = glassEdge;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    highlight([
      [x - topHalf + 18, topY + 26],
      [x - botHalf + 14, botY - 34],
    ]);
  } else if (type === 'rocks') {
    const topY = 150;
    const botY = 372;
    const topHalf = 96;
    const botHalf = 78;
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(x - topHalf, topY);
      ctx.lineTo(x - botHalf, botY - 18);
      ctx.quadraticCurveTo(x - botHalf, botY, x - botHalf + 18, botY);
      ctx.lineTo(x + botHalf - 18, botY);
      ctx.quadraticCurveTo(x + botHalf, botY, x + botHalf, botY - 18);
      ctx.lineTo(x + topHalf, topY);
      ctx.closePath();
    };
    shape();
    ctx.fillStyle = glassFill;
    ctx.fill();
    const liqY = 212;
    ctx.save();
    shape();
    ctx.clip();
    ctx.fillStyle = liquidGradient(liqY, botY);
    ctx.fillRect(x - 110, liqY, 220, botY - liqY);
    ctx.fillStyle = shade(tint, 0.42);
    ctx.beginPath();
    ctx.ellipse(x, liqY, 82, 11, 0, 0, TAU);
    ctx.fill();
    // 两块方冰
    for (const [ix, iy, sz, rot] of [[158, 246, 50, -0.18], [224, 280, 44, 0.22]]) {
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(rot);
      roundRectPath(ctx, -sz / 2, -sz / 2, sz, sz, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    strokeGlass(shape);
    ctx.beginPath();
    ctx.ellipse(x, topY, topHalf, 13, 0, 0, TAU);
    ctx.fillStyle = 'rgba(244,248,250,0.86)';
    ctx.fill();
    ctx.strokeStyle = glassEdge;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    highlight([
      [x - topHalf + 20, topY + 26],
      [x - botHalf + 16, botY - 34],
    ]);
  } else if (type === 'martini') {
    const topY = 62;
    const topHalf = 102;
    const apexY = 224;
    const bowl = () => {
      ctx.beginPath();
      ctx.moveTo(x - topHalf, topY);
      ctx.quadraticCurveTo(x - 34, apexY, x, apexY);
      ctx.quadraticCurveTo(x + 34, apexY, x + topHalf, topY);
      ctx.closePath();
    };
    stemAndBase(apexY - 4, 352, 62);
    bowl();
    ctx.fillStyle = glassFill;
    ctx.fill();
    const liqY = 100;
    const halfAt = (y) => topHalf * (1 - (y - topY) / (apexY - topY));
    ctx.save();
    bowl();
    ctx.clip();
    ctx.fillStyle = liquidGradient(liqY, apexY);
    ctx.fillRect(x - 120, liqY, 240, apexY - liqY);
    ctx.fillStyle = shade(tint, 0.42);
    ctx.beginPath();
    ctx.ellipse(x, liqY, halfAt(liqY) - 3, 10, 0, 0, TAU);
    ctx.fill();
    // 酒签 + 小樱桃
    ctx.strokeStyle = '#C9A24B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, liqY - 4);
    ctx.lineTo(x + 26, topY - 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, liqY + 16, 11, 0, TAU);
    ctx.fillStyle = '#B32636';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - 3.5, liqY + 12.5, 3, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();
    ctx.restore();
    strokeGlass(bowl);
    ctx.beginPath();
    ctx.ellipse(x, topY, topHalf, 12, 0, 0, TAU);
    ctx.fillStyle = 'rgba(244,248,250,0.86)';
    ctx.fill();
    ctx.strokeStyle = glassEdge;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    highlight([
      [x - topHalf + 16, topY + 16],
      [x - 46, 150],
    ]);
  } else {
    // wine：郁金香杯
    const topY = 58;
    const botY = 250;
    const bowl = () => {
      ctx.beginPath();
      ctx.moveTo(x - 64, topY);
      ctx.bezierCurveTo(x - 86, 128, x - 76, 192, x, botY);
      ctx.bezierCurveTo(x + 76, 192, x + 86, 128, x + 64, topY);
      ctx.closePath();
    };
    stemAndBase(botY - 6, 350, 56);
    bowl();
    ctx.fillStyle = glassFill;
    ctx.fill();
    const liqY = 126;
    ctx.save();
    bowl();
    ctx.clip();
    ctx.fillStyle = liquidGradient(liqY, botY);
    ctx.fillRect(x - 100, liqY, 200, botY - liqY);
    ctx.fillStyle = shade(tint, 0.42);
    ctx.beginPath();
    ctx.ellipse(x, liqY, 74, 10, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    strokeGlass(bowl);
    ctx.beginPath();
    ctx.ellipse(x, topY, 64, 10, 0, 0, TAU);
    ctx.fillStyle = 'rgba(244,248,250,0.86)';
    ctx.fill();
    ctx.strokeStyle = glassEdge;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    highlight([
      [x - 52, topY + 24],
      [x - 58, 132],
    ]);
  }

  // 杯垫纸签（印酒名 + 日期 / 评分）
  roundRectPath(ctx, 26, 388, 328, 84, 14);
  ctx.fillStyle = 'rgba(30,20,10,0.14)';
  ctx.fill();
  roundRectPath(ctx, 22, 382, 336, 86, 14);
  ctx.fillStyle = '#FBF7EF';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  const title = item.title || '未命名';
  ctx.font = `700 38px ${CJK}`;
  const lines = wrapText(ctx, title, 298).slice(0, 2);
  if (lines.length > 1) {
    lines.forEach((ln, i) => drawLine(ctx, fitText(ctx, ln, 296), x, 408 + i * 31, { size: 29, weight: 700, family: CJK, tracking: 1.2, color: ink, maxWidth: 296 }));
    const metaLine = [item.date, item.rating > 0 ? stars : ''].filter(Boolean).join('  ') || cat.label || '';
    drawLine(ctx, metaLine, x, 460, { size: 17, weight: 800, family: UI_FONT, tracking: 1.4, color: accent, maxWidth: 296 });
  } else {
    drawLine(ctx, fitText(ctx, title, 298), x, 422, { size: 38, weight: 700, family: CJK, tracking: 2, color: ink, maxWidth: 298 });
    const metaLine = [item.date, item.rating > 0 ? stars : ''].filter(Boolean).join('  ') || cat.label || '';
    drawLine(ctx, metaLine, x, 454, { size: 18, weight: 800, family: UI_FONT, tracking: 1.4, color: accent, maxWidth: 296 });
  }

  finishAlphaCanvas(canvas, rand, { grain: 0.32, fibres: 0.25 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// ── 生活板块的三种造型（透明底剪影）─────────────────────────
const MONTH_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTH_FULL = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

function parseLifeDate(s) {
  const t = String(s || '').trim();
  if (!t) return { y: 0, m: 0, d: 0 };
  let m = t.match(/(\d{4})\s*[.\-/年]\s*(\d{1,2})\s*[.\-/月]\s*(\d{1,2})/);
  if (m) return { y: +m[1], m: Math.min(12, +m[2]), d: Math.min(31, +m[3]) };
  m = t.match(/(\d{1,2})\s*[.\-/月]\s*(\d{1,2})/);
  if (m) return { y: 0, m: Math.min(12, +m[1]), d: Math.min(31, +m[2]) };
  m = t.match(/(\d{4})\s*[.\-/年]\s*(\d{1,2})/);
  if (m) return { y: +m[1], m: Math.min(12, +m[2]), d: 0 };
  m = t.match(/(\d{1,2})\s*月/);
  if (m) return { y: 0, m: Math.min(12, +m[1]), d: 0 };
  return { y: 0, m: 0, d: 0 };
}

// 4.6e 拍立得（生活入口之一）：420×500 = 1.9×2.26cm，透明底剪影
// 有照片就铺照片；没有照片按标题种子自动画一张简笔风景（日落 / 海边 / 夜晚三选一）
export function makePolaroidTexture(item, cat, anisotropy = 8) {
  const CW = 420;
  const CH = 500;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`polaroid:${item.id}:${item.title}`));
  const accent = item.accent || cat.accent;
  const ink = config.colors.ink;
  const soft = config.colors.paperSoft;
  const tex = toTexture(canvas, { srgb: true, anisotropy });
  const seed = seedFrom(`${item.id}:${item.title}`);
  const variant = seed % 3;
  const PX = 38;
  const PY = 42;
  const PW = 344;
  const PH = 300;

  function paintScene() {
    const g = ctx.createLinearGradient(0, PY, 0, PY + PH);
    if (variant === 0) {
      // 日落 + 层叠山丘
      g.addColorStop(0, '#f6d9b0');
      g.addColorStop(0.55, '#e9a878');
      g.addColorStop(1, '#c9725a');
      ctx.fillStyle = g;
      ctx.fillRect(PX, PY, PW, PH);
      ctx.beginPath();
      ctx.arc(PX + 235, PY + 105, 44, 0, TAU);
      ctx.fillStyle = '#fff1d2';
      ctx.fill();
      ctx.fillStyle = '#9a5b47';
      ctx.beginPath();
      ctx.moveTo(PX, PY + PH);
      ctx.quadraticCurveTo(PX + 80, PY + 190, PX + 180, PY + PH);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6f3e37';
      ctx.beginPath();
      ctx.moveTo(PX + 110, PY + PH);
      ctx.quadraticCurveTo(PX + 240, PY + 170, PX + PW, PY + PH);
      ctx.closePath();
      ctx.fill();
    } else if (variant === 1) {
      // 海边 + 太阳 + 小房子
      g.addColorStop(0, '#cfe6e8');
      g.addColorStop(0.6, '#f2d7b4');
      g.addColorStop(1, '#f6c89a');
      ctx.fillStyle = g;
      ctx.fillRect(PX, PY, PW, PH);
      ctx.beginPath();
      ctx.arc(PX + 86, PY + 86, 32, 0, TAU);
      ctx.fillStyle = '#fff4dc';
      ctx.fill();
      ctx.fillStyle = '#3f6f7a';
      ctx.fillRect(PX, PY + 170, PW, PH - 170);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      for (const [wx, wy, ww] of [[50, 196, 70], [170, 214, 96], [90, 246, 120]]) {
        ctx.fillRect(PX + wx, PY + wy, ww, 4);
      }
      ctx.fillStyle = '#f6efe2';
      ctx.fillRect(PX + 236, PY + 168, 64, 40);
      ctx.fillStyle = '#b5543a';
      ctx.beginPath();
      ctx.moveTo(PX + 228, PY + 170);
      ctx.lineTo(PX + 268, PY + 142);
      ctx.lineTo(PX + 308, PY + 170);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7a4a2b';
      ctx.fillRect(PX + 262, PY + 186, 14, 22);
    } else {
      // 夜晚 + 月亮 + 星星 + 屋顶
      g.addColorStop(0, '#26324d');
      g.addColorStop(0.7, '#3f5878');
      g.addColorStop(1, '#577089');
      ctx.fillStyle = g;
      ctx.fillRect(PX, PY, PW, PH);
      ctx.beginPath();
      ctx.arc(PX + 250, PY + 82, 34, 0, TAU);
      ctx.fillStyle = '#f7ecc8';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(PX + 264, PY + 72, 28, 0, TAU);
      ctx.fillStyle = '#2a3956';
      ctx.fill();
      ctx.fillStyle = 'rgba(255,244,214,0.85)';
      for (const [sx, sy, sr] of [[60, 56, 2.4], [118, 96, 1.8], [172, 48, 2.2], [318, 132, 2], [86, 148, 1.6], [206, 118, 1.8]]) {
        ctx.beginPath();
        ctx.arc(PX + sx, PY + sy, sr, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#1d2638';
      ctx.beginPath();
      ctx.moveTo(PX, PY + PH);
      ctx.lineTo(PX + 100, PY + 226);
      ctx.lineTo(PX + 210, PY + 250);
      ctx.lineTo(PX + 290, PY + 210);
      ctx.lineTo(PX + PW, PY + 244);
      ctx.lineTo(PX + PW, PY + PH);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f2c46b';
      ctx.fillRect(PX + 126, PY + 246, 14, 16);
      ctx.fillRect(PX + 232, PY + 252, 12, 14);
    }
    // 照片暗角
    const vg = ctx.createRadialGradient(PX + PW / 2, PY + PH / 2, PW * 0.3, PX + PW / 2, PY + PH / 2, PW * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = vg;
    ctx.fillRect(PX, PY, PW, PH);
  }

  function paint(photo) {
    ctx.clearRect(0, 0, CW, CH);
    // 相纸白边
    roundRectPath(ctx, 16, 20, 388, 464, 10);
    ctx.fillStyle = '#FCF9F2';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,45,30,0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 照片区
    ctx.save();
    ctx.beginPath();
    ctx.rect(PX, PY, PW, PH);
    ctx.clip();
    if (photo && photo.width) {
      const s = Math.max(PW / photo.width, PH / photo.height);
      const sw = PW / s;
      const sh = PH / s;
      ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, PX, PY, PW, PH);
    } else {
      paintScene();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(60,45,30,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(PX + 0.5, PY + 0.5, PW - 1, PH - 1);

    // 顶部纸胶带
    ctx.save();
    ctx.translate(CW / 2, 22);
    ctx.rotate(-0.07);
    roundRectPath(ctx, -68, -14, 136, 34, 4);
    ctx.fillStyle = hexToRgba(accent, 0.82);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4;
    for (let x = -46; x <= 42; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, -12);
      ctx.lineTo(x - 14, 18);
      ctx.stroke();
    }
    ctx.restore();

    // 标题（手写感：粗黑体，最多两行）
    const title = item.title || '未命名';
    ctx.font = `700 38px ${CJK}`;
    let lines = wrapText(ctx, title, 340);
    if (lines.length > 2) {
      ctx.font = `700 32px ${CJK}`;
      lines = wrapText(ctx, title, 348);
    }
    lines = lines.slice(0, 2);
    const first = lines.length > 1 ? 386 : 402;
    lines.forEach((ln, i) => drawLine(ctx, fitText(ctx, ln, 344), CW / 2, first + i * 42, { size: lines.length > 1 ? 36 : 40, weight: 700, family: CJK, tracking: 1.5, color: ink, maxWidth: 344 }));

    // 日期 · 地点
    const metaLine = [item.date, item.place].filter(Boolean).join(' · ');
    if (metaLine) {
      drawLine(ctx, metaLine, CW / 2, 462, { size: 21, weight: 700, family: UI_FONT, tracking: 1.2, color: soft, maxWidth: 340 });
    }
    finishAlphaCanvas(canvas, rand, { grain: 0.32, fibres: 0.25 });
  }

  paint(null);
  return {
    tex,
    canvas,
    drawCover(img) {
      paint(img);
      tex.needsUpdate = true;
    },
  };
}

// 4.6f 撕页日历（生活入口之一）：400×500 = 1.82×2.28cm，透明底剪影
export function makeCalendarTexture(item, cat, anisotropy = 8) {
  const CW = 400;
  const CH = 500;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`calendar:${item.id}:${item.title}`));
  const accent = item.accent || cat.accent;
  const cream = '#FFF8EC';
  const ink = config.colors.ink;
  const soft = config.colors.paperSoft;
  const D = parseLifeDate(item.date);

  // 纸页
  roundRectPath(ctx, 18, 22, 364, 460, 10);
  ctx.fillStyle = '#FBF6EC';
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,45,30,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // 顶部色带
  ctx.save();
  roundRectPath(ctx, 18, 22, 364, 460, 10);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(18, 22, 364, 88);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(18, 104, 364, 4);
  ctx.restore();

  // 装订孔（顶部一排打穿透明的小圆孔）
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(47 + i * 44, 38, 5.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // 色带文字：左年份 / 右月份
  drawLeft(ctx, D.y ? String(D.y) : cat.en || 'LIFE', 36, 90, { size: 26, weight: 800, family: UI_FONT, tracking: 3, color: cream, maxWidth: 150 });
  if (D.m) {
    ctx.save();
    ctx.fillStyle = cream;
    ctx.font = `800 24px ${UI_FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fitText(ctx, MONTH_FULL[D.m - 1], 190), 364, 88);
    ctx.restore();
  }

  const cx = CW / 2;
  const title = item.title || '未命名';
  let titleTop = 200;

  if (D.d) {
    // 大号日期数字
    drawWordmark(ctx, String(D.d), cx, 230, { width: 190, maxHeight: 150, color: ink, weight: 800, trackingRatio: 0.04 });
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 34, 318, 68, 5);
    titleTop = 368;
  } else if (D.m) {
    drawLine(ctx, `${D.m} 月`, cx, 250, { size: 96, weight: 800, family: CJK, color: ink, maxWidth: 280 });
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 34, 290, 68, 5);
    titleTop = 356;
  } else {
    titleTop = 230;
  }

  // 标题
  ctx.font = `700 36px ${CJK}`;
  let lines = wrapText(ctx, title, 300);
  if (lines.length > 2) {
    ctx.font = `700 30px ${CJK}`;
    lines = wrapText(ctx, title, 310);
  }
  lines = lines.slice(0, 2);
  lines.forEach((ln, i) => drawLine(ctx, fitText(ctx, ln, 308), cx, titleTop + i * 40, { size: lines.length > 1 ? 34 : 36, weight: 700, family: CJK, tracking: 1.2, color: ink, maxWidth: 310 }));

  // 底部小字：地点 · 日期（没有就放短句）
  const metaLine = [item.place, item.date].filter(Boolean).join(' · ') || item.summary || '';
  if (metaLine) {
    drawLine(ctx, metaLine, cx, 462, { size: 20, weight: 700, family: UI_FONT, tracking: 1, color: soft, maxWidth: 310 });
  }

  finishAlphaCanvas(canvas, rand, { grain: 0.3, fibres: 0.25 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.6g 票根（生活入口之一）：540×300 = 2.0×1.11cm，透明底剪影
export function makeTicketTexture(item, cat, anisotropy = 8) {
  const CW = 540;
  const CH = 300;
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`ticket:${item.id}:${item.title}`));
  const accent = item.accent || cat.accent;
  const cream = '#FFF8EC';
  const ink = config.colors.ink;
  const soft = config.colors.paperSoft;

  // 票面
  roundRectPath(ctx, 10, 16, 520, 268, 16);
  ctx.fillStyle = '#FBF5E8';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // 顶部淡色带
  ctx.save();
  roundRectPath(ctx, 10, 16, 520, 268, 16);
  ctx.clip();
  ctx.fillStyle = hexToRgba(accent, 0.1);
  ctx.fillRect(10, 16, 520, 36);
  ctx.restore();

  // 左侧半圆缺口 + 上下撕口（打穿透明）
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (const [nx, ny] of [[392, 16], [392, 284]]) {
    ctx.beginPath();
    ctx.arc(nx, ny, 13, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // 主券区
  roundRectPath(ctx, 30, 30, 128, 28, 14);
  ctx.fillStyle = accent;
  ctx.fill();
  drawLine(ctx, `${cat.en || 'LIFE'} · NO.${item.no || '00'}`, 94, 50, { size: 15, weight: 800, family: UI_FONT, tracking: 1.5, color: cream, maxWidth: 112 });

  const title = item.title || '未命名';
  ctx.font = `700 42px ${CJK}`;
  let lines = wrapText(ctx, title, 330);
  if (lines.length > 1) {
    ctx.font = `700 32px ${CJK}`;
    const one = wrapText(ctx, title, 330);
    if (one.length === 1 && [...title].length <= 14) {
      lines = one;
    } else {
      ctx.font = `700 40px ${CJK}`;
      lines = wrapText(ctx, title, 334).slice(0, 2);
    }
  }
  lines = lines.slice(0, 2);
  const tSize = lines.length > 1 ? 40 : [...title].length <= 14 ? 40 : 42;
  const bases = lines.length > 1 ? [118, 162] : [138];
  lines.forEach((ln, i) => drawLeft(ctx, fitText(ctx, ln, 334), 32, bases[i], { size: tSize, weight: 700, family: CJK, tracking: 1.2, color: ink, maxWidth: 334 }));

  // 日期 · 地点
  const metaLine = [item.date, item.place].filter(Boolean).join(' · ');
  if (metaLine) drawLeft(ctx, metaLine, 32, 204, { size: 20, weight: 800, family: UI_FONT, tracking: 1, color: accent, maxWidth: 330 });
  if (item.summary) {
    ctx.save();
    ctx.font = `500 20px ${CJK}`;
    ctx.fillStyle = soft;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fitText(ctx, item.summary, 330), 32, 238);
    ctx.restore();
  }

  // 撕线（虚线）
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.55);
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(392, 36);
  ctx.lineTo(392, 264);
  ctx.stroke();
  ctx.restore();

  // 副券：小印章 + 编号 + 日期
  ctx.save();
  ctx.translate(462, 112);
  ctx.rotate(-0.12);
  ctx.strokeStyle = hexToRgba(accent, 0.85);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  drawLine(ctx, 'LIFE', 0, 6, { size: 18, weight: 800, family: UI_FONT, tracking: 2.5, color: accent, maxWidth: 52 });
  ctx.restore();
  drawLine(ctx, `NO.${item.no || '00'}`, 462, 202, { size: 34, weight: 800, family: WORD_FONT, tracking: 1.5, color: accent, maxWidth: 112 });
  if (item.date) drawLine(ctx, item.date, 462, 232, { size: 15, weight: 800, family: UI_FONT, tracking: 0.6, color: soft, maxWidth: 110 });

  finishAlphaCanvas(canvas, rand, { grain: 0.3, fibres: 0.25 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// 4.7 操作小纸条（返回 / 添加 / 编辑 / 翻页），尺寸跟着版面走
export function makeTabTexture(item, cat, anisotropy = 8) {
  const CW = 560;
  const CH = Math.max(120, Math.round((CW * (item.h || 0.62)) / (item.w || 1.5)));
  const { canvas, ctx } = makeCanvas(CW, CH);
  const rand = mulberry32(seedFrom(`tab:${item.text}:${item.tone || ''}`));
  const accent = item.accent || cat.accent;
  const add = item.tone === 'add';
  const page = item.tone === 'page';

  ctx.fillStyle = add ? '#FBF6EC' : '#FCF9F2';
  ctx.fillRect(0, 0, CW, CH);

  const inset = 9;
  ctx.lineWidth = 6;
  ctx.strokeStyle = add ? accent : hexToRgba(accent, page ? 0.55 : 0.8);
  ctx.setLineDash(add ? [22, 14] : []);
  roundRectPath(ctx, inset + 3, inset + 3, CW - inset * 2 - 6, CH - inset * 2 - 6, Math.min(30, CH * 0.26));
  ctx.stroke();
  ctx.setLineDash([]);

  drawLine(ctx, item.text || '', CW / 2, CH / 2 + Math.min(18, CH * 0.09), {
    size: Math.min(52, CH * 0.3),
    weight: 800,
    family: UI_FONT,
    tracking: 3,
    color: add ? accent : config.colors.ink,
    maxWidth: CW - 64,
  });

  finishCanvas(canvas, rand, { grain: 0.25, fibres: 0.2, vignette: 0 });
  return toTexture(canvas, { srgb: true, anisotropy });
}

// ═════════════════════════════════════════════════════════════
//  汇总导出
// ═════════════════════════════════════════════════════════════

export function createPackTextures({ anisotropy = 8 } = {}) {
  const { height: H, lidHeight, wall } = config.dimensions;
  const panelH = lidHeight - wall;
  const cutY = H - lidHeight;
  const FULL_H = 1600;

  const frontFull = paintFace(mulberry32(101), false);
  const backFull = paintFace(mulberry32(202), true);
  const rightFull = paintSide(mulberry32(303), { body: config.copy.sideRight, lid: config.copy.sideRightLid });
  const leftFull = paintSide(mulberry32(404), { body: config.copy.sideLeft, lid: config.copy.sideLeftLid });
  const topFull = paintTop(mulberry32(505));
  const bottomFull = paintBottom(mulberry32(606));

  // 整幅版面 → 盒盖段（盖板）与盒身段，两段在切割线处无缝衔接
  const lidTopPx = ((H - cutY - panelH) / H) * FULL_H;
  const lidPx = (panelH / H) * FULL_H;
  const bodyTopPx = ((H - cutY) / H) * FULL_H;
  const bodyPx = FULL_H - bodyTopPx;

  const slice = (src, topPx, hPx) => {
    const { canvas, ctx } = makeCanvas(src.width, hPx);
    ctx.drawImage(src, 0, topPx, src.width, hPx, 0, 0, src.width, canvas.height);
    return canvas;
  };
  const tex = (c) => toTexture(c, { srgb: true, anisotropy });

  // 纸张颗粒：bump（灰度噪声）与 roughness（偏亮噪声）
  const paperBump = toTexture(wrapBlur(noiseTile(mulberry32(707), 256, 110), 256, 0.7), { srgb: false, anisotropy });
  const roughSrc = makeCanvas(256, 256);
  {
    const r = mulberry32(808);
    const img = roughSrc.ctx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 224 + (r() - 0.5) * 40;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    roughSrc.ctx.putImageData(img, 0, 0);
  }
  const paperRough = toTexture(wrapBlur(roughSrc.canvas, 256, 1.4), { srgb: false, anisotropy });

  const foil = paintFoil(999);
  const foilBump = toTexture(foil.bump, { srgb: false, anisotropy, repeat: 0.42 });
  const foilRough = toTexture(foil.rough, { srgb: false, anisotropy, repeat: 0.42 });

  // 纸筒贴图：4 个分类 + 占位
  const tubes = {};
  const cats = ['works', 'hobbies', 'life', 'guestbook'];
  cats.forEach((key, i) => {
    const cat = CATEGORIES[key];
    tubes[key] = {
      wrap: tex(paintTubeWrap(mulberry32(1300 + i * 7), { accent: cat.accent, label: `${cat.label} · ${cat.en}` })),
      top: tex(paintTubeTop(mulberry32(1400 + i * 7), cat.accent)),
    };
  });
  tubes.reserved = {
    wrap: tex(paintTubeWrap(mulberry32(1500), { accent: '#CFC4B4', label: '待开发 · TBD' })),
    top: tex(paintTubeTop(mulberry32(1600), '#B9AD9C')),
  };

  // 长卷背面 / 折卡背面的素纸
  const backCanvas = makeCanvas(384, 816);
  backCanvas.ctx.fillStyle = config.colors.paper;
  backCanvas.ctx.fillRect(0, 0, 384, 816);
  finishCanvas(backCanvas.canvas, mulberry32(1212), { grain: 0.45, fibres: 0.8, vignette: 0 });
  const spreadBack = tex(backCanvas.canvas);

  const pair = (src) => ({
    lid: tex(slice(src, lidTopPx, lidPx)),
    body: tex(slice(src, bodyTopPx, bodyPx)),
  });

  return {
    front: pair(frontFull),
    back: pair(backFull),
    right: pair(rightFull),
    left: pair(leftFull),
    top: tex(topFull),
    bottom: tex(bottomFull),
    paperBump,
    paperRough,
    foilBump,
    foilRough,
    tubes,
    spreadBack,
  };
}
