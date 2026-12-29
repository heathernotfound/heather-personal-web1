// ─────────────────────────────────────────────────────────────
//  spread.js —— 纸筒展开后的“立体书长卷”
//   · 卷轴：一条 6.8 × 14.4 的纸幅，按展开进度 u 从横放圆筒摊平成竖幅
//   · 折卡：上沿铰接在纸面上的翻板，弹起后朝观众翘起并投下阴影
//   · 版面：由 content.js 的 blocks 生成（标题剪纸 / 卡片 / 纸签 / 留言板）
//  SpreadManager 管理挂轴舞台、共享卷轴、按内容懒构建并缓存
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { config } from './config.js';
import { CATEGORIES } from './content.js';
import { createRibbonLayout, updateRibbonPositions } from './ribbon.js';
import {
  makeStripTexture,
  makeCutoutTexture,
  makeCardTexture,
  makeSlipTexture,
  makeFolderTexture,
  makeWorkCardTexture,
  makeBookTexture,
  makeTapeTexture,
  makeGlassTexture,
  makePolaroidTexture,
  makeCalendarTexture,
  makeTicketTexture,
  makeStickyTexture,
  makeTabTexture,
} from './textures.js';
import { loadImage } from './works.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const deg = (d) => (d * Math.PI) / 180;
const popEase = (x, c1) => {
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

function hashStr(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// 竖直方向的版面刻度（单位 cm，从纸幅顶端 s = 0 往下量）
const LAY = {
  heroS: 1.06,
  heroH: 1.66,
  subtitleS: 3.34,
  guide1: 3.7,
  cap1S: 3.96,
  cardsS: 4.3,
  cardW: 1.95,
  cardH: 3.25,
  cardGap: 0.13,
  guide2: 7.9,
  cap2S: 3.96, // rows / notes 的板块标题与 cap1 同高（这类内容没有 cards 板块）
  rowsS: 4.3,
  rowStep: 1.3,
  rowW: 5.6,
  rowH: 1.12,
  guideRows: 8.42,
  noteStep: 1.4,
  noteW: 5.4,
  noteH: 1.02,
  formS: 11.7,
  formH: 0.9,
  formW: 5.4,
  ornamentS: 10.45, // 下半张纸上的装饰水印
  ornamentRowsS: 10.6,
  ornamentNoticeS: 9.3,

  // ── 作品页（两层面板：版块折页 / 作品卡片 3 列 × 2 行）──
  heroS2: 0.98,
  heroH2: 1.32,
  heroW2: 4.6,
  subtitleS2: 2.7,
  guide1_2: 2.95,
  foldersS: 3.3,
  folderW: 1.9,
  folderH: 2.56,
  folderRowGap: 0.18,
  worksS: 3.4,
  workW: 1.86,
  workH: 2.36,
  workRowGap: 0.19,
  gridStepX: 2.0,
  tabsS: 8.78,
  tabH: 0.62,
  pageRowS: 9.64,
  pageInfoS: 10.04,
  ornamentCompactS: 10.55,
  ornamentPageS: 11.35,
  ornamentFormS: 9.45,

  // ── 爱好 / 生活的条目（3 列 × 2 行，尺寸随造型变）──
  //  book / tape / glass：爱好；polaroid / calendar / ticket：生活
  entries: {
    book: { w: 1.86, h: 2.5, stepX: 2.0 },
    tape: { w: 2.0, h: 1.3, stepX: 2.12 },
    glass: { w: 1.72, h: 2.2, stepX: 2.0 },
    polaroid: { w: 1.9, h: 2.26, stepX: 2.02 },
    calendar: { w: 1.82, h: 2.28, stepX: 2.0 },
    ticket: { w: 2.0, h: 1.11, stepX: 2.1 },
    default: { w: 1.86, h: 2.36, stepX: 2.0 },
  },

  // ── 留言板的立体便签：2 列 × 2 行 ──
  sticky: { w: 2.3, h: 2.3, stepX: 2.52, rowGap: 0.3, startS: 3.4 },
};

const INDEX_LABEL = { works: '01', hobbies: '02', life: '03', guestbook: '04' };

// ── 把一条内容排到纸幅上 ─────────────────────────────────────
export function planSpread(content, notes = []) {
  const L = config.spread.length;
  const cat = CATEGORIES[content.category] || CATEGORIES.reserved;
  const accent = content.accent || cat.accent;
  const isReserved = content.category === 'reserved';
  const blockList = content.blocks || [];
  const hasGrid = blockList.some((b) => b.type === 'folders' || b.type === 'works' || b.type === 'entries' || b.type === 'sticky');

  const heroS = hasGrid ? LAY.heroS2 : LAY.heroS;
  const heroH = hasGrid ? LAY.heroH2 : LAY.heroH;
  const heroW = hasGrid ? LAY.heroW2 : 5.2;

  const plan = {
    items: [],
    slots: [],
    guides: [],
    sections: [],
    form: null,
    hasNotes: false,
    subtitleS: hasGrid ? LAY.subtitleS2 : LAY.subtitleS,
    notesCenterS: (LAY.rowsS + LAY.formS - 0.35) / 2,
    indexLabel: content.indexLabel || INDEX_LABEL[content.id] || 'TBD',
  };

  let order = 0;
  const add = (o) => {
    const it = { dur: 0.42, rotZ: 0, ...o };
    // 错峰：越靠下的折卡越晚弹起
    it.start = Math.min(0.56, 0.04 + 0.48 * (it.s / L) + 0.025 * (order % 3));
    order++;
    plan.items.push(it);
    return it;
  };

  // 1) 镂空标题：两层剪纸（后层分类色 + 前层墨色）
  add({ kind: 'cutout', layer: 'shadow', cjk: content.title, en: content.en, sub: '', color: accent, x: 0.06, s: heroS + 0.1, w: heroW, h: heroH, angle: deg(30), rotZ: -0.02 });
  add({ kind: 'cutout', layer: 'main', cjk: content.title, en: content.en, sub: '', color: config.colors.ink, x: 0, s: heroS, w: heroW, h: heroH, angle: deg(45) });

  plan.guides.push(hasGrid ? LAY.guide1_2 : LAY.guide1);
  const hasSlipBlock = blockList.some((b) => ['rows', 'notes', 'notice'].includes(b.type));

  // 2) 内容积木
  for (const block of blockList) {
    if (block.type === 'cards') {
      const its = (block.items || []).slice(0, 3);
      if (!its.length) continue;
      if (block.caption) plan.sections.push({ s: LAY.cap1S, text: block.caption });
      const n = its.length;
      const step = LAY.cardW + LAY.cardGap;
      const xs = n === 3 ? [-step, 0, step] : n === 2 ? [-step / 2, step / 2] : [0];
      const angles = [deg(54), deg(46), deg(54)];
      its.forEach((it, i) => {
        add({ kind: 'card', item: it, cat, accent, x: xs[i], s: LAY.cardsS, w: LAY.cardW, h: LAY.cardH, angle: n === 2 ? deg(50) : angles[i], rotZ: -0.03 * (i - (n - 1) / 2) });
        plan.slots.push({ s: LAY.cardsS, x: xs[i], w: LAY.cardW, h: LAY.cardH });
      });
      plan.guides.push(LAY.guide2);
    } else if (block.type === 'rows') {
      const its = (block.items || []).slice(0, 3);
      if (!its.length) continue;
      if (block.caption) plan.sections.push({ s: LAY.cap2S, text: block.caption });
      its.forEach((it, i) => {
        const s = LAY.rowsS + i * LAY.rowStep;
        add({ kind: 'slip', slipKind: 'row', item: { kind: 'row', ...it }, cat, accent, x: 0, s, w: LAY.rowW, h: LAY.rowH, angle: deg(48) });
        plan.slots.push({ s, x: 0, w: LAY.rowW, h: LAY.rowH });
      });
      plan.guides.push(LAY.guideRows);
    } else if (block.type === 'notes') {
      if (block.caption) plan.sections.push({ s: LAY.cap2S, text: block.caption });
      const list = (notes || []).slice(0, config.guestbook.visible);
      plan.hasNotes = list.length > 0;
      list.forEach((nt, i) => {
        const s = LAY.rowsS + i * LAY.noteStep;
        add({ kind: 'slip', slipKind: 'note', item: { kind: 'note', ...nt }, cat, accent, x: 0, s, w: LAY.noteW, h: LAY.noteH, angle: deg(46) });
        plan.slots.push({ s, x: 0, w: LAY.noteW, h: LAY.noteH });
      });
      if (content.form) plan.form = { s: LAY.formS, h: LAY.formH, w: LAY.formW };
    } else if (block.type === 'notice') {
      const s = LAY.rowsS;
      add({ kind: 'slip', slipKind: 'row', item: { kind: 'row', label: 'TBD', title: content.en || 'COMING SOON', text: block.text || '' }, cat, accent, x: 0, s, w: 5.2, h: 1.1, angle: deg(44) });
      plan.slots.push({ s, x: 0, w: 5.2, h: 1.1 });
    } else if (block.type === 'folders') {
      // 版块折页：3 列 × 2 行，点进去看该版块的作品
      // 每行不满 3 个时居中排；只有一行时整体往下挪一点，别都挤在上面
      const list = (block.items || []).slice(0, 6);
      const rowOffset = list.length <= 3 ? 0.65 : 0;
      list.forEach((it, i) => {
        const row = Math.floor(i / 3);
        const inRow = list.slice(row * 3, row * 3 + 3).length;
        const col = i % 3;
        const x = (col - (inRow - 1) / 2) * LAY.gridStepX;
        const s = LAY.foldersS + rowOffset + row * (LAY.folderH + LAY.folderRowGap);
        add({ kind: 'folder', item: it, cat, accent, x, s, w: LAY.folderW, h: LAY.folderH, angle: deg(48), rotZ: -0.02 * (col - (inRow - 1) / 2), action: it.action || null });
        plan.slots.push({ s, x, w: LAY.folderW, h: LAY.folderH });
      });
    } else if (block.type === 'works') {
      // 作品卡片：3 列 × 2 行；同样每行居中，只有一行时往下挪一点
      const list = (block.items || []).slice(0, 6);
      const rowOffset = list.length <= 3 ? 0.95 : 0;
      list.forEach((it, i) => {
        const row = Math.floor(i / 3);
        const inRow = list.slice(row * 3, row * 3 + 3).length;
        const col = i % 3;
        const x = (col - (inRow - 1) / 2) * LAY.gridStepX;
        const s = LAY.worksS + rowOffset + row * (LAY.workH + LAY.workRowGap);
        add({ kind: 'work', item: it, cat, accent, x, s, w: LAY.workW, h: LAY.workH, angle: deg(48), rotZ: -0.03 * (col - (inRow - 1) / 2), action: it.action || null });
        plan.slots.push({ s, x, w: LAY.workW, h: LAY.workH });
      });
    } else if (block.type === 'entries') {
      // 爱好 / 生活的条目（书 / 磁带 / 酒杯 / 拍立得 / 日历 / 票根，可混搭）：3 列 × 2 行
      // 每行按该行最高的一件对齐居中；只有一行时在标题和底部小纸条之间居中
      const list = (block.items || []).slice(0, 6);
      if (!list.length) continue;
      const shaped = list.map((it) => {
        const shape = it.shape || it.kind || block.kind || 'book';
        return { it, shape, g: LAY.entries[shape] || LAY.entries.default };
      });
      const rows = [];
      for (let r = 0; r < Math.ceil(shaped.length / 3); r++) rows.push(shaped.slice(r * 3, r * 3 + 3));
      const GAP_Y = 0.22;
      const rowHeights = rows.map((row) => Math.max(...row.map((v) => v.g.h)));
      const totalH = rowHeights.reduce((a, b) => a + b, 0) + GAP_Y * (rows.length - 1);
      let rowTop = rows.length === 1 ? LAY.worksS + Math.max(0.2, (8.45 - LAY.worksS - totalH) / 2) : LAY.worksS;
      rows.forEach((row, r) => {
        const inRow = row.length;
        row.forEach(({ it, shape, g }, col) => {
          const x = (col - (inRow - 1) / 2) * g.stepX;
          const s = rowTop + (rowHeights[r] - g.h) / 2;
          add({ kind: 'entry', shape, item: it, cat, accent, x, s, w: g.w, h: g.h, angle: deg(48), rotZ: -0.03 * (col - (inRow - 1) / 2), action: it.action || null });
          plan.slots.push({ s, x, w: g.w, h: g.h });
        });
        rowTop += rowHeights[r] + GAP_Y;
      });
    } else if (block.type === 'sticky') {
      // 留言板便签：2 列 × 2 行，稍微歪一点像随手贴的；空墙时在底图上印空位
      const list = (block.items || []).slice(0, 4);
      const st = LAY.sticky;
      const slotAt = (i) => ({ x: (i % 2 === 0 ? -1 : 1) * (st.stepX / 2), s: st.startS + Math.floor(i / 2) * (st.h + st.rowGap) });
      if (!list.length) {
        plan.emptySticky = true;
        plan.stickyLayout = { slots: [0, 1, 2, 3].map((i) => ({ ...slotAt(i), w: st.w, h: st.h })) };
      } else {
        const rots = [-0.032, 0.022, 0.026, -0.02];
        list.forEach((it, i) => {
          const { x, s } = slotAt(i);
          add({ kind: 'sticky', item: it, cat, accent, x, s, w: st.w, h: st.h, angle: deg(46), rotZ: rots[i % rots.length], action: it.action || null });
          plan.slots.push({ s, x, w: st.w, h: st.h });
        });
      }
    } else if (block.type === 'tabs') {
      // 操作小纸条：第一行从左往右排；翻页单独一行居中
      let x = -2.9;
      for (const tb of block.tabs || []) {
        const w = tb.w || 1.5;
        add({ kind: 'tab', item: tb, cat, accent, text: tb.text, tone: tb.tone || 'normal', x: x + w / 2, s: LAY.tabsS, w, h: LAY.tabH, angle: deg(40), action: tb.action || null, dur: 0.3 });
        x += w + 0.12;
      }
      if (block.page) {
        const pg = block.page;
        plan.pageInfo = { cur: pg.cur, total: pg.total, s: LAY.pageInfoS };
        if (pg.prev) add({ kind: 'tab', item: { text: config.ui.tabPrev, tone: 'page' }, cat, accent, text: config.ui.tabPrev, tone: 'page', x: -1.35, s: LAY.pageRowS, w: 1.3, h: LAY.tabH, angle: deg(40), action: pg.prev, dur: 0.3 });
        if (pg.next) add({ kind: 'tab', item: { text: config.ui.tabNext, tone: 'page' }, cat, accent, text: config.ui.tabNext, tone: 'page', x: 1.35, s: LAY.pageRowS, w: 1.3, h: LAY.tabH, angle: deg(40), action: pg.next, dur: 0.3 });
      }
    }
  }

  // 留言板的操作条投影区（DOM 操作条会悬在这块虚线框上）
  if (content.form) plan.form = { s: LAY.formS, h: LAY.formH, w: LAY.formW };

  // 水印：作品页跟着表格行数走；卡片类内容放在下半张纸上；时间线放在纸签下方；占位纸筒放一个小水印
  if (hasGrid) {
    const os = content.form ? LAY.ornamentFormS : plan.pageInfo ? LAY.ornamentPageS : LAY.ornamentCompactS;
    plan.ornament = { s: os, text: content.ornament || 'MADE WITH CURIOSITY · 保持好奇' };
  } else if (!hasSlipBlock && !isReserved) {
    plan.ornament = { s: LAY.ornamentS, text: content.ornament || 'MADE WITH CURIOSITY · 保持好奇' };
  } else if (blockList.some((b) => b.type === 'rows')) {
    plan.ornament = { s: LAY.ornamentRowsS, text: content.ornament || 'LITTLE THINGS MATTER · 记录小事' };
  } else if (isReserved) {
    plan.ornament = { s: LAY.ornamentNoticeS, text: content.ornament || 'MORE TO COME · 之后见' };
  }
  plan.reserved = isReserved;
  return plan;
}

// ── 构建一条内容的立体书页面 ─────────────────────────────────
export function createSpread({ content, notes = [], anisotropy = 8, backMaterial }) {
  const W = config.spread.width;
  const L = config.spread.length;
  const cat = CATEGORIES[content.category] || CATEGORIES.reserved;
  const plan = planSpread(content, notes);

  // 内容可以用 content.accent 覆盖分类色（作品页里每个版块一个颜色）
  const accent = content.accent || cat.accent;
  const theme = { ...cat, accent, en: content.en || cat.en };

  const root = new THREE.Group();
  root.name = `spread:${content.id}`;

  const stripMap = makeStripTexture({ content, plan, cat: theme, cfg: config, anisotropy });

  const popups = [];
  const meshes = [];
  const coverJobs = []; // 封面图异步到位后要重画的卡片

  for (const item of plan.items) {
    let map;
    if (item.kind === 'cutout') {
      map = makeCutoutTexture(item, anisotropy);
    } else if (item.kind === 'card') {
      map = makeCardTexture(item.item, theme, anisotropy);
    } else if (item.kind === 'slip') {
      map = makeSlipTexture(item.item, theme, anisotropy);
    } else if (item.kind === 'folder') {
      map = makeFolderTexture(item.item, theme, anisotropy);
    } else if (item.kind === 'work') {
      const card = makeWorkCardTexture(item.item, theme, anisotropy);
      map = card.tex;
      if (item.item && item.item.cover) coverJobs.push({ src: item.item.cover, draw: card.drawCover });
    } else if (item.kind === 'entry') {
      // 爱好 / 生活条目（透明底剪影，像立在纸面上的小物件）
      if (item.shape === 'tape') {
        map = makeTapeTexture(item.item, theme, anisotropy);
      } else if (item.shape === 'glass') {
        map = makeGlassTexture(item.item, theme, anisotropy);
      } else if (item.shape === 'polaroid') {
        const photo = makePolaroidTexture(item.item, theme, anisotropy);
        map = photo.tex;
        if (item.item && item.item.image) coverJobs.push({ src: item.item.image, draw: photo.drawCover });
      } else if (item.shape === 'calendar') {
        map = makeCalendarTexture(item.item, theme, anisotropy);
      } else if (item.shape === 'ticket') {
        map = makeTicketTexture(item.item, theme, anisotropy);
      } else {
        const book = makeBookTexture(item.item, theme, anisotropy);
        map = book.tex;
        if (item.item && item.item.cover) coverJobs.push({ src: item.item.cover, draw: book.drawCover });
      }
    } else if (item.kind === 'sticky') {
      const sticky = makeStickyTexture(item.item, theme, anisotropy);
      map = sticky.tex;
      if (item.item && item.item.doodle && /^data:image\/png;base64,/.test(item.item.doodle)) {
        coverJobs.push({ src: item.item.doodle, draw: sticky.drawDoodle });
      }
    } else {
      map = makeTabTexture(item, theme, anisotropy);
    }

    const isCut = item.kind === 'cutout' || item.kind === 'entry' || item.kind === 'sticky';
    const geo = new THREE.PlaneGeometry(item.w, item.h);
    const mat = new THREE.MeshStandardMaterial({
      map,
      roughness: 0.9,
      metalness: 0,
      envMapIntensity: 0.45,
      side: isCut ? THREE.DoubleSide : THREE.FrontSide,
      alphaTest: isCut ? 0.42 : 0,
    });

    // 铰链在折卡上沿：合上时 rotation.x = 0 贴在纸面上，弹起后下沿朝观众翘出
    const hinge = new THREE.Group();
    hinge.position.set(item.x, L / 2 - item.s, 0.03);
    hinge.rotation.z = item.rotZ || 0;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, -item.h / 2, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.spread = true;
    mesh.userData.action = item.action || null; // 点这张折卡要做什么（进版块 / 看作品 / 添加…）
    hinge.add(mesh);
    meshes.push(mesh);

    if (!isCut) {
      // 背面：素纸
      const back = new THREE.Mesh(geo, backMaterial);
      back.position.set(0, -item.h / 2, -0.006);
      back.rotation.y = Math.PI;
      back.receiveShadow = true;
      hinge.add(back);
    }

    hinge.visible = false;
    root.add(hinge);
    popups.push({ hinge, mesh, anchorS: item.s, angle: item.angle, start: item.start, dur: item.dur });
  }

  let formFrame = null;
  if (plan.form) {
    const fy = L / 2 - (plan.form.s + plan.form.h / 2);
    formFrame = {
      center: new THREE.Vector3(0, fy, 0.03),
      right: new THREE.Vector3(plan.form.w / 2 - 0.15, fy, 0.03),
    };
  }

  function applyPop(flat, v) {
    for (const p of popups) {
      // 纸面还没铺到折卡的锚点时不出现（跟着纸卷一路铺开一路弹起）
      const gate = clamp01((flat - (p.anchorS + 0.06)) / 0.4);
      const local = clamp01((v - p.start) / p.dur);
      const f = popEase(local, config.animationSpread.popBack) * gate;
      p.hinge.visible = f > 0.004;
      p.hinge.rotation.x = -p.angle * f;
    }
  }

  function dispose() {
    root.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || m === backMaterial) continue;
          m.map?.dispose();
          m.dispose();
        }
      }
    });
    stripMap.dispose();
  }

  return {
    content,
    plan,
    root,
    popups,
    meshes,
    stripMap,
    formFrame,
    coverJobs,
    cacheFamily: content.cacheFamily || null,
    cacheVersion: content.cacheVersion ?? null,
    applyPop,
    dispose,
  };
}

