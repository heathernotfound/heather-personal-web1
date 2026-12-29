// ─────────────────────────────────────────────────────────────
//  director.js —— 流程总控
//  pack（盒盖开合，交给 PackAnimator）
//    → extract（纸筒飞到挂轴顶端）→ unroll（纸幅展开、折卡弹起）→ spread
//    → fold（折卡折回）→ roll（纸幅卷回）→ return（飞回盒中）→ pack
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { config } from './config.js';
import { worksStore, worksViewContent } from './works.js';
import { hobbiesStore, hobbiesViewContent } from './hobbies.js';
import { lifeStore, lifeViewContent } from './life.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeInCubic = (x) => x * x * x;
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);

// 纸幅局部 X 轴 → 纸筒局部 Y 轴（轴线）：抽筒时把竖直纸筒转成横放的卷轴
const Q_ALIGN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

const MODE_NAMES = {
  extract: 'extracting',
  unroll: 'unrolling',
  spread: 'spread',
  fold: 'folding',
  roll: 'rolling',
  return: 'returning',
};

export class Director {
  constructor({ pack, animator, rig, manager, getNotes, guestbook, ui }) {
    this.pack = pack;
    this.animator = animator;
    this.rig = rig;
    this.manager = manager;
    this.getNotes = getNotes || (() => []);
    this.guestbook = guestbook || null; // 留言板（便签数据 / 浏览者状态），由 main 注入
    this._refreshOnSpread = false;
    this.ui = ui || {};

    this.mode = 'pack'; // pack | extract | unroll | spread | fold | roll | return
    this.t = 0;
    this._lastPackState = 'closed';
    this.sheets = {}; // DOM 纸卡：{ works: 作品纸卡, hobbies: 爱好纸卡 }，由 main 注入
    this.hubView = { hub: null, kind: 'home', page: 0, sid: null }; // 当前小站纸筒停在哪一层（仅在展开期间有效）
    this.activeTube = null;
    this.hoveredIndex = null;
    this.popReplay = -1; // >= 0 时表示留言板刚贴上新纸条，正在重播弹出动画

    this.flyPose = {
      p0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      q0: new THREE.Quaternion(),
      q1: new THREE.Quaternion(),
    };
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
  }

  get state() {
    return this.mode === 'pack' ? this.animator.state : MODE_NAMES[this.mode];
  }

  get activeContent() {
    return this.activeTube ? this.activeTube.content : null;
  }

  canPickTube() {
    return this.mode === 'pack' && this.animator.state === 'open';
  }

  emit() {
    this.ui.onState?.();
  }

  // ── 位姿换算 ────────────────────────────────────────────────
  tubePose(tube) {
    this.pack.root.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    tube.group.getWorldPosition(p);
    tube.group.getWorldQuaternion(q);
    return { p, q };
  }

  // 卷轴在 u=0 时是“卷心位于局部 (0, L/2, r0)、轴沿 X”的圆筒；
  // 这里把它摆到盒里纸筒的当前位置（纸筒轴沿 Y）
  rollPoseFromTube(tube) {
    const { length: L, rollRadius: r0 } = this.manager.layout;
    const pose = this.tubePose(tube);
    const q = pose.q.clone().multiply(Q_ALIGN);
    const offset = new THREE.Vector3(0, L / 2, r0).applyQuaternion(q);
    return { position: pose.p.clone().sub(offset), quaternion: q };
  }

  // ── 操作 ────────────────────────────────────────────────────
  togglePack() {
    if (this.mode !== 'pack') return false;
    this.animator.toggle();
    this.emit();
    return true;
  }

  setHoverTube(index) {
    const next = this.canPickTube() ? index : null;
    if (next === this.hoveredIndex) return;
    this.hoveredIndex = next;
    this.emit();
  }

  // 纸筒展开后纸面上装什么：作品 / 爱好 / 生活纸筒按当前视图现算，其它纸筒用写好的 content
  _tubeHub(tube) {
    const c = tube && tube.content;
    if (!c) return null;
    if (c.worksHub) return 'works';
    if (c.hobbiesHub) return 'hobbies';
    if (c.lifeHub) return 'life';
    if (c.guestbookHub) return 'guestbook';
    return null;
  }

