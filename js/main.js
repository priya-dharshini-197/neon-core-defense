// js/main.js — Part 1: scene, camera, post-processing, background
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { sfx, resumeAudio, startDrone, stopDrone } from './audio.js';

/* ---------- renderer ---------- */
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

/* ---------- scene / camera ---------- */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04050a);
scene.fog = new THREE.FogExp2(0x04050a, 0.018);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
const camBase = new THREE.Vector3(0, 0, 34);
camera.position.copy(camBase);
camera.lookAt(0, 0, 0);

/* ---------- post-processing (bloom glow) ---------- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.35, 0.55, 0.18);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* ---------- starfield ---------- */
function makeStarfield() {
  const count = 900;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 40 + Math.random() * 120;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.randFloatSpread(2));
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = -20 - Math.random() * 60;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0x8fd8ff, size: 0.35, transparent: true, opacity: 0.6 });
  const stars = new THREE.Points(geo, mat);
  scene.add(stars);
  return stars;
}
const starfield = makeStarfield();

/* ---------- radar rings (ground plane depth cues) ---------- */
function makeRadarRing(radius, opacity, color = 0x5be8ff) {
  const segments = 96;
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, -4));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  return new THREE.LineLoop(geo, mat);
}
[10, 14, 18].forEach((r, i) => scene.add(makeRadarRing(r, 0.10 - i * 0.02)));

/* ---------- drifting background debris ---------- */
function makeDebris() {
  const group = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(0.6, 0);
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x3a5a7a, wireframe: true, transparent: true, opacity: 0.25 });
    const mesh = new THREE.Mesh(geo, mat);
    const r = 26 + Math.random() * 30;
    const a = Math.random() * Math.PI * 2;
    mesh.position.set(Math.cos(a) * r, Math.sin(a) * r, -15 - Math.random() * 25);
    mesh.scale.setScalar(0.5 + Math.random() * 1.5);
    mesh.userData.spin = (Math.random() - 0.5) * 0.3;
    mesh.userData.driftAngle = a;
    mesh.userData.driftRadius = r;
    mesh.userData.driftSpeed = 0.02 + Math.random() * 0.03;
    group.add(mesh);
  }
  scene.add(group);
  return group;
}
const debris = makeDebris();

/* ---------- resize handling ---------- */
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// js/main.js — Part 2: core, shield, enemy "characters", particles

/* ---------- constants ---------- */
const CORE_RADIUS = 2.0;
const SHIELD_INNER = 5.4;
const SHIELD_OUTER = 6.9;
const ARC_HALF_WIDTH = THREE.MathUtils.degToRad(26);
const SPAWN_RADIUS = 21;
const HIT_ANGLE_TOL = THREE.MathUtils.degToRad(7);
const HIT_RADIUS_TOL = 0.9;
const MAX_HP = 100;

/* ---------- core reactor ---------- */
const coreGroup = new THREE.Group();
scene.add(coreGroup);

const coreWire = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(CORE_RADIUS, 1)),
  new THREE.LineBasicMaterial({ color: 0x5be8ff, transparent: true, opacity: 0.9 })
);
coreGroup.add(coreWire);

