// ─────────────────────────────────────────────────────────────
//  animate.js —— 开合状态机
//  p: 0 = 完全合上，1 = 完全打开；动画按“进度”推进，中途点击可直接反向
// ─────────────────────────────────────────────────────────────

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x, c1) => {
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
// 接近打开到位时的一个小鼓包，让盒盖有“翻过头一点再落定”的手感
const lidSettle = (p) => Math.sin(Math.PI * clamp01((p - 0.6) / 0.4));

export class PackAnimator {
  constructor(pack, anim) {
    this.pack = pack;
    this.anim = anim;
    this.p = 0;
    this.target = 0;
    this.speed = 0; // 每秒推进的进度
    this.state = 'closed';
    this.onTargetChange = null;
  }

  open() {
    this.setTarget(1);
  }

  close() {
    this.setTarget(0);
  }

  toggle() {
    this.setTarget(this.target ? 0 : 1);
  }

  setTarget(t) {
    if (this.target === t) return;
    this.target = t;
    const dur = t ? this.anim.openDuration : this.anim.closeDuration;
    // 从中途反折时按剩余距离等比缩短时长，避免小段路程也磨蹭半天
    const dist = Math.max(Math.abs(t - this.p), 0.3);
    this.speed = 1 / (dur * dist);
    this.onTargetChange?.(t);
  }

  // 不带动画，直接跳到某个状态（URL ?open=1 与调试用）
  snap(v) {
    this.p = v ? 1 : 0;
    this.target = this.p;
    this.speed = 0;
    this.update(0);
  }

  update(dt) {
    if (this.p !== this.target) {
      const step = this.speed * dt;
      this.p = this.target > this.p ? Math.min(this.target, this.p + step) : Math.max(this.target, this.p - step);
      if (this.p === this.target) this.speed = 0;
    }
    this.state = this.p === 0 ? 'closed' : this.p === 1 ? 'open' : this.target === 1 ? 'opening' : 'closing';
    this.apply();
  }

  apply() {
    const { openAngle, overshoot, bundleRise, bundleDelay, bundleBack } = this.anim;
    const p = this.p;

    // 盒盖：0 → -openAngle（绕 x 轴负方向向背后翻开）
    const lid = easeInOutCubic(p) + overshoot * lidSettle(p);
    this.pack.lidPivot.rotation.x = -openAngle * lid;

    // 烟束：比盒盖晚一点启动，带一点回弹地上浮
    const q = clamp01((p - bundleDelay) / (1 - bundleDelay));
    this.pack.bundle.position.y = q <= 0 ? 0 : bundleRise * easeOutBack(q, bundleBack);
  }
}