  activeHub() {
    return this.mode === 'spread' && this.activeTube ? this._tubeHub(this.activeTube) : null;
  }

  resolveHubContent(hub, view) {
    if (hub === 'works') return worksViewContent(view, { edit: worksStore.editEnabled });
    if (hub === 'hobbies') return hobbiesViewContent(view, { edit: hobbiesStore.editEnabled });
    if (hub === 'life') return lifeViewContent(view, { edit: lifeStore.editEnabled });
    if (hub === 'guestbook' && this.guestbook) return this.guestbook.viewContent(view);
    return null;
  }

  resolveTubeContent(tube, view = this.hubView) {
    const hub = this._tubeHub(tube);
    if (hub) return this.resolveHubContent(hub, view);
    return tube.content;
  }

  openTube(index) {
    if (!this.canPickTube()) return false;
    const tube = this.pack.tubes[index];
    if (!tube) return false;
    const content = tube.content;

    const hub = this._tubeHub(tube);
    this.hubView = { hub, kind: 'home', page: 0, sid: null };
    this._refreshOnSpread = false;
    const resolved = this.resolveTubeContent(tube, this.hubView);
    this.manager.activate(resolved, []);
    this.manager.setRoll(0);
    this.manager.setPop(0);
    this.manager.parkAtStage();
    // 先摆到纸筒的位置，再交给飞行插值
    const from = this.rollPoseFromTube(tube);
    const to = this.manager.stagePose();
    this.flyPose.p0.copy(from.position);
    this.flyPose.q0.copy(from.quaternion);
    this.flyPose.p1.copy(to.position);
    this.flyPose.q1.copy(to.quaternion);

    tube.group.visible = false;
    this.hoveredIndex = null;
    this.activeTube = tube;
    this.popReplay = -1;
    this.mode = 'extract';
    this.t = 0;
    this.manager.liftToScene(from);
    this.rig.enterStage(this.manager.stageCenter(), config.animationSpread.cameraFly);
    if (hub === 'guestbook') this.guestbook?.ensureFresh?.();
    this.emit();
    return true;
  }

  closeTube() {
    if (this.mode !== 'spread') return false;
    this.mode = 'fold';
    this.t = 0;
    this.popReplay = -1;
    this.emit();
    return true;
  }

  // 留言板数据变了（贴了新便签 / 取回悄悄话 / 主人改了公开或删除）：按当前视角重建卷轴并重播弹出
  refreshGuestbook() {
    if (!this.guestbook || !this.activeTube || this._tubeHub(this.activeTube) !== 'guestbook') return;
    if (this.mode === 'spread') {
      this.applyHubView(this.hubView);
    } else if (this.mode === 'extract' || this.mode === 'unroll') {
      this._refreshOnSpread = true;
    }
  }