const coreGlow = new THREE.Mesh(
  new THREE.SphereGeometry(CORE_RADIUS * 0.62, 24, 24),
  new THREE.MeshBasicMaterial({ color: 0x9fe9ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
);
coreGroup.add(coreGlow);

const coreHalo = new THREE.Mesh(
  new THREE.SphereGeometry(CORE_RADIUS * 1.35, 24, 24),
  new THREE.MeshBasicMaterial({ color: 0x5be8ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending })
);
coreGroup.add(coreHalo);

// armillary-style rotating rings — always in motion, even when idle
function makeArmillaryRing(radius, axis, color, speed) {
  const geo = new THREE.TorusGeometry(radius, 0.03, 8, 64);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(geo, mat);
  if (axis === 'x') mesh.rotation.x = Math.PI / 2;
  if (axis === 'y') mesh.rotation.y = Math.PI / 2;
  mesh.userData.axis = axis;
  mesh.userData.speed = speed;
  return mesh;
}
const armillaryRings = [
  makeArmillaryRing(3.4, 'x', 0x5be8ff, 0.35),
  makeArmillaryRing(3.9, 'y', 0x8b6bff, -0.22),
  makeArmillaryRing(4.4, 'z', 0x5be8ff, 0.15),
];
armillaryRings.forEach((r) => coreGroup.add(r));

/* ---------- shield arc ---------- */
const shieldGeo = new THREE.RingGeometry(SHIELD_INNER, SHIELD_OUTER, 48, 1, -ARC_HALF_WIDTH, ARC_HALF_WIDTH * 2);
const shieldMat = new THREE.MeshBasicMaterial({
  color: 0x8b6bff, transparent: true, opacity: 0.55,
  side: THREE.DoubleSide, blending: THREE.AdditiveBlending
});
const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
scene.add(shieldMesh);

const shieldEdge = new THREE.LineLoop(
  new THREE.EdgesGeometry(shieldGeo, 1),
  new THREE.LineBasicMaterial({ color: 0xc9b8ff, transparent: true, opacity: 0.85 })
);
scene.add(shieldEdge);

/* ---------- enemy "characters" ---------- */
function createDroneMesh() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshBasicMaterial({ color: 0xff5a45 }));
  group.add(body);
  const blades = new THREE.Group();
  const bladeMat = new THREE.MeshBasicMaterial({ color: 0xff8a70, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), bladeMat);
    blade.rotation.z = a;
    blades.add(blade);
  }
  group.add(blades);
  group.userData = { kind: 'drone', maxHp: 1, blades };
  return group;
}

function createCrawlerMesh() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 8), new THREE.MeshBasicMaterial({ color: 0xff8a35 }));
  body.rotation.z = Math.PI / 2;
  group.add(body);
  const segMat = new THREE.MeshBasicMaterial({ color: 0xffa860, transparent: true, opacity: 0.7 });
  for (let i = 0; i < 2; i++) {
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.16 - i * 0.04, 8, 8), segMat);
    seg.position.x = -0.5 - i * 0.3;
    group.add(seg);
  }
  group.userData = { kind: 'crawler', maxHp: 1 };
  return group;
}

function createSentinelMesh() {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.7, 0),
    new THREE.MeshBasicMaterial({ color: 0xffb545, wireframe: true, transparent: true, opacity: 0.9 })
  );
  group.add(shell);
  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
  );
  group.add(eye);
  group.userData = { kind: 'sentinel', maxHp: 2, eye, shell };
  return group;
}

function createPickupMesh() {
  return new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.5, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.95 })
  );
}

/* ---------- shared object pools ---------- */
const projGeo = new THREE.SphereGeometry(0.22, 8, 8);
const particleGeo = new THREE.SphereGeometry(0.09, 4, 4);

let enemies = [];
let pickups = [];
let projectiles = [];
let particles = [];

/* ---------- math helpers ---------- */
function angleWrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function angleDiff(a, b) { return Math.abs(angleWrap(a - b)); }
function posFromPolar(angle, radius) { return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0); }

function disposeObj(obj) {
  scene.remove(obj.mesh);
  obj.mesh.traverse((child) => {
    if (child.isMesh) { child.geometry.dispose(); child.material.dispose(); }
  });
}

function burst(position, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(particleGeo, mat);
    mesh.position.copy(position);
    scene.add(mesh);
    const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, (Math.random() - 0.5) * 0.4).normalize();
    particles.push({ mesh, vel: dir.multiplyScalar(4 + Math.random() * 5), life: 0.5 + Math.random() * 0.3, maxLife: 0.8, alive: true });
  }
}

