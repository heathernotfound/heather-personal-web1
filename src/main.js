import '@fontsource/grenze-gotisch/latin-700.css';
import '@fontsource/grenze-gotisch/latin-800.css';
import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { config } from './config.js';
import { CATEGORIES } from './content.js';
import { createPackTextures } from './textures.js';
import { buildPack } from './pack.js';
import { PackAnimator } from './animate.js';
import { createCameraRig } from './camera.js';
import { SpreadManager } from './spread.js';
import { Director } from './director.js';
import { createGuestbook } from './guestbook.js';
import { createGuestbookSheet } from './guestbookSheet.js';
import { setupInteraction } from './interaction.js';
import { worksStore } from './works.js';
import { hobbiesStore } from './hobbies.js';
import { lifeStore } from './life.js';
import { createWorksheet } from './worksheet.js';
import { createHobbySheet } from './hobbiesheet.js';
import { createLifeSheet } from './lifesheet.js';
import { setEditBadge } from './sheet.js';

const params = new URLSearchParams(location.search);
const numParam = (key, fallback) => {
  const v = parseFloat(params.get(key));
  return Number.isFinite(v) ? v : fallback;
};

async function waitForFonts() {
  if (!document.fonts || !document.fonts.load) return;
  const sample = `${config.name} 0123456789 ·`;
  const specs = ['700 64px "Grenze Gotisch"', '800 64px "Grenze Gotisch"'];
  const started = performance.now();
  try {
    await Promise.race([
      Promise.allSettled(specs.map((s) => document.fonts.load(s, sample))),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    await document.fonts.ready;
  } catch {
    /* 字体加载失败时，画布会退回 Georgia 粗体 */
  }
  // 双重保险：确认 800 字重真的可用再开始画贴图（否则字标会掉回衬线后备字体）
  while (!document.fonts.check('800 100px "Grenze Gotisch"', config.name) && performance.now() - started < 6000) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function boot() {
  await waitForFonts();

  const canvas = document.getElementById('stage');

  // ── 渲染器 ──────────────────────────────────────────────────
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Khronos PBR Neutral：尽量保住品牌红这类高饱和色的本色，不被压成粉红
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // ── 场景与环境光 ────────────────────────────────────────────
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.5;
  room.dispose?.();
  pmrem.dispose();

  // ── 相机与轨道控制（首页 / 立体书两种机位见 camera.js）───────
  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 140);
  const rig = createCameraRig({
    canvas,
    camera,
    az: numParam('az', 24),
    pol: numParam('pol', 77),
    dist: params.has('dist') ? numParam('dist', 20.5) : null,
  });
  const controls = rig.controls;

  // ── 灯光 ────────────────────────────────────────────────────
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x9a8d7e, 0.36));

  const keyLight = new THREE.DirectionalLight(0xfff0dc, 1.9);
  keyLight.position.set(7, 12, 10);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  // 阴影相机要同时罩住烟盒（原点附近）和右前方的挂轴舞台
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 18;
  keyLight.shadow.camera.top = 15;
  keyLight.shadow.camera.bottom = -13;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = 4;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xcfe0ff, 0.3);
  fillLight.position.set(-9, 4, 6);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.7);
  rimLight.position.set(-4, 7, -10);
  scene.add(rimLight);

  // ── 地面：只接收阴影，让烟盒“浮”在奶油色背景前 ─────────────
  const baseY = -config.dimensions.height / 2;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.ShadowMaterial({ opacity: 0.2, color: 0x2a1c12 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = baseY - 0.6;
  floor.receiveShadow = true;
  scene.add(floor);

  // ── 烟盒 + 纸筒 + 立体书舞台 ────────────────────────────────
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures = createPackTextures({ anisotropy });
  const pack = buildPack(textures);
  pack.root.position.y = baseY; // 让烟盒中心落在世界原点
  scene.add(pack.root);

  const animator = new PackAnimator(pack, config.animation);
  const manager = new SpreadManager({ scene, packTextures: textures, anisotropy });

  // ── 页面文字 ────────────────────────────────────────────────
  const brandName = document.querySelector('.brand-mark');
  const brandSub = document.getElementById('brand-sub');
  const hintEl = document.getElementById('hint');
  const hintText = document.getElementById('hint-text');
  const rollBtn = document.getElementById('roll-btn');
  const rollLabel = document.getElementById('roll-label');
  brandName.textContent = config.name;
  brandSub.textContent = config.ui.brandSub;
  rollLabel.textContent = config.ui.rollBtn;
  document.title = `${config.name} · Personal Pack`;

  const still = params.get('still') === '1';

  function setHint(text) {
    if (hintText.textContent === text) return;
    hintText.textContent = text;
    hintText.classList.remove('is-swapping');
    void hintText.offsetWidth; // 重启 CSS 动画
    hintText.classList.add('is-swapping');
  }

  // ── 留言板、总控 ────────────────────────────────────────────
  let director;
  const guestbook = createGuestbook({ onChange: () => director?.refreshGuestbook() });

  director = new Director({
    pack,
    animator,
    rig,
    manager,
    guestbook,
    ui: { onState: () => updateUI() },
  });

  // ── 作品 / 爱好 / 生活页：页面内编辑（只有本地 dev + ?edit=1 + 保存接口可用时才开）──
  if (params.get('edit') === '1' && import.meta.env.DEV) {
    const [we, he, le] = await Promise.all([worksStore.probeEdit(), hobbiesStore.probeEdit(), lifeStore.probeEdit()]);
    worksStore.editEnabled = we;
    hobbiesStore.editEnabled = he;
    lifeStore.editEnabled = le;
  }
  const sheets = {
    works: createWorksheet({ onChanged: () => director.refreshHub('works') }),
    hobbies: createHobbySheet({ onChanged: () => director.refreshHub('hobbies') }),
    life: createLifeSheet({ onChanged: () => director.refreshHub('life') }),
    guestbook: createGuestbookSheet({ guestbook }),
  };
  setEditBadge(worksStore.editEnabled || hobbiesStore.editEnabled || lifeStore.editEnabled);
  director.sheets = sheets;
  guestbook.bindActions({
    onWrite: () => sheets.guestbook.openCompose(),
    onMine: () => sheets.guestbook.openMine(),
    onOwner: () => sheets.guestbook.openAdmin(),
  });
  await guestbook.init(); // 拉公开便签 + 尝试恢复主人模式（供 ?spread=guestbook 截图/调试用）

  const ROLL_STATES = new Set(['extracting', 'unrolling', 'spread', 'folding', 'rolling', 'returning']);

  function updateUI() {
    const st = director.state;
    let text = config.ui.hintSpread;
    if (st === 'closed' || st === 'closing') text = config.ui.hintClosed;
    else if (st === 'open' || st === 'opening') {
      const hi = director.hoveredIndex;
      if (hi != null && pack.tubes[hi]) {
        const cat = CATEGORIES[pack.tubes[hi].content.category];
        text = config.ui.hintHoverTube.replace('{name}', cat ? cat.label : '');
      } else {
        text = config.ui.hintOpen;
      }
    }
    setHint(text);
    const inSpreadFlow = ROLL_STATES.has(st);
    hintEl.classList.toggle('is-hidden', inSpreadFlow);
    rollBtn.classList.toggle('is-on', st === 'spread');
    rollBtn.disabled = st !== 'spread';
  }

  rollBtn.addEventListener('click', () => director.closeTube());

  // ── 交互 ────────────────────────────────────────────────────
  const interaction = setupInteraction({ canvas, camera, pack, director, manager });

  function renderNow() {
    director.update(0);
    rig.update(0);
    renderer.render(scene, camera);
  }

  // 作品封面是异步加载的：静止模式下加载完要补渲染一帧，截图里才有封面
  manager.onChange = () => {
    if (still) renderNow();
  };

  // 初始状态：?open=1 打开盒盖；?spread=works 直接展开某个纸筒（截图 / 调试用）
  // 作品纸筒可再加 &view=section:video&page=1 进入某个版块 / 某一页，&work=v1 直接弹出作品详情
  if (params.get('open') === '1') animator.snap(1);
  const startSpread = params.get('spread');
  if (startSpread) {
    const vm = /^(section|home)(?::(.+))?$/.exec(params.get('view') || '');
    const view = vm
      ? { kind: vm[1], sid: vm[2] || null, page: Math.max(0, Math.floor(numParam('page', 0))) }
      : params.has('page')
        ? { kind: 'home', sid: null, page: Math.max(0, Math.floor(numParam('page', 0))) }
        : null;
    director.snapSpread(startSpread, { u: numParam('u', 1), v: numParam('v', 1), view });
    rig.snapStage(manager.stageCenter(), {
      az: numParam('saz', 20),
      pol: numParam('spol', 64),
      dist: params.has('sdist') ? numParam('sdist', 20) : null,
    });
    const startWork = params.get('work');
    if (startWork) {
      const found = worksStore.findItem(startWork);
      if (found) sheets.works.openDetail(found.section, found.item);
    }
    const startEntry = params.get('entry');
    if (startEntry) {
      const found = hobbiesStore.findItem(startEntry);
      if (found) sheets.hobbies.openDetail(found.section, found.item);
    }
    const startMoment = params.get('moment');
    if (startMoment) {
      const found = lifeStore.findItem(startMoment);
      if (found) sheets.life.openDetail(found.section, found.item);
    }
  }
  updateUI();

  // ── 调试 / 截图钩子 ─────────────────────────────────────────
  window.__pack = {
    open: () => animator.open(),
    close: () => animator.close(),
    toggle: () => animator.toggle(),
    snap: (v) => {
      animator.snap(v);
      updateUI();
      if (still) renderNow();
    },
    openTube: (idOrIndex) => {
      if (typeof idOrIndex === 'string') {
        const t = pack.tubes.find((x) => x.content.id === idOrIndex);
        if (t) director.openTube(t.index);
      } else {
        director.openTube(idOrIndex);
      }
    },
    closeTube: () => director.closeTube(),
    snapSpread: (contentId, opts = {}) => {
      director.snapSpread(contentId, opts);
      rig.snapStage(manager.stageCenter(), { az: opts.az ?? 20, pol: opts.pol ?? 64, dist: opts.dist ?? null });
      updateUI();
      if (still) renderNow();
    },
    snapRoll: (u, v) => {
      director.snapRoll(u, v);
      updateUI();
      if (still) renderNow();
    },
    view: (az, pol = 77, dist = 20.5) => {
      rig.placeHome(az, pol, dist);
      if (still) renderNow();
    },
    stageView: (az = 20, pol = 64, dist = null) => {
      rig.snapStage(manager.stageCenter(), { az, pol, dist });
      if (still) renderNow();
    },
    get state() {
      return director.state;
    },
    get target() {
      return animator.target;
    },
    get worksState() {
      return director.hubView;
    },
    get hobbiesState() {
      return director.hubView;
    },
    get lifeState() {
      return director.hubView;
    },
    section: (sid, page = 0) => {
      director.spreadAction({ type: 'section', id: sid });
      if (page) director.spreadAction({ type: 'page', delta: page });
      if (still) renderNow();
    },
    worksBack: () => {
      director.spreadAction({ type: 'back' });
      if (still) renderNow();
    },
    worksPage: (delta) => {
      director.spreadAction({ type: 'page', delta });
      if (still) renderNow();
    },
    openWork: (id) => {
      const found = worksStore.findItem(id);
      if (found) sheets.works.openDetail(found.section, found.item);
    },
    entry: (id) => {
      const found = hobbiesStore.findItem(id);
      if (found) sheets.hobbies.openDetail(found.section, found.item);
    },
    moment: (id) => {
      const found = lifeStore.findItem(id);
      if (found) sheets.life.openDetail(found.section, found.item);
    },
    note: (id) => {
      const n = guestbook.findNote(id);
      if (n) sheets.guestbook.openDetail(n);
    },
    guestbook,
    sheets,
    worksheet: sheets.works,
    worksStore,
    hobbiesStore,
    lifeStore,
    pack,
    textures,
    animator,
    director,
    manager,
    rig,
    camera,
    controls,
    renderer,
    scene,
  };

  // ── 尺寸变化 ────────────────────────────────────────────────
  window.addEventListener('resize', () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    rig.resize();
  });

  // ── 渲染循环 ────────────────────────────────────────────────
  const tilt = { x: 0, y: 0 };
  let elapsed = 0;
  let lastTime = performance.now();

  function frame(now = performance.now()) {
    const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
    lastTime = now;
    elapsed += dt;

    director.update(dt);
    rig.update(dt);

    // 指针视差：鼠标移动时烟盒朝指针方向轻微微倾（±3° 左右），拖拽或进入立体书机位时让位
    const p = interaction.pointer;
    const active = p.seen && !interaction.isDragging && rig.mode === 'home';
    const wantY = active ? p.x * 0.07 : 0;
    const wantX = active ? p.y * 0.045 : 0;
    const k = Math.min(1, dt * 6);
    tilt.y += (wantY - tilt.y) * k;
    tilt.x += (wantX - tilt.x) * k;
    pack.root.rotation.y = tilt.y;
    pack.root.rotation.x = tilt.x;

    // 轻微悬浮
    pack.root.position.y = baseY + Math.sin(elapsed * 0.9) * 0.04;

    // 留言板输入纸条跟着挂轴上的输入区走
    guestbook.update(director.formOverlay(), camera, window.innerWidth, window.innerHeight);

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(() => document.body.classList.add('is-ready'));
  if (!still) requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error('[Heather] 初始化失败：', err);
  document.body.classList.add('is-ready');
});