// ── 挂轴舞台 + 共享卷轴 + 内容缓存 ───────────────────────────
export class SpreadManager {
  constructor({ scene, packTextures, anisotropy = 8 }) {
    this.scene = scene;
    this.anisotropy = anisotropy;
    this.layout = createRibbonLayout({
      width: config.spread.width,
      length: config.spread.length,
      segments: config.spread.segments,
      rollRadius: config.spread.rollRadius,
    });

    // 挂轴（舞台）根节点：悬在烟盒前方的固定位置，微微后仰
    this.stageRoot = new THREE.Group();
    this.stageRoot.name = 'scroll-stage';
    const st = config.spread.stage;
    this.stageRoot.position.set(st.x, st.y, st.z);
    this.stageRoot.rotation.x = st.lean;
    scene.add(this.stageRoot);

    // 折卡背面 / 卷轴背面的素纸材质（全部分享）
    this.backMaterial = new THREE.MeshStandardMaterial({
      map: packTextures.spreadBack,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.35,
    });

    this.ribbon = this._createRibbon(packTextures);
    this.ribbon.group.visible = false;
    scene.add(this.ribbon.group); // 默认挂在场景根下，飞行时直接摆世界位姿

    this.cache = new Map();
    this.current = null;
    this.rollU = 0;
    this.popV = 0;
    this.flat = 0;
  }

