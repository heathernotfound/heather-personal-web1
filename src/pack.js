// ─────────────────────────────────────────────────────────────
//  pack.js —— 组装烟盒：盒身 / 中空盒盖 / 内衬框 / 锡纸 / 20 个卷起来的纸筒
//  坐标系：x 向右，y 向上（盒底 y = 0，盒顶 y = H），z 向前（正面 +z）
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { config } from './config.js';
import { assignTubes } from './content.js';

const TAU = Math.PI * 2;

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

export function buildPack(tex) {
  const { width: W, height: H, depth: D, radius: R, lidHeight, wall: t, hingeGap: GAP } = config.dimensions;
  const cutY = H - lidHeight; // 6.6
  const panelH = lidHeight - t; // 盒盖侧板高度（顶板占掉 wall）
  const C = config.colors;

  const root = new THREE.Group();
  root.name = 'heather-pack';

  // ── 材质 ────────────────────────────────────────────────────
  const printed = (map) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.82,
      roughnessMap: tex.paperRough,
      metalness: 0,
      bumpMap: tex.paperBump,
      bumpScale: 0.35,
      envMapIntensity: 0.55,
    });
  const redMat = new THREE.MeshStandardMaterial({
    color: C.red,
    roughness: 0.82,
    roughnessMap: tex.paperRough,
    metalness: 0,
    bumpMap: tex.paperBump,
    bumpScale: 0.35,
    envMapIntensity: 0.55,
  });
  const cardMat = new THREE.MeshStandardMaterial({
    color: C.cardboard,
    roughness: 0.94,
    metalness: 0,
    bumpMap: tex.paperBump,
    bumpScale: 0.25,
    envMapIntensity: 0.4,
  });
  // 切口断面：比内衬纸板略深一点，合上时形成一条细细的阴影线而不是晃眼的白边
  const cutMat = new THREE.MeshStandardMaterial({
    color: 0xd3c6b2,
    roughness: 0.95,
    metalness: 0,
    bumpMap: tex.paperBump,
    bumpScale: 0.25,
    envMapIntensity: 0.35,
  });

  // ── 盒身 ────────────────────────────────────────────────────
  // 材质顺序：+x 右 / -x 左 / +y 顶(切口断面) / -y 底 / +z 正面 / -z 背面
  const body = new THREE.Mesh(new RoundedBoxGeometry(W, cutY, D, 3, R), [
    printed(tex.right.body),
    printed(tex.left.body),
    cutMat,
    printed(tex.bottom),
    printed(tex.front.body),
    printed(tex.back.body),
  ]);
  body.name = 'body';
  body.position.y = cutY / 2;
  root.add(body);

  // ── 盒盖：中空倒扣托盘，转轴在背面顶部棱上 ──────────────────
  // 局部坐标：x 居中，y 0..lidHeight，z 0..D（0 = 背面，D = 正面）
  const lidPivot = new THREE.Group();
  lidPivot.name = 'lidPivot';
  lidPivot.position.set(0, cutY + GAP, -D / 2);
  root.add(lidPivot);

  const addPanel = (w, h, d, mats, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
    m.position.set(x, y, z);
    lidPivot.add(m);
    return m;
  };

  // 前板：外表面贴正面版面，左右棱边红色，底缘是切口断面，内表面是纸板内衬
  addPanel(W, panelH, t, [redMat, redMat, cutMat, cutMat, printed(tex.front.lid), cardMat], 0, panelH / 2, D - t / 2);
  // 后板
  addPanel(W, panelH, t, [redMat, redMat, cutMat, cutMat, cardMat, printed(tex.back.lid)], 0, panelH / 2, t / 2);
  // 右侧板（夹在前板与后板之间，避免共面闪烁）
  addPanel(t, panelH, D - 2 * t, [printed(tex.right.lid), cardMat, cutMat, cutMat, redMat, redMat], W / 2 - t / 2, panelH / 2, D / 2);
  // 左侧板
  addPanel(t, panelH, D - 2 * t, [cardMat, printed(tex.left.lid), cutMat, cutMat, redMat, redMat], -(W / 2 - t / 2), panelH / 2, D / 2);

  // 顶板：外表面贴顶面版面，边缘微圆角，内表面纸板
  const topPanel = new THREE.Mesh(new RoundedBoxGeometry(W, t, D, 2, 0.03), [
    redMat,
    redMat,
    printed(tex.top),
    cardMat,
    redMat,
    redMat,
  ]);
  topPanel.position.set(0, lidHeight - t / 2, D / 2);
  lidPivot.add(topPanel);

  // ── 内部：内衬框 + 锡纸 + 香烟（同一个 bundle 组，整体升降）──
  const bundle = new THREE.Group();
  bundle.name = 'bundle';
  root.add(bundle);

  // 内衬框：圆角矩形的薄壁纸框，前壁中央是弧形拇指缺口
  const collarMat = new THREE.MeshStandardMaterial({
    color: C.collar,
    roughness: 0.92,
    metalness: 0,
    bumpMap: tex.paperBump,
    bumpScale: 0.2,
    envMapIntensity: 0.4,
  });
  const CW = 5.34;
  const CD = 2.12;
  const CH = 1.0;
  const CT = 0.04;
  const collarBase = cutY - 0.65;
  const notchHalf = 1.95;
  const notchDepth = 0.42;
  {
    const s = new THREE.Shape();
    s.moveTo(-CW / 2, 0);
    s.lineTo(CW / 2, 0);
    s.lineTo(CW / 2, CH);
    s.lineTo(notchHalf, CH);
    s.bezierCurveTo(1.15, CH, 0.9, CH - notchDepth, 0, CH - notchDepth);
    s.bezierCurveTo(-0.9, CH - notchDepth, -1.15, CH, -notchHalf, CH);
    s.lineTo(-CW / 2, CH);
    s.closePath();
    const front = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: CT, bevelEnabled: false, curveSegments: 24 }), collarMat);
    front.position.set(0, collarBase, CD / 2 - CT);
    bundle.add(front);

    const back = new THREE.Mesh(new THREE.BoxGeometry(CW, CH, CT), collarMat);
    back.position.set(0, collarBase + CH / 2, -CD / 2 + CT / 2);
    bundle.add(back);

    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(CT, CH, CD - 2 * CT), collarMat);
      side.position.set(sx * (CW / 2 - CT / 2), collarBase + CH / 2, 0);
      bundle.add(side);
    }
  }

  // 锡纸：四面开口金属薄壳，顶缘参差（像被撕开）
  // 锡纸：金属度不拉满（0.6），让漫反射把银色提亮，同时保留高光和褶皱
  const foilMat = new THREE.MeshStandardMaterial({
    color: C.foil,
    metalness: 0.62,
    roughness: 0.27,
    roughnessMap: tex.foilRough,
    bumpMap: tex.foilBump,
    bumpScale: 0.06,
    side: THREE.DoubleSide,
    envMapIntensity: 1.6,
  });
  const FW = 5.22;
  const FD = 2.0;
  const foilBase = cutY - 0.5;

  const jaggedWall = (width, height, amp, seed) => {
    const rand = mulberry32(seed);
    const seg = 18;
    const s = new THREE.Shape();
    s.moveTo(-width / 2, 0);
    s.lineTo(width / 2, 0);
    const pts = [];
    for (let i = 0; i <= seg; i++) {
      const u = i / seg;
      const x = width / 2 - u * width;
      const env = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.08)); // 两侧角略低
      const y = height - amp * (1 - env * 0.55) + (rand() - 0.5) * 2 * amp + Math.sin(u * 9 + seed) * amp * 0.5;
      pts.push([x, Math.max(0.12, y)]);
    }
    for (const [x, y] of pts) s.lineTo(x, y);
    s.closePath();
    return new THREE.ShapeGeometry(s, 4);
  };
  const addFoil = (geo, x, y, z, ry) => {
    const m = new THREE.Mesh(geo, foilMat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    bundle.add(m);
    return m;
  };
  addFoil(jaggedWall(FW, 0.84, 0.075, 11), 0, foilBase, FD / 2, 0); // 前
  addFoil(jaggedWall(FW, 1.02, 0.085, 23), 0, foilBase, -FD / 2, Math.PI); // 后
  addFoil(jaggedWall(FD, 0.94, 0.08, 37), FW / 2, foilBase, 0, Math.PI / 2); // 右
  addFoil(jaggedWall(FD, 0.94, 0.08, 51), -FW / 2, foilBase, 0, -Math.PI / 2); // 左

  // 纸筒间隙的挡板，避免从上往下看穿到盒底
  const blocker = new THREE.Mesh(
    new THREE.BoxGeometry(FW - 0.08, 0.9, FD - 0.08),
    new THREE.MeshStandardMaterial({ color: 0x8d8579, roughness: 0.9, metalness: 0.25 })
  );
  blocker.position.set(0, cutY + 0.14 - 0.45, 0);
  bundle.add(blocker);

  // 纸筒：20 个，7 + 6 + 7 三排错位；外皮卷着纸条，顶面是螺旋卷层
  // 前排 4 个是「作品 / 爱好 / 生活 / 留言板」，其余是占位纸筒（见 content.js）
  const R_TUBE = 0.375;
  const TUBE_LEN = config.spread.width; // 纸筒长度 = 展开后纸幅的宽度
  const topBase = cutY + 1.15;
  const rand = mulberry32(2026);

  const wrapGeo = new THREE.CylinderGeometry(R_TUBE, R_TUBE, TUBE_LEN, 28, 1, true);
  const capGeo = new THREE.CircleGeometry(R_TUBE - 0.002, 28);

  const matCache = new Map();
  const tubeMaterials = (content) => {
    const key = content.category;
    if (!matCache.has(key)) {
      const set = tex.tubes[key] || tex.tubes.reserved;
      matCache.set(key, {
        wrap: new THREE.MeshStandardMaterial({
          map: set.wrap,
          roughness: 0.88,
          metalness: 0,
          bumpMap: tex.paperBump,
          bumpScale: 0.22,
          envMapIntensity: 0.45,
        }),
        top: new THREE.MeshStandardMaterial({ map: set.top, roughness: 0.88, metalness: 0, envMapIntensity: 0.4 }),
      });
    }
    return matCache.get(key);
  };

  const tubes = [];
  for (const slot of assignTubes()) {
    const content = slot.content;
    const mats = tubeMaterials(content);
    const topY = topBase + (rand() - 0.5) * 0.06;

    const g = new THREE.Group();
    g.name = `tube:${content.id}`;
    // 组原点在纸筒中心：抽筒动画直接用它的世界位姿
    g.position.set(slot.x, topY - TUBE_LEN / 2, slot.z + (rand() - 0.5) * 0.015);
    g.rotation.y = rand() * TAU;

    const wrap = new THREE.Mesh(wrapGeo, mats.wrap);
    wrap.rotation.y = rand() * TAU; // 让相邻纸筒的色带文字错开
    g.add(wrap);

    const cap = new THREE.Mesh(capGeo, mats.top);
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = TUBE_LEN / 2 + 0.001;
    g.add(cap);

    for (const m of [wrap, cap]) {
      m.userData.tubeIndex = slot.index;
      m.userData.contentId = content.id;
    }
    bundle.add(g);
    tubes.push({ index: slot.index, content, filled: slot.filled, group: g, meshes: [wrap, cap], baseY: g.position.y, lift: 0 });
  }

  // 阴影
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.userData.packPart = true;
    }
  });
  blocker.castShadow = false;
  blocker.userData.packPart = false; // 挡板在盒内深处，不参与点击

  const hitMeshes = [];
  root.traverse((o) => {
    if (o.isMesh && o.userData.packPart) hitMeshes.push(o);
  });

  return { root, body, lidPivot, bundle, hitMeshes, tubes };
}