/* ---------- floating damage numbers (screen-space) ---------- */
function screenPosFromWorld(vec3) {
  const v = vec3.clone().project(camera);
  return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
}
function spawnDamageNumber(worldPos, text, color = '#cdf4ff') {
  const { x, y } = screenPosFromWorld(worldPos);
  const el = document.createElement('div');
  el.className = 'dmg-pop';
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.style.color = color;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 720);
}

// js/main.js — Part 3: state, input, spawning, combat, theme switching, main loop

/* ---------- theme presets (recolors both HUD and the 3D scene) ---------- */
const THEMES = {
  neon:  { bg: 0x04050a, primary: 0x5be8ff, secondary: 0x8b6bff, danger: 0xff3a5e, gold: 0xffd54a },
  solar: { bg: 0x0a0402, primary: 0xff5a3c, secondary: 0xffb020, danger: 0xff2d55, gold: 0xffd54a },
  bio:   { bg: 0x020806, primary: 0x39ff88, secondary: 0x0aff9d, danger: 0xff3860, gold: 0xc6ff3a },
  frost: { bg: 0x050a12, primary: 0x8fd8ff, secondary: 0xe8f7ff, danger: 0xff5577, gold: 0xffe8a3 },
};

function applyTheme(key) {
  const t = THEMES[key] || THEMES.neon;
  document.body.className = key === 'neon' ? '' : `theme-${key}`;
  scene.background.setHex(t.bg);
  scene.fog.color.setHex(t.bg);
  coreWire.material.color.setHex(t.primary);
  coreGlow.material.color.setHex(t.primary);
  coreHalo.material.color.setHex(t.primary);
  shieldMat.color.setHex(t.secondary);
  shieldEdge.material.color.setHex(t.secondary);
  armillaryRings[0].material.color.setHex(t.primary);
  armillaryRings[1].material.color.setHex(t.secondary);
  armillaryRings[2].material.color.setHex(t.primary);
  document.querySelectorAll('.theme-swatch').forEach((el) => {
    el.classList.toggle('active', el.dataset.theme === key);
  });
  state.themeKey = key;
}

/* ---------- game state ---------- */
const state = {
  mode: 'start', score: 0, wave: 1, hp: MAX_HP, shieldAngle: 0,
  enemySpeed: 4.2, waveTotal: 7, waveSpawned: 0, spawnTimer: 0, spawnInterval: 0.9,
  pickupTimer: 12, overchargeTime: 0, fireCooldown: 0, shakeTime: 0,
  waveBannerTime: 0, themeKey: 'neon',
};

/* ---------- input ---------- */
const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, down: false };
function updateShieldAngleFromMouse() {
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  const dx = mouse.x - cx, dy = cy - mouse.y;
  state.shieldAngle = Math.atan2(dy, dx);
}
window.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener('touchmove', (e) => { if (e.touches[0]) { mouse.x = e.touches[0].clientX; mouse.y = e.touches[0].clientY; } }, { passive: true });
window.addEventListener('mousedown', () => { mouse.down = true; });
window.addEventListener('mouseup', () => { mouse.down = false; });
window.addEventListener('touchstart', (e) => { mouse.down = true; if (e.touches[0]) { mouse.x = e.touches[0].clientX; mouse.y = e.touches[0].clientY; } }, { passive: true });
window.addEventListener('touchend', () => { mouse.down = false; });