  _createRibbon(packTextures) {
    const { segments } = config.spread;
    const layout = this.layout;
    const count = (segments + 1) * 2;
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const indices = [];
    for (let i = 0; i <= segments; i++) {
      const v = 1 - i / segments;
      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;
      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        // 正面向 +z 的绕序
        indices.push(a, d, b, a, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    const frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0,
      envMapIntensity: 0.4,
      side: THREE.FrontSide,
      shadowSide: THREE.DoubleSide,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: packTextures.spreadBack,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.35,
      side: THREE.BackSide,
      shadowSide: THREE.DoubleSide,
    });

    const front = new THREE.Mesh(geometry, frontMat);
    const back = new THREE.Mesh(geometry, backMat);
    front.castShadow = true;
    front.receiveShadow = true;
    back.castShadow = true;
    back.receiveShadow = true;
    front.userData.spread = true;
    back.userData.spread = true;

    const group = new THREE.Group();
    group.name = 'scroll';
    group.add(front, back);

    const ribbon = {
      group,
      front,
      back,
      geometry,
      frontMat,
      backMat,
      setRoll(u) {
        updateRibbonPositions(positions, u, layout);
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
      },
      setMap(map) {
        frontMat.map = map;
        frontMat.needsUpdate = true;
      },
    };
    ribbon.setRoll(0);
    return ribbon;
  }

