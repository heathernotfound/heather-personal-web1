// ─────────────────────────────────────────────────────────────
//  camera.js —— 相机、OrbitControls、首页机位、立体书机位与飞镜
//  两种模式：'home'（围绕烟盒） / 'stage'（围绕挂轴）
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { config } from './config.js';

const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// 首页视点略低于烟盒中心，让烟盒在画面里偏上一点，给底部提示胶囊留位置
export const HOME_TARGET = new THREE.Vector3(0, -0.3, 0);

export function placeCamera(camera, target, azDeg, polDeg, dist) {
  const sph = new THREE.Spherical(dist, THREE.MathUtils.degToRad(polDeg), THREE.MathUtils.degToRad(azDeg));
  camera.position.setFromSpherical(sph).add(target);
  camera.lookAt(target);
}

export function createCameraRig({ canvas, camera, az = 24, pol = 77, dist = null }) {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.7;
  controls.target.copy(HOME_TARGET);

  let mode = 'home';
  let autoDist = 20.5;
  let userZoomed = dist != null;
  let stageCenter = null;
  let stageDist = 20;
  let flight = null;
  const savedPos = new THREE.Vector3();
  const savedTarget = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();

  // 竖屏用更大的视场角，避免相机退得太远
  const fovFor = (aspect) => (aspect < 0.85 ? 44 : 32);

  function fitDistance(needH, needW) {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return Math.max(needH / (2 * tan), needW / (2 * tan * camera.aspect));
  }
  const homeDistance = () => fitDistance(11.8, 8.8);
  const stageDistance = () => fitDistance(16.4, 10.4);

  function homeBounds() {
    controls.minPolarAngle = THREE.MathUtils.degToRad(35);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(100);
    controls.minDistance = autoDist * 0.55;
    controls.maxDistance = autoDist * 1.55;
  }
  function stageBounds() {
    controls.minPolarAngle = THREE.MathUtils.degToRad(36);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(96);
    controls.minDistance = stageDist * 0.5;
    controls.maxDistance = stageDist * 1.6;
  }

  function moveAlongCurrentDir(d) {
    tmpDir.copy(camera.position).sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(tmpDir, d);
  }

  function stageTarget() {
    const f = config.spread.stage;
    const narrow = camera.aspect < 1.1;
    return tmpTarget.copy(stageCenter).add(new THREE.Vector3(narrow ? f.focusXNarrow ?? 0 : f.focusX ?? 0, f.focusY ?? 0.15, 0));
  }

  function stageView(azDeg = 20, polDeg = 64, distOverride = null) {
    const d = distOverride ?? stageDistance();
    const target = stageTarget().clone();
    const position = new THREE.Vector3()
      .setFromSpherical(new THREE.Spherical(d, THREE.MathUtils.degToRad(polDeg), THREE.MathUtils.degToRad(azDeg)))
      .add(target);
    return { position, target, dist: d };
  }

  function flyTo({ position, target, duration = 0.9, onDone }) {
    flight = {
      p0: camera.position.clone(),
      t0: controls.target.clone(),
      p1: position.clone(),
      t1: target.clone(),
      t: 0,
      dur: Math.max(0.05, duration),
      onDone,
    };
    controls.enabled = false;
  }

  // 飞进 / 飞出挂轴视图
  function enterStage(center, duration = 0.95, onDone) {
    if (mode === 'home' && !flight) {
      savedPos.copy(camera.position);
      savedTarget.copy(controls.target);
    }
    stageCenter = center.clone();
    mode = 'stage';
    const v = stageView();
    stageDist = v.dist;
    flyTo({
      position: v.position,
      target: v.target,
      duration,
      onDone: () => {
        stageBounds();
        onDone?.();
      },
    });
  }

  function leaveStage(duration = 0.95, onDone) {
    if (!stageCenter) {
      onDone?.();
      return;
    }
    const backPos = savedPos.clone();
    const backTarget = savedTarget.clone();
    flyTo({
      position: backPos,
      target: backTarget,
      duration,
      onDone: () => {
        mode = 'home';
        stageCenter = null;
        autoDist = homeDistance();
        userZoomed = true; // 回到进入前的机位后，不再被自动取景挪动
        homeBounds();
        onDone?.();
      },
    });
  }

  // 无动画地跳到立体书机位（调试 / 截图用）
  function snapStage(center, opts = {}) {
    if (center) stageCenter = center.clone();
    if (!stageCenter) return;
    flight = null;
    mode = 'stage';
    const azDeg = opts.az ?? 20;
    const polDeg = opts.pol ?? 64;
    stageDist = stageDistance();
    const v = stageView(azDeg, polDeg, opts.dist ?? null);
    placeCamera(camera, v.target, azDeg, polDeg, v.dist);
    controls.target.copy(v.target);
    stageBounds();
    controls.update();
  }

  // 首页取景：竖屏自动换 fov、拉远，保证烟盒（含打开的盒盖）完整入画
  function fitHome(initial = false) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = fovFor(camera.aspect);
    camera.updateProjectionMatrix();
    const d = homeDistance();
    if (mode === 'home' && !flight) {
      const cur = camera.position.distanceTo(controls.target);
      if ((initial && !userZoomed) || (!userZoomed && Math.abs(cur - autoDist) < 0.05)) moveAlongCurrentDir(d);
      autoDist = d;
      homeBounds();
    } else {
      autoDist = d;
    }
    controls.update();
  }

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = fovFor(camera.aspect);
    camera.updateProjectionMatrix();
    if (mode === 'home') {
      const d = homeDistance();
      if (!flight) {
        const cur = camera.position.distanceTo(controls.target);
        if (!userZoomed && Math.abs(cur - autoDist) < 0.05) moveAlongCurrentDir(d);
        autoDist = d;
        homeBounds();
      } else {
        autoDist = d;
      }
    } else if (mode === 'stage' && stageCenter) {
      const d = stageDistance();
      if (!flight) {
        const cur = camera.position.distanceTo(controls.target);
        if (Math.abs(cur - stageDist) < 0.1) moveAlongCurrentDir(d);
        stageDist = d;
        stageBounds();
      } else {
        stageDist = d;
      }
    }
  }

  // 首页机位（调试用）：强制指定方位角 / 极角 / 距离
  function placeHome(azDeg, polDeg, distV) {
    flight = null;
    mode = 'home';
    stageCenter = null;
    userZoomed = true;
    camera.fov = fovFor(window.innerWidth / window.innerHeight);
    camera.updateProjectionMatrix();
    placeCamera(camera, HOME_TARGET, azDeg, polDeg, distV);
    controls.target.copy(HOME_TARGET);
    autoDist = homeDistance();
    homeBounds();
    controls.update();
  }

  function update(dt) {
    if (flight) {
      flight.t += dt;
      const k = Math.min(1, flight.t / flight.dur);
      const e = easeInOutCubic(k);
      camera.position.lerpVectors(flight.p0, flight.p1, e);
      controls.target.lerpVectors(flight.t0, flight.t1, e);
      camera.lookAt(controls.target);
      if (k >= 1) {
        const done = flight.onDone;
        flight = null;
        controls.update();
        controls.enabled = true;
        done?.();
      }
    } else if (controls.enabled) {
      controls.update();
    }
  }

  canvas.addEventListener('wheel', () => { if (mode === 'home') userZoomed = true; }, { passive: true });
  canvas.addEventListener('touchstart', (e) => { if (mode === 'home' && e.touches.length > 1) userZoomed = true; }, { passive: true });

  // 初始机位
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = fovFor(camera.aspect);
  camera.updateProjectionMatrix();
  placeCamera(camera, HOME_TARGET, az, pol, dist ?? 20.5);
  controls.target.copy(HOME_TARGET);
  controls.update();
  fitHome(true);

  return {
    controls,
    target: HOME_TARGET,
    get mode() { return mode; },
    get flying() { return !!flight; },
    get userZoomed() { return userZoomed; },
    enterStage,
    leaveStage,
    flyTo,
    snapStage,
    placeHome,
    fitHome,
    resize,
    update,
    stageView,
  };
}