  // ── 每帧推进 ────────────────────────────────────────────────
  update(dt) {
    const A = config.animationSpread;
    this.animator.update(dt);

    // 盒盖动画是“异步到位”的（opening → open 发生在 update 里），状态一变就刷新一次界面提示
    const packState = this.animator.state;
    if (packState !== this._lastPackState) {
      this._lastPackState = packState;
      this.emit();
    }

    // 可点的纸筒：悬停时轻轻抬起
    for (const tube of this.pack.tubes) {
      const want = this.hoveredIndex === tube.index && this.canPickTube() ? 1 : 0;
      tube.lift += (want - tube.lift) * Math.min(1, dt * 14);
      if (want === 0 && tube.lift < 0.0005) tube.lift = 0;
      tube.group.position.y = tube.baseY + tube.lift * 0.2;
    }

    const ribbon = this.manager.ribbon.group;
    const fp = this.flyPose;

    switch (this.mode) {
      case 'extract': {
        this.t += dt;
        const k = clamp01(this.t / A.extract);
        const e = easeInOutCubic(k);
        ribbon.position.lerpVectors(fp.p0, fp.p1, e);
        ribbon.position.y += Math.sin(Math.PI * e) * 0.9;
        ribbon.quaternion.slerpQuaternions(fp.q0, fp.q1, e);
        if (k >= 1) {
          this.manager.parkAtStage();
          this.mode = 'unroll';
          this.t = 0;
          this.emit();
        }
        break;
      }
      case 'unroll': {
        this.t += dt;
        const k = clamp01(this.t / A.unroll);
        this.manager.setRoll(easeInOutCubic(k));
        this.manager.setPop(clamp01((k - 0.1) / 0.9));
        if (k >= 1) {
          this.mode = 'spread';
          this.t = 0;
          if (this._refreshOnSpread) {
            this._refreshOnSpread = false;
            this.applyHubView(this.hubView);
          }
          this.emit();
        }
        break;
      }
      case 'spread': {
        if (this.popReplay >= 0 && this.popReplay < 1) {
          this.popReplay = Math.min(1, this.popReplay + dt / 0.85);
          this.manager.setPop(easeOutCubic(this.popReplay));
        }
        break;
      }
      case 'fold': {
        this.t += dt;
        const k = clamp01(this.t / A.fold);
        this.manager.setPop(1 - easeInCubic(k));
        if (k >= 1) {
          this.mode = 'roll';
          this.t = 0;
        }
        break;
      }
      case 'roll': {
        this.t += dt;
        const k = clamp01(this.t / A.roll);
        this.manager.setRoll(1 - easeInOutCubic(k));
        if (k >= 1) {
          // 卷轴此刻的世界位姿作为飞回起点；终点取盒里纸筒的实时位姿
          ribbon.updateMatrixWorld(true);
          ribbon.getWorldPosition(fp.p0);
          ribbon.getWorldQuaternion(fp.q0);
          const to = this.rollPoseFromTube(this.activeTube);
          fp.p1.copy(to.position);
          fp.q1.copy(to.quaternion);
          this.manager.liftToScene({ position: fp.p0, quaternion: fp.q0 });
          this.mode = 'return';
          this.t = 0;
          this.rig.leaveStage(A.cameraFly);
          this.emit();
        }
        break;
      }
      case 'return': {
        this.t += dt;
        const k = clamp01(this.t / A.return);
        const e = easeInOutCubic(k);
        // 烟盒可能还在轻轻浮动，终点每帧取纸筒的实时位姿
        const to = this.rollPoseFromTube(this.activeTube);
        fp.p1.copy(to.position);
        fp.q1.copy(to.quaternion);
        ribbon.position.lerpVectors(fp.p0, fp.p1, e);
        ribbon.position.y += Math.sin(Math.PI * e) * 0.9;
        ribbon.quaternion.slerpQuaternions(fp.q0, fp.q1, e);
        if (k >= 1) {
          this.manager.hideRibbon();
          if (this.activeTube) this.activeTube.group.visible = true;
          this.activeTube = null;
          this.hubView = { hub: null, kind: 'home', page: 0, sid: null };
          this.mode = 'pack';
          this.t = 0;
          this.emit();
        }
        break;
      }
      default:
        break;
    }
  }

  // ── 小站纸筒（作品 / 爱好）：版块 / 翻页 / 详情 / 编辑 ────────
  _hubStore(hub) {
    return hub === 'works' ? worksStore : hub === 'hobbies' ? hobbiesStore : hub === 'life' ? lifeStore : null;
  }

  // 换到小站的另一个页面（首页 / 某个版块 / 第几页），纸面上的折卡重新弹起
  applyHubView(view) {
    const hub = this.activeHub();
    if (!hub) return;
    const resolved = this.resolveHubContent(hub, view);
    const v = resolved.view;
    this.hubView = { hub, kind: v.kind, page: v.page, sid: v.sid || null };
    this.manager.activate(resolved, []);
    this.manager.setRoll(1);
    this.manager.setPop(0);
    this.popReplay = 0;
    this.emit();
  }

  // 数据保存 / 删除之后刷新当前页面（版块被删了会自动回首页）
  refreshHub(hub) {
    if (!hub || this.activeHub() !== hub) return;
    this.applyHubView(this.hubView);
  }