  // 删掉缓存里的旧页面（留言板换了留言 / 作品数据换了版本）
  _evict(shouldRemove, keepKey) {
    for (const [k, v] of [...this.cache]) {
      if (k === keepKey || !shouldRemove(k, v)) continue;
      this.ribbon.group.remove(v.root);
      v.dispose();
      this.cache.delete(k);
    }
  }

  // 封面图到了就把对应的作品卡重画一遍（每张页面只跑一次）
  _loadCovers(spread) {
    if (spread._coversStarted) return;
    spread._coversStarted = true;
    for (const job of spread.coverJobs || []) {
      loadImage(job.src)
        .then((img) => {
          if (img) {
            job.draw(img);
            this.onChange?.(); // 静止模式（?still=1）下需要外部补渲染一帧
          }
        })
        .catch(() => {});
    }
  }

  // 切换到某条内容（懒构建 + 缓存），返回 spread 实例
  activate(content, notes = []) {
    let key = content.cacheKey || content.id;
    if (!content.cacheKey && content.form) key = `${content.id}#${hashStr(notes.map((n) => `${n.text}|${n.date || ''}`).join('|'))}`;
    let spread = this.cache.get(key);
    if (!spread) {
      if (!content.cacheKey && content.form) this._evict((k) => k.startsWith(`${content.id}#`), key);
      if (content.cacheFamily) {
        this._evict((k, v) => v.cacheFamily === content.cacheFamily && v.cacheVersion !== content.cacheVersion, key);
      }
      spread = createSpread({ content, notes, anisotropy: this.anisotropy, backMaterial: this.backMaterial });
      this.cache.set(key, spread);
      this.ribbon.group.add(spread.root);
    }
    if (this.current && this.current !== spread) this.current.root.visible = false;
    this.current = spread;
    spread.root.visible = true;
    this.ribbon.setMap(spread.stripMap);
    this.apply();
    this._loadCovers(spread);
    return spread;
  }

