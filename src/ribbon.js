// ─────────────────────────────────────────────────────────────
//  ribbon.js —— 卷轴几何的纯数学部分（不依赖 DOM / three，可在 Node 里单测）
//
//  纸幅在局部坐标里竖直放置：x ∈ [-W/2, W/2] 是宽度，s ∈ [0, L] 沿长度从顶到底。
//  u = 0：整条纸幅卷成半径 r0、长 W 的横放圆筒（卷心在 (0, L/2, r0)，轴沿 x）。
//  u = 1：完全摊平在 z = 0 的竖直平面上，y 从 L/2（顶）到 -L/2（底）。
//  展开时：顶部先摊平，纸卷留在已展开部分的下沿并逐渐变细，直到在底边消失。
// ─────────────────────────────────────────────────────────────

export function createRibbonLayout({ width, length, segments, rollRadius }) {
  // 纸厚：把长 L 的纸条卷成实心圆筒（半径 r0）时每层占的厚度
  const thickness = (Math.PI * rollRadius * rollRadius) / length;
  return { width, length, segments, rollRadius, thickness };
}

/**
 * 把展开进度 u 对应的顶点位置写进 positions（Float32Array，长度 (segments+1)*2*3）。
 * 顶点顺序：第 i 个采样点依次是 [左, 右] 两个顶点。
 */
export function updateRibbonPositions(positions, u, layout) {
  const { width, length: L, segments, rollRadius: r0, thickness: h } = layout;
  const halfW = width / 2;
  const uu = Math.max(0, Math.min(1, u));
  const flat = uu * L; // 已摊平的长度 ℓ
  const rem = L - flat; // 还卷着的长度
  // 纸卷当前外半径（面积守恒：π r² / h = 还卷着的长度 → r = sqrt(h·rem/π)；u=0 时正好等于 r0）
  const rCur = Math.sqrt(Math.max((h * rem) / Math.PI, 0));
  const yC = L / 2 - flat; // 卷心 y（= 已摊平部分的底边）
  const ds = L / segments;
  const SUB = 4; // 卷曲段积分细分

  let phi = -Math.PI / 2; // 从切线点（卷筒正下方、z = 0）开始
  let sPrev = 0; // 已积分到的弧长 s（仅卷曲段使用）

  for (let i = 0; i <= segments; i++) {
    const s = i * ds;
    let y;
    let z;
    if (s <= flat) {
      y = L / 2 - s;
      z = 0;
    } else {
      // 从 max(sPrev, flat) 积分到 s，累加卷曲角
      const from = Math.max(sPrev, flat);
      const step = (s - from) / SUB;
      for (let k = 0; k < SUB; k++) {
        const sMid = from + step * (k + 0.5) - flat; // 相对卷曲起点的弧长
        const rMid = Math.sqrt(Math.max(rCur * rCur - (h * sMid) / Math.PI, 1e-6));
        phi -= step / rMid;
      }
      const sp = s - flat;
      const r = Math.sqrt(Math.max(rCur * rCur - (h * sp) / Math.PI, 0));
      y = yC + r * Math.cos(phi);
      z = rCur + r * Math.sin(phi);
      sPrev = s;
    }
    const o = i * 6;
    positions[o] = -halfW;
    positions[o + 1] = y;
    positions[o + 2] = z;
    positions[o + 3] = halfW;
    positions[o + 4] = y;
    positions[o + 5] = z;
  }
}

/** 纸卷圆心（局部坐标）：u=0 时就是圆筒轴心 */
export function rollCenter(u, layout) {
  const { length: L, rollRadius: r0, thickness: h } = layout;
  const flat = Math.max(0, Math.min(1, u)) * L;
  const rem = L - flat;
  const rCur = Math.sqrt(Math.max((h * rem) / Math.PI, 0));
  return { y: L / 2 - flat, z: rCur, r: rCur };
}