  // 展开状态下点到带 action 的折卡
  spreadAction(action) {
    if (this.mode !== 'spread' || !action) return false;
    const hub = this.activeHub();
    if (!hub) return false;
    const sheet = this.sheets && this.sheets[hub];
    if (hub === 'guestbook') {
      // 留言板没有数据仓库：翻页 / 回第一页 / 点便签看详情
      switch (action.type) {
        case 'page':
          this.applyHubView({ kind: 'home', sid: null, page: (this.hubView.page || 0) + (action.delta || 0) });
          return true;
        case 'back':
          this.applyHubView({ kind: 'home', sid: null, page: 0 });
          return true;
        case 'item': {
          const n = this.guestbook?.findNote(action.id);
          if (n) sheet?.openDetail(n);
          return true;
        }
        default:
          return false;
      }
    }
    const store = this._hubStore(hub);
    switch (action.type) {
      case 'section':
        this.applyHubView({ kind: 'section', sid: action.id, page: 0 });
        return true;
      case 'back':
        this.applyHubView({ kind: 'home', page: 0 });
        return true;
      case 'page': {
        this.applyHubView({ kind: this.hubView.kind, sid: this.hubView.sid, page: (this.hubView.page || 0) + (action.delta || 0) });
        return true;
      }
      case 'item': {
        const found = store.findItem(action.id);
        if (found) sheet?.openDetail(found.section, found.item);
        return true;
      }
      case 'addItem':
        sheet?.openItemForm({ sectionId: this.hubView.sid || null, item: null });
        return true;
      case 'editSection':
        sheet?.openSectionForm(store.findSection(action.id || this.hubView.sid));
        return true;
      case 'addSection':
        sheet?.openSectionForm(null);
        return true;
      default:
        return false;
    }
  }

  // Esc 的层级：纸卡/表单 → 版块页回首页 → 卷回纸筒
  handleEscape() {
    for (const key of Object.keys(this.sheets || {})) {
      const sh = this.sheets[key];
      if (sh && sh.isOpen()) {
        sh.close();
        return true;
      }
    }
    if (this.activeHub() && this.hubView.kind === 'section') {
      this.applyHubView({ kind: 'home', page: 0 });
      return true;
    }
    if (this.mode === 'spread') return this.closeTube();
    return false;
  }

  // 留言板操作条的世界位置（只在展开稳定后出现）
  formOverlay() {
    if (this.mode !== 'spread') return null;
    if (!this.activeTube || !this.activeTube.content.guestbookHub) return null;
    if (this.popReplay >= 0 && this.popReplay < 1) return null;
    return this.manager.formFrameWorld();
  }

  // 无动画直接进入某个展开状态（URL 参数 / 调试 / 截图）
  // view: { kind:'home'|'section', sid, page } 对「作品」「爱好」纸筒都有意义
  snapSpread(contentId, { u = 1, v = 1, index = null, view = null } = {}) {
    if (this.activeTube) {
      this.activeTube.group.visible = true;
      this.activeTube = null;
    }
    this.animator.snap(1);
    let tube = this.pack.tubes.find((t) => t.content.id === contentId);
    if (!tube && index != null) tube = this.pack.tubes[index];
    if (!tube) tube = this.pack.tubes[0];
    const content = tube.content;
    const hub = this._tubeHub(tube);

    this.hubView = view
      ? { hub, kind: view.kind || 'home', page: view.page | 0, sid: view.sid || null }
      : { hub, kind: 'home', page: 0, sid: null };
    const resolved = this.resolveTubeContent(tube, this.hubView);
    if (resolved.view) this.hubView = { hub, kind: resolved.view.kind, page: resolved.view.page, sid: resolved.view.sid || null };
    this.manager.activate(resolved, []);
    tube.group.visible = false;
    this.activeTube = tube;
    this.hoveredIndex = null;
    this.popReplay = -1;
    this.mode = 'spread';
    this.t = 0;
    this.manager.parkAtStage();
    this.manager.setRoll(u);
    this.manager.setPop(v);
    this.emit();
    return content.id;
  }

  // 只截取到中间态：纸幅展开到 u、折卡弹起到 v（不改变当前内容）
  snapRoll(u, v) {
    if (!this.activeTube) return;
    this.mode = 'spread';
    this.t = 0;
    this.popReplay = -1;
    this.manager.parkAtStage();
    this.manager.setRoll(u);
    this.manager.setPop(v);
    this.emit();
  }
}