/* ---------- spawning ---------- */
function pickEnemyKind() {
  const w = state.wave;
  const pool = ['drone', 'drone', 'drone'];
  if (w >= 2) pool.push('crawler', 'crawler');
  if (w >= 4) pool.push('sentinel');
  return pool[Math.floor(Math.random() * pool.length)];
}
function meshForKind(kind) {
  if (kind === 'crawler') return createCrawlerMesh();
  if (kind === 'sentinel') return createSentinelMesh();
  return createDroneMesh();
}
function spawnEnemy() {
  const kind = pickEnemyKind();
  const mesh = meshForKind(kind);
  const angle = Math.random() * Math.PI * 2;
  mesh.position.copy(posFromPolar(angle, SPAWN_RADIUS));
  scene.add(mesh);
  const speedMul = kind === 'crawler' ? 1.35 : kind === 'sentinel' ? 0.75 : 1;
  enemies.push({
    mesh, kind, angle, radius: SPAWN_RADIUS,
    speed: state.enemySpeed * speedMul * (0.9 + Math.random() * 0.2),
    hp: mesh.userData.maxHp, blockedChecked: false, alive: true,
  });
}
function spawnPickup() {
  const angle = Math.random() * Math.PI * 2;
  const mesh = createPickupMesh();
  mesh.position.copy(posFromPolar(angle, SPAWN_RADIUS));
  scene.add(mesh);
  pickups.push({ mesh, angle, radius: SPAWN_RADIUS, speed: state.enemySpeed * 0.55, blockedChecked: false, alive: true });
}
function fireProjectile() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xdfefff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(projGeo, mat);
  mesh.position.copy(posFromPolar(state.shieldAngle, SHIELD_OUTER + 0.4));
  scene.add(mesh);
  projectiles.push({ mesh, angle: state.shieldAngle, radius: SHIELD_OUTER + 0.4, speed: 34, alive: true });
}

/* ---------- UI wiring ---------- */
const hud = document.getElementById('hud');
const startScreen = document.getElementById('start-screen');
const gameoverScreen = document.getElementById('gameover-screen');
const scoreVal = document.getElementById('score-val');
const waveVal = document.getElementById('wave-val');
const hpRing = document.getElementById('hp-ring');
const hpText = document.getElementById('hp-text');
const waveBanner = document.getElementById('wave-banner');
const overchargeTag = document.getElementById('overcharge-tag');
const flashEl = document.getElementById('flash');

document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);
document.querySelectorAll('.theme-swatch').forEach((el) => {
  el.addEventListener('click', () => applyTheme(el.dataset.theme));
});

function clearField() {
  [...enemies, ...pickups, ...projectiles, ...particles].forEach(disposeObj);
  enemies = []; pickups = []; projectiles = []; particles = [];
  document.querySelectorAll('.dmg-pop').forEach((el) => el.remove());
}

function startGame() {
  clearField();
  Object.assign(state, {
    mode: 'playing', score: 0, wave: 1, hp: MAX_HP, enemySpeed: 4.2,
    waveTotal: 7, waveSpawned: 0, spawnTimer: 0, spawnInterval: 0.9,
    pickupTimer: 12, overchargeTime: 0, fireCooldown: 0, shakeTime: 0, waveBannerTime: 1.4,
  });
  startScreen.classList.add('hidden');
  gameoverScreen.classList.add('hidden');
  hud.style.display = 'block';
  waveBanner.textContent = 'WAVE 1';
  waveBanner.style.opacity = '1';
  updateHUD();
  resumeAudio();
  sfx.boot();
  stopDrone();
  startDrone();
}

function endGame() {
  state.mode = 'gameover';
  document.getElementById('final-score').textContent = state.score;
  document.getElementById('final-wave').textContent = state.wave;
  gameoverScreen.classList.remove('hidden');
  hud.style.display = 'none';
  sfx.gameOver();
  stopDrone();
}

function updateHUD() {
  scoreVal.textContent = state.score;
  waveVal.textContent = state.wave;
  const pct = Math.max(0, state.hp / MAX_HP);
  const t = THEMES[state.themeKey] || THEMES.neon;
  let ringColor = `#${t.primary.toString(16).padStart(6, '0')}`;
  if (pct < 0.55) ringColor = `#${t.gold.toString(16).padStart(6, '0')}`;
  if (pct < 0.28) ringColor = `#${t.danger.toString(16).padStart(6, '0')}`;
  hpRing.style.background = `conic-gradient(${ringColor} ${pct * 360}deg, transparent ${pct * 360}deg)`;
  hpRing.style.color = ringColor;
  hpText.textContent = Math.round(state.hp);
}

