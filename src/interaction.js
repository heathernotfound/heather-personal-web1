// ─────────────────────────────────────────────────────────────
//  interaction.js —— 点击 / 悬停 / 键盘，按当前状态分发
//   · 盒盖合上/开着时：点烟盒开合，点纸筒展开
//   · 立体书展开时：点纸面或折卡卷回去，Esc 同样有效
//   · 过渡动画期间忽略点击；拖拽交给 OrbitControls，不触发点击
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

const PACK_STATES = new Set(['closed', 'opening', 'open', 'closing']);

export function setupInteraction({ canvas, camera, pack, director, manager }) {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pointer = { x: 0, y: 0, seen: false }; // x/y ∈ [-1, 1]，y 向上为正
  const a11yToggle = document.getElementById('a11y-toggle');

  let down = null; // { id, x, y, moved }
  let dragging = false;
  const active = new Set();

  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const objects = pack.hitMeshes.concat(manager.pickMeshes());
    return raycaster.intersectObjects(objects, false)[0] || null;
  }

  function hoverFromHit(hit) {
    if (!hit) return { cursor: '', tubeIndex: null };
    const ud = hit.object.userData || {};
    const state = director.state;
    if (director.canPickTube() && ud.tubeIndex != null) return { cursor: 'pointer', tubeIndex: ud.tubeIndex };
    if (ud.spread && state === 'spread') return { cursor: 'pointer', tubeIndex: null };
    if (ud.packPart && PACK_STATES.has(state)) return { cursor: 'pointer', tubeIndex: null };
    return { cursor: '', tubeIndex: null };
  }

  function handleClick(e) {
    const hit = pick(e);
    if (!hit) return;
    const ud = hit.object.userData || {};
    if (director.canPickTube() && ud.tubeIndex != null) {
      director.openTube(ud.tubeIndex);
      return;
    }
    if (ud.spread) {
      if (director.state === 'spread') {
        // 带动作的折卡（版块 / 作品 / 返回 / 添加…）交给总控，空白纸面才是“卷回去”
        if (ud.action) director.spreadAction(ud.action);
        else director.closeTube();
      }
      return;
    }
    if (ud.packPart) director.togglePack();
  }

  canvas.addEventListener('pointerdown', (e) => {
    active.add(e.pointerId);
    // 只有单指/单点按下才可能是“点击”，第二根手指落下即取消
    down = active.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false } : null;
    dragging = true;
    document.body.classList.add('is-dragging');
    canvas.focus({ preventScroll: true });
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      const r = canvas.getBoundingClientRect();
      pointer.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      pointer.y = Math.max(-1, Math.min(1, -(((e.clientY - r.top) / r.height) * 2 - 1)));
      pointer.seen = true;
      if (!down) {
        const hv = hoverFromHit(pick(e));
        document.body.classList.toggle('is-hover', !!hv.cursor);
        director.setHoverTube(hv.tubeIndex);
      }
    }
    if (down && down.id === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
      down.moved = true;
    }
  });

  function release(e, cancelled) {
    active.delete(e.pointerId);
    if (active.size === 0) {
      dragging = false;
      document.body.classList.remove('is-dragging');
    }
    if (!cancelled && down && down.id === e.pointerId && !down.moved) handleClick(e);
    if (down && down.id === e.pointerId) down = null;
  }

  canvas.addEventListener('pointerup', (e) => release(e, false));
  canvas.addEventListener('pointercancel', (e) => release(e, true));
  canvas.addEventListener('pointerleave', () => {
    if (!down) {
      pointer.seen = false;
      document.body.classList.remove('is-hover');
      director.setHoverTube(null);
    }
  });

  // 键盘：Esc 卷回纸卷（输入框里先退出输入），空格 / 回车开合烟盒
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (e.code === 'Escape') {
      if (typing) {
        t.blur();
        return;
      }
      if (director.handleEscape()) e.preventDefault();
      return;
    }
    if (typing) return;
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    if (t && (t.tagName === 'BUTTON' || t.tagName === 'A')) return;
    e.preventDefault();
    director.togglePack();
  });

  a11yToggle.addEventListener('click', () => director.togglePack());

  return {
    pointer,
    get isDragging() {
      return dragging;
    },
  };
}
