// ─────────────────────────────────────────────────────────────
//  doodlePad.js —— 便签上的签名 / 涂鸦画板
//   · 透明底 canvas；pointer 事件同时支持鼠标 / 触屏
//   · 4 个笔色、橡皮、撤销（最多 12 步）、清空
//   · 导出 PNG dataURL（透明底，直接存进便签的 doodle 字段）
// ─────────────────────────────────────────────────────────────
import { config } from './config.js';

// 纯绘制函数：给一串点画一条圆头平滑折线（空底，只用一行点画一个圆点）
export function drawStroke(ctx, pts, color, width, erase = false) {
  if (!pts || !pts.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 2) {
    ctx.lineTo(pts[1][0], pts[1][1]);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }
  ctx.stroke();
  ctx.restore();
}

export function createDoodlePad({ width = 560, height = 200, colors = config.guestbook.doodleColors } = {}) {
  const SCALE = 2;
  const PEN = 4.5;
  const ERASER = 20;

  const el = document.createElement('div');
  el.className = 'doodle';

  const tools = document.createElement('div');
  tools.className = 'doodle-tools';
  const swatches = document.createElement('div');
  swatches.className = 'doodle-colors';
  tools.appendChild(swatches);

  const right = document.createElement('div');
  right.className = 'doodle-actions';
  const eraserBtn = document.createElement('button');
  eraserBtn.type = 'button';
  eraserBtn.className = 'doodle-tool';
  eraserBtn.textContent = '橡皮';
  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'doodle-tool';
  undoBtn.textContent = '撤销';
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'doodle-tool';
  clearBtn.textContent = '清空';
  right.append(eraserBtn, undoBtn, clearBtn);
  tools.appendChild(right);

  const board = document.createElement('div');
  board.className = 'doodle-board';
  const canvas = document.createElement('canvas');
  canvas.className = 'doodle-canvas';
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  canvas.style.aspectRatio = `${width} / ${height}`;
  canvas.setAttribute('aria-label', '签名 / 涂鸦画板');
  board.appendChild(canvas);

  el.append(tools, board);

  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);

  let color = colors[0].color;
  let erasing = false;
  let drawing = false;
  let hasInk = false;
  let activeId = null;
  let strokePts = [];
  const history = []; // { data: ImageData, hasInk }

  // ── 颜色 / 工具按钮 ─────────────────────────────────────────
  const dots = [];
  const syncDots = () => {
    dots.forEach((d) => d.classList.toggle('is-on', !erasing && d.dataset.color === color));
    eraserBtn.classList.toggle('is-on', erasing);
  };
  for (const c of colors) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'doodle-color';
    d.dataset.color = c.color;
    d.style.background = c.color;
    d.title = c.name;
    d.setAttribute('aria-label', `笔色：${c.name}`);
    d.addEventListener('click', () => {
      color = c.color;
      erasing = false;
      syncDots();
    });
    dots.push(d);
    swatches.appendChild(d);
  }
  eraserBtn.addEventListener('click', () => {
    erasing = !erasing;
    syncDots();
  });
  clearBtn.addEventListener('click', () => {
    pushHistory();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    hasInk = false;
    syncButtons();
  });
  undoBtn.addEventListener('click', () => {
    const prev = history.pop();
    if (!prev) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(prev.data, 0, 0);
    ctx.restore();
    hasInk = prev.hasInk;
    syncButtons();
  });
  syncDots();

  function syncButtons() {
    undoBtn.disabled = history.length === 0;
  }
  syncButtons();

  function snapshot() {
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }
  function pushHistory() {
    history.push({ data: snapshot(), hasInk });
    if (history.length > 12) history.shift();
    syncButtons();
  }

  const currentWidth = () => (erasing ? ERASER : PEN);

  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / Math.max(1, r.width)) * width, ((e.clientY - r.top) / Math.max(1, r.height)) * height];
  }

  function onDown(e) {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    pushHistory();
    drawing = true;
    activeId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* 某些环境不支持 capture */
    }
    strokePts = [pos(e)];
    drawStroke(ctx, strokePts, color, currentWidth(), erasing);
    hasInk = true;
  }
  function onMove(e) {
    if (!drawing || e.pointerId !== activeId) return;
    e.preventDefault();
    const p = pos(e);
    const last = strokePts[strokePts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.8) return;
    strokePts.push(p);
    const n = strokePts.length;
    if (n === 2) {
      drawStroke(ctx, [strokePts[0], strokePts[1]], color, currentWidth(), erasing);
    } else {
      // 中点到中点的二次曲线，笔迹更顺
      const a = strokePts[n - 3];
      const b = strokePts[n - 2];
      const c = strokePts[n - 1];
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = currentWidth();
      ctx.strokeStyle = color;
      ctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
      ctx.beginPath();
      ctx.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      ctx.quadraticCurveTo(b[0], b[1], (b[0] + c[0]) / 2, (b[1] + c[1]) / 2);
      ctx.stroke();
      ctx.restore();
    }
  }
  function onUp(e) {
    if (e.pointerId !== activeId) return;
    drawing = false;
    activeId = null;
    strokePts = [];
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  function clear() {
    history.length = 0;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    hasInk = false;
    syncButtons();
  }

  // 调试 / 测试用：直接喂一串点画一笔
  function stroke(points, opts = {}) {
    if (!Array.isArray(points) || !points.length) return;
    pushHistory();
    drawStroke(ctx, points, opts.color || color, opts.erase ? ERASER : PEN, !!opts.erase);
    hasInk = true;
  }

  function destroy() {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
  }

  return {
    el,
    canvas,
    isEmpty: () => !hasInk,
    toDataURL: () => canvas.toDataURL('image/png'),
    clear,
    stroke,
    destroy,
  };
}