function beginNextWave() {
  state.wave += 1;
  state.waveTotal = 6 + state.wave * 2;
  state.waveSpawned = 0;
  state.enemySpeed = 4.2 + state.wave * 0.35;
  state.spawnInterval = Math.max(0.28, 0.9 - state.wave * 0.045);
  waveBanner.textContent = `WAVE ${state.wave}`;
  waveBanner.style.opacity = '1';
  state.waveBannerTime = 1.4;
  sfx.waveStart();
}
function flashHit() { flashEl.style.opacity = '0.28'; setTimeout(() => { flashEl.style.opacity = '0'; }, 90); }
function sweep(arr) { const alive = []; for (const o of arr) { if (o.alive) alive.push(o); else disposeObj(o); } return alive; }

/* ---------- main update ---------- */
const clock = new THREE.Clock();

function update(dt) {
  updateShieldAngleFromMouse();
  shieldMesh.rotation.z = state.shieldAngle;
  shieldEdge.rotation.z = state.shieldAngle;

  const overcharged = state.overchargeTime > 0;
  if (overcharged) {
    state.overchargeTime -= dt;
    shieldMat.color.setHex(THEMES[state.themeKey].gold);
    overchargeTag.style.opacity = '1';
  } else {
    shieldMat.color.setHex(THEMES[state.themeKey].secondary);
    overchargeTag.style.opacity = '0';
  }

  const t = performance.now() * 0.001;
  coreGlow.scale.setScalar(1 + Math.sin(t * 2.4) * 0.06);
  coreHalo.scale.setScalar(1 + Math.sin(t * 2.4) * 0.06 * 1.05);
  armillaryRings.forEach((r) => { r.rotation[r.userData.axis] += dt * r.userData.speed; });
  coreGroup.rotation.z += dt * 0.1;
  starfield.rotation.z += dt * 0.004;
  debris.children.forEach((d) => {
    d.rotation.x += dt * d.userData.spin;
    d.rotation.y += dt * d.userData.spin * 0.6;
    d.userData.driftAngle += dt * d.userData.driftSpeed;
    d.position.x = Math.cos(d.userData.driftAngle) * d.userData.driftRadius;
    d.position.y = Math.sin(d.userData.driftAngle) * d.userData.driftRadius;
  });

  // camera parallax toward mouse for depth feel
  const px = (mouse.x / window.innerWidth - 0.5) * 2;
  const py = (mouse.y / window.innerHeight - 0.5) * 2;
  const targetX = camBase.x + px * 1.5;
  const targetY = camBase.y - py * 1.0;
  camera.position.x += (targetX - camera.position.x) * 0.04;
  camera.position.y += (targetY - camera.position.y) * 0.04;

  if (state.mode !== 'playing') { camera.position.z = camBase.z; return; }

  if (state.waveSpawned < state.waveTotal) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) { spawnEnemy(); state.waveSpawned++; state.spawnTimer = state.spawnInterval; }
  }
  state.pickupTimer -= dt;
  if (state.pickupTimer <= 0) { spawnPickup(); state.pickupTimer = 16 + Math.random() * 6; }

  state.fireCooldown -= dt;
  const fireRate = overcharged ? 0.09 : 0.2;
  if (mouse.down && state.fireCooldown <= 0) { fireProjectile(); sfx.fire(); state.fireCooldown = fireRate; }

  for (const en of enemies) {
    if (!en.alive) continue;
    en.radius -= en.speed * dt;
    en.mesh.position.copy(posFromPolar(en.angle, en.radius));
    en.mesh.rotation.y += dt * 2;
    if (en.mesh.userData.blades) en.mesh.userData.blades.rotation.x += dt * 12;
    if (en.mesh.userData.shell) en.mesh.userData.shell.rotation.y -= dt * 1.4;

    if (!en.blockedChecked && en.radius <= SHIELD_OUTER) {
      en.blockedChecked = true;
      const blocked = overcharged || angleDiff(en.angle, state.shieldAngle) <= ARC_HALF_WIDTH;
      if (blocked) {
        en.alive = false;
        burst(en.mesh.position, 0x8b6bff, 8);
        spawnDamageNumber(en.mesh.position, '+10');
        state.score += 10;
        sfx.block();
      }
    }
    if (en.alive && en.radius <= CORE_RADIUS) {
      en.alive = false;
      state.hp -= 12 + state.wave * 0.6;
      state.shakeTime = 0.25;
      flashHit();
      burst(en.mesh.position, 0xff3a5e, 12);
      sfx.coreHit();
      if (state.hp <= 0) { state.hp = 0; endGame(); }
    }
  }

  for (const p of pickups) {
    if (!p.alive) continue;
    p.radius -= p.speed * dt;
    p.mesh.position.copy(posFromPolar(p.angle, p.radius));
    p.mesh.rotation.y += dt * 3;
    if (!p.blockedChecked && p.radius <= SHIELD_OUTER) {
      p.blockedChecked = true;
      const blocked = overcharged || angleDiff(p.angle, state.shieldAngle) <= ARC_HALF_WIDTH;
      if (blocked) { p.alive = false; burst(p.mesh.position, 0xffd54a, 6); }
    }
    if (p.alive && p.radius <= CORE_RADIUS) {
      p.alive = false;
      state.overchargeTime = 6;
      state.score += 40;
      burst(p.mesh.position, 0xffd54a, 16);
      spawnDamageNumber(p.mesh.position, 'OVERCHARGE', '#ffd54a');
      sfx.overcharge();
    }
  }

  for (const pr of projectiles) {
    if (!pr.alive) continue;
    pr.radius += pr.speed * dt;
    pr.mesh.position.copy(posFromPolar(pr.angle, pr.radius));
    if (pr.radius > SPAWN_RADIUS + 2) { pr.alive = false; continue; }
    for (const en of enemies) {
      if (!en.alive) continue;
      if (angleDiff(en.angle, pr.angle) <= HIT_ANGLE_TOL && Math.abs(en.radius - pr.radius) <= HIT_RADIUS_TOL) {
        pr.alive = false;
        en.hp -= 1;
        if (en.hp <= 0) {
          en.alive = false;
          burst(en.mesh.position, 0xff8a5a, 10);
          spawnDamageNumber(en.mesh.position, '+15');
          state.score += 15;
        } else {
          burst(en.mesh.position, 0xffb545, 5);
          spawnDamageNumber(en.mesh.position, 'HIT');
        }
        sfx.kill();
        break;
      }
    }
    if (pr.alive) {
      for (const p of pickups) {
        if (!p.alive) continue;
        if (angleDiff(p.angle, pr.angle) <= HIT_ANGLE_TOL && Math.abs(p.radius - pr.radius) <= HIT_RADIUS_TOL) {
          p.alive = false; pr.alive = false;
          burst(p.mesh.position, 0xffe9a0, 8);
          break;
        }
      }
    }
  }

  for (const pt of particles) {
    pt.life -= dt;
    if (pt.life <= 0) { pt.alive = false; continue; }
    pt.mesh.position.addScaledVector(pt.vel, dt);
    pt.vel.multiplyScalar(0.92);
    pt.mesh.material.opacity = Math.max(0, pt.life / pt.maxLife);
  }

  enemies = sweep(enemies); pickups = sweep(pickups); projectiles = sweep(projectiles); particles = sweep(particles);

  if (state.waveSpawned >= state.waveTotal && enemies.length === 0 && state.mode === 'playing') beginNextWave();

  if (state.shakeTime > 0) {
    state.shakeTime -= dt;
    camera.position.z = camBase.z + (Math.random() - 0.5) * 0.4;
  } else {
    camera.position.z = camBase.z;
  }

  if (state.waveBannerTime > 0) {
    state.waveBannerTime -= dt;
    waveBanner.style.opacity = String(Math.min(1, state.waveBannerTime / 0.5));
  }
  updateHUD();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  composer.render();
}
applyTheme('neon');
animate();