  apply() {
    if (this.current) this.current.applyPop(this.flat, this.popV);
  }

  setRoll(u) {
    this.rollU = clamp01(u);
    this.flat = this.rollU * this.layout.length;
    this.ribbon.setRoll(this.rollU);
    this.apply();
  }

  setPop(v) {
    this.popV = clamp01(v);
    this.apply();
  }

  // ── 位姿与挂载 ─────────────────────────────────────────────
  stagePose() {
    this.stageRoot.updateMatrixWorld(true);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    this.stageRoot.getWorldPosition(position);
    this.stageRoot.getWorldQuaternion(quaternion);
    return { position, quaternion };
  }

  stageCenter() {
    return this.stagePose().position;
  }

  // 把卷轴放到场景根下的世界位姿（抽筒开始 / 飞回途中）
  liftToScene(pose) {
    if (this.ribbon.group.parent !== this.scene) this.scene.attach(this.ribbon.group);
    this.ribbon.group.position.copy(pose.position);
    this.ribbon.group.quaternion.copy(pose.quaternion);
    this.ribbon.group.scale.set(1, 1, 1);
    this.ribbon.group.visible = true;
  }

  // 卷轴归位到挂轴上（此后局部坐标就是挂轴坐标）
  parkAtStage() {
    this.stageRoot.attach(this.ribbon.group);
    this.ribbon.group.position.set(0, 0, 0);
    this.ribbon.group.quaternion.identity();
    this.ribbon.group.scale.set(1, 1, 1);
    this.ribbon.group.visible = true;
  }

  hideRibbon() {
    this.ribbon.group.visible = false;
  }

  pickMeshes() {
    if (!this.ribbon.group.visible) return [];
    const list = [this.ribbon.front, this.ribbon.back];
    if (this.current && this.current.root.visible) {
      for (const p of this.current.popups) if (p.hinge.visible) list.push(p.mesh);
    }
    return list;
  }

  // 留言板输入纸条的世界坐标（中心 + 右边缘），没有则返回 null
  formFrameWorld() {
    const sp = this.current;
    if (!sp || !sp.formFrame || !sp.root.visible || !this.ribbon.group.visible) return null;
    this.ribbon.group.updateMatrixWorld(true);
    return {
      center: sp.formFrame.center.clone().applyMatrix4(this.ribbon.group.matrixWorld),
      right: sp.formFrame.right.clone().applyMatrix4(this.ribbon.group.matrixWorld),
    };
  }
}
