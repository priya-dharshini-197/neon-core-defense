// js/main.js — Neon Core Defense: full build
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { sfx, resumeAudio, startDrone, stopDrone } from './audio.js';

/* ============================================================
   CONSTANTS
   ============================================================ */
const CORE_RADIUS = 2.0;
const SHIELD_INNER = 5.4;
const SHIELD_OUTER = 6.9;
const ARC_HALF_WIDTH = THREE.MathUtils.degToRad(26);
const SPAWN_RADIUS = 21;
const HIT_ANGLE_TOL = THREE.MathUtils.degToRad(7);
const HIT_RADIUS_TOL = 0.9;
const MAX_HP = 100;
const PROGRESS_KEY = 'neonCoreDefense_progress';

/* ============================================================
   PLANETS — the journey
   ============================================================ */
const PLANETS = [
  { id: 'mercury', name: 'MERCURY',       primary: 0xffb066, secondary: 0xff8040, sectorWaves: 3, speedMul: 1.00, spawnMul: 1.00, bossHp: 8,  mapX: 14, mapY: 80 },
  { id: 'venus',   name: 'VENUS',         primary: 0xffd27a, secondary: 0xffb347, sectorWaves: 3, speedMul: 1.08, spawnMul: 0.95, bossHp: 10, mapX: 30, mapY: 58 },
  { id: 'earth',   name: 'EARTH ORBIT',   primary: 0x5be8ff, secondary: 0x8b6bff, sectorWaves: 4, speedMul: 1.14, spawnMul: 0.90, bossHp: 12, mapX: 48, mapY: 40 },
  { id: 'mars',    name: 'MARS',          primary: 0xff5a45, secondary: 0xff8a5a, sectorWaves: 4, speedMul: 1.20, spawnMul: 0.84, bossHp: 14, mapX: 64, mapY: 58 },
  { id: 'belt',    name: 'ASTEROID BELT', primary: 0xb8b8c8, secondary: 0x8888a0, sectorWaves: 5, speedMul: 1.26, spawnMul: 0.72, bossHp: 17, mapX: 78, mapY: 78 },
  { id: 'saturn',  name: 'SATURN',        primary: 0xffe08a, secondary: 0xffd54a, sectorWaves: 5, speedMul: 1.34, spawnMul: 0.64, bossHp: 22, mapX: 88, mapY: 32 },
];

function loadProgress() {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || { cleared: [], highScore: 0 }; }
  catch { return { cleared: [], highScore: 0 }; }
}
function saveProgress() { try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* ignore */ } }
let progress = loadProgress();

/* ============================================================
   RENDERER / SCENE / CAMERA
   ============================================================ */
const canvas = document.createElement('canvas');
document.body.prepend(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070512);
scene.fog = new THREE.FogExp2(0x070512, 0.012);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
const camBase = new THREE.Vector3(0, 0, 34);
camera.position.set(0, 0, 60);
camera.lookAt(0, 0, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.35, 0.55, 0.18);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* ============================================================
   GALAXY BACKDROP
   ============================================================ */
function makeGalaxyDisk() {
  const count = 6000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const armCount = 4;
  const colorInner = new THREE.Color(0x8fe9ff);
  const colorOuter = new THREE.Color(0xaa66ff);
  for (let i = 0; i < count; i++) {
    const radius = Math.random() * 70 + 5;
    const armAngle = (i % armCount) * (Math.PI * 2 / armCount);
    const spin = radius * 0.12;
    const randomOffset = (Math.random() - 0.5) * 0.4 * (radius / 70 + 0.3);
    const angle = armAngle + spin + randomOffset;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = Math.sin(angle) * radius;
    positions[i * 3 + 2] = -40 - Math.random() * 40 + (Math.random() - 0.5) * 6;
    const mixed = colorInner.clone().lerp(colorOuter, Math.min(radius / 70, 1));
    colors[i * 3] = mixed.r; colors[i * 3 + 1] = mixed.g; colors[i * 3 + 2] = mixed.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({ size: 0.5, vertexColors: true, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending });
  const galaxy = new THREE.Points(geo, mat);
  galaxy.rotation.x = 0.9;
  scene.add(galaxy);
  return galaxy;
}
const starfield = makeGalaxyDisk();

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

function makePlanetBG(radius, color, distance, angle, ringed = false) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })));
  group.add(new THREE.Mesh(new THREE.SphereGeometry(radius * 1.15, 24, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending })));
  if (ringed) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 1.5, radius * 2.1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, side: THREE.DoubleSide }));
    ring.rotation.x = Math.PI / 2.4;
    group.add(ring);
  }
  group.position.set(Math.cos(angle) * distance, Math.sin(angle) * distance * 0.4, -60 - Math.random() * 30);
  scene.add(group);
  return group;
}
makePlanetBG(3, 0xff8a5a, 55, 0.6);
makePlanetBG(5, 0xffd54a, 90, 2.3, true);
makePlanetBG(2, 0x8fd8ff, 40, 4.1);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  drawMapLines();
});

/* ============================================================
   CORE / SHIELD
   ============================================================ */
const coreGroup = new THREE.Group();
scene.add(coreGroup);
const coreWire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(CORE_RADIUS, 1)), new THREE.LineBasicMaterial({ color: 0x5be8ff, transparent: true, opacity: 0.9 }));
coreGroup.add(coreWire);
const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(CORE_RADIUS * 0.62, 24, 24), new THREE.MeshBasicMaterial({ color: 0x9fe9ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending }));
coreGroup.add(coreGlow);
const coreHalo = new THREE.Mesh(new THREE.SphereGeometry(CORE_RADIUS * 1.35, 24, 24), new THREE.MeshBasicMaterial({ color: 0x5be8ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending }));
coreGroup.add(coreHalo);

function makeArmillaryRing(radius, axis, color, speed) {
  const geo = new THREE.TorusGeometry(radius, 0.03, 8, 64);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(geo, mat);
  if (axis === 'x') mesh.rotation.x = Math.PI / 2;
  if (axis === 'y') mesh.rotation.y = Math.PI / 2;
  mesh.userData.axis = axis; mesh.userData.speed = speed;
  return mesh;
}
const armillaryRings = [
  makeArmillaryRing(3.4, 'x', 0x5be8ff, 0.35),
  makeArmillaryRing(3.9, 'y', 0x8b6bff, -0.22),
  makeArmillaryRing(4.4, 'z', 0x5be8ff, 0.15),
];
armillaryRings.forEach((r) => coreGroup.add(r));

const shieldGeo = new THREE.RingGeometry(SHIELD_INNER, SHIELD_OUTER, 48, 1, -ARC_HALF_WIDTH, ARC_HALF_WIDTH * 2);
const shieldMat = new THREE.MeshBasicMaterial({ color: 0x8b6bff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
scene.add(shieldMesh);
const shieldEdge = new THREE.LineLoop(new THREE.EdgesGeometry(shieldGeo, 1), new THREE.LineBasicMaterial({ color: 0xc9b8ff, transparent: true, opacity: 0.85 }));
scene.add(shieldEdge);

/* ============================================================
   ENEMY / BOSS MESHES
   ============================================================ */
function createDroneMesh() {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshBasicMaterial({ color: 0xff5a45 })));
  const blades = new THREE.Group();
  const bladeMat = new THREE.MeshBasicMaterial({ color: 0xff8a70, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), bladeMat);
    blade.rotation.z = (i / 3) * Math.PI * 2;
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
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 0), new THREE.MeshBasicMaterial({ color: 0xffb545, wireframe: true, transparent: true, opacity: 0.9 }));
  group.add(shell);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }));
  group.add(eye);
  group.userData = { kind: 'sentinel', maxHp: 2, eye, shell };
  return group;
}
function createPickupMesh() {
  return new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.95 }));
}
function createBoltMesh() {
  return new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshBasicMaterial({ color: 0xff4060, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }));
}
function createBossMesh(planet) {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), new THREE.MeshBasicMaterial({ color: planet.secondary, wireframe: true, transparent: true, opacity: 0.85 }));
  group.add(shell);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 16), new THREE.MeshBasicMaterial({ color: planet.primary, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending }));
  group.add(core);
  const weakMarker = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }));
  weakMarker.position.set(1.9, 0, 0);
  group.add(weakMarker);
  return group;
}

/* ============================================================
   POOLS / STATE ARRAYS
   ============================================================ */
const projGeo = new THREE.SphereGeometry(0.22, 8, 8);
const particleGeo = new THREE.SphereGeometry(0.09, 4, 4);
let enemies = [], pickups = [], projectiles = [], particles = [];
let boss = null;

function angleWrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function angleDiff(a, b) { return Math.abs(angleWrap(a - b)); }
function posFromPolar(angle, radius) { return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0); }
function disposeObj(obj) {
  scene.remove(obj.mesh);
  obj.mesh.traverse((c) => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } });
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
function screenPosFromWorld(vec3) {
  const v = vec3.clone().project(camera);
  return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
}
function spawnDamageNumber(worldPos, text, color = '#cdf4ff') {
  const { x, y } = screenPosFromWorld(worldPos);
  const el = document.createElement('div');
  el.className = 'dmg-pop';
  el.textContent = text;
  el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.color = color;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 720);
}

/* ============================================================
   THEME
   ============================================================ */
const THEMES = {
  neon:  { bg: 0x070512, primary: 0x5be8ff, secondary: 0x8b6bff, danger: 0xff3a5e, gold: 0xffd54a },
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
  document.querySelectorAll('.theme-swatch').forEach((el) => el.classList.toggle('active', el.dataset.theme === key));
  state.themeKey = key;
}

/* ============================================================
   GAME STATE
   ============================================================ */
const state = {
  phase: 'start', score: 0, hp: MAX_HP, shieldAngle: 0,
  planetIndex: 0, sectorWaveIndex: 1,
  enemySpeed: 4.2, waveTotal: 6, waveSpawned: 0, spawnTimer: 0, spawnInterval: 0.9,
  pickupTimer: 14, overchargeTime: 0, fireCooldown: 0, shakeTime: 0, waveBannerTime: 0,
  themeKey: 'neon', camTravel: 0,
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

/* ============================================================
   UI ELEMENTS
   ============================================================ */
const hud = document.getElementById('hud');
const scoreVal = document.getElementById('score-val');
const waveVal = document.getElementById('wave-val');
const hpRing = document.getElementById('hp-ring');
const hpText = document.getElementById('hp-text');
const waveBanner = document.getElementById('wave-banner');
const overchargeTag = document.getElementById('overcharge-tag');
const flashEl = document.getElementById('flash');
const bossHpWrap = document.getElementById('boss-hp-wrap');
const bossHpFill = document.getElementById('boss-hp-fill');
const bossNameEl = document.getElementById('boss-name');
const mapNodes = document.getElementById('map-nodes');
const mapLinesCanvas = document.getElementById('map-lines');
const highscorePopup = document.getElementById('highscore-popup');

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

document.getElementById('start-btn').addEventListener('click', beginRun);
document.getElementById('restart-btn').addEventListener('click', beginRun);
document.getElementById('continue-btn').addEventListener('click', goToMap);
document.querySelectorAll('.theme-swatch').forEach((el) => el.addEventListener('click', () => applyTheme(el.dataset.theme)));
highscorePopup.addEventListener('click', () => highscorePopup.classList.add('hidden'));

/* ============================================================
   STAR MAP
   ============================================================ */
function buildMap() {
  mapNodes.innerHTML = '';
  PLANETS.forEach((p, i) => {
    const cleared = progress.cleared.includes(p.id);
    const unlocked = i === 0 || progress.cleared.includes(PLANETS[i - 1].id);
    const el = document.createElement('div');
    el.className = 'map-node' + (cleared ? ' cleared' : '') + (!unlocked ? ' locked' : '') + (unlocked && !cleared ? ' current' : '');
    el.style.left = p.mapX + '%'; el.style.top = p.mapY + '%';
    el.style.setProperty('--node-color', '#' + p.primary.toString(16).padStart(6, '0'));
    el.innerHTML = `<div class="dot"></div><div class="label">${p.name}</div>`;
    if (unlocked) el.addEventListener('click', () => startPlanet(i));
    mapNodes.appendChild(el);
  });
  drawMapLines();
}
function drawMapLines() {
  const rect = mapLinesCanvas.parentElement.getBoundingClientRect();
  if (rect.width === 0) return;
  mapLinesCanvas.width = rect.width; mapLinesCanvas.height = rect.height;
  const ctx = mapLinesCanvas.getContext('2d');
  ctx.clearRect(0, 0, mapLinesCanvas.width, mapLinesCanvas.height);
  for (let i = 0; i < PLANETS.length - 1; i++) {
    const a = PLANETS[i], b = PLANETS[i + 1];
    const cleared = progress.cleared.includes(a.id);
    const x1 = (a.mapX / 100) * mapLinesCanvas.width, y1 = (a.mapY / 100) * mapLinesCanvas.height;
    const x2 = (b.mapX / 100) * mapLinesCanvas.width, y2 = (b.mapY / 100) * mapLinesCanvas.height;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.strokeStyle = cleared ? 'rgba(255,213,74,0.85)' : 'rgba(140,220,255,0.15)';
    ctx.lineWidth = cleared ? 2 : 1;
    ctx.shadowColor = cleared ? 'rgba(255,213,74,0.9)' : 'transparent';
    ctx.shadowBlur = cleared ? 8 : 0;
    ctx.stroke();
  }
}
function goToMap() {
  state.phase = 'map';
  hud.style.display = 'none';
  bossHpWrap.classList.add('hidden');
  applyTheme(state.themeKey);
  stopDrone();
  buildMap();
  showScreen('map-screen');
}

/* ============================================================
   RUN FLOW
   ============================================================ */
function clearField() {
  [...enemies, ...pickups, ...projectiles, ...particles].forEach(disposeObj);
  enemies = []; pickups = []; projectiles = []; particles = [];
  if (boss) { disposeObj(boss); boss = null; }
  document.querySelectorAll('.dmg-pop').forEach((el) => el.remove());
}

function beginRun() {
  clearField();
  state.score = 0;
  state.hp = MAX_HP;
  resumeAudio();
  sfx.boot();
  goToMap();
}

function startPlanet(i) {
  clearField();
  state.planetIndex = i;
  state.phase = 'playing';
  state.sectorWaveIndex = 1;
  const p = PLANETS[i];
  state.enemySpeed = 4.2 * p.speedMul;
  state.spawnInterval = 0.9 * p.spawnMul;
  state.waveTotal = 5 + state.sectorWaveIndex * 2;
  state.waveSpawned = 0;
  state.spawnTimer = 0;
  state.pickupTimer = 14;
  state.overchargeTime = 0;
  state.fireCooldown = 0;
  scene.fog.color.setHex(p.primary);
  armillaryRings[2].material.color.setHex(p.primary);
  waveVal.textContent = p.name;
  hud.style.display = 'block';
  showScreen('map-screen'); // stays hidden immediately after via class below
  document.getElementById('map-screen').classList.add('hidden');
  document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
  waveBanner.textContent = `WAVE 1 / ${p.sectorWaves}`;
  waveBanner.style.opacity = '1';
  state.waveBannerTime = 1.4;
  state.camTravel = 1.0;
  resumeAudio();
  stopDrone();
  startDrone();
  sfx.waveStart();
}

function beginNextMiniWave() {
  const p = PLANETS[state.planetIndex];
  state.sectorWaveIndex += 1;
  state.waveSpawned = 0;
  state.waveTotal = 5 + state.sectorWaveIndex * 2;
  state.spawnInterval = Math.max(0.25, 0.9 * p.spawnMul - state.sectorWaveIndex * 0.05);
  waveBanner.textContent = `WAVE ${state.sectorWaveIndex} / ${p.sectorWaves}`;
  waveBanner.style.opacity = '1';
  state.waveBannerTime = 1.4;
  sfx.waveStart();
}

function startBossFight() {
  const p = PLANETS[state.planetIndex];
  state.phase = 'boss';
  const mesh = createBossMesh(p);
  scene.add(mesh);
  boss = { mesh, angle: 0, radius: SHIELD_OUTER + 2.6, weakOffset: 0, hp: p.bossHp, maxHp: p.bossHp, fireTimer: 2.2, alive: true };
  bossHpWrap.classList.remove('hidden');
  bossNameEl.textContent = p.name + ' SENTINEL';
  updateBossHp();
  waveBanner.textContent = 'BOSS INCOMING';
  waveBanner.style.opacity = '1';
  state.waveBannerTime = 1.6;
  sfx.waveStart();
}
function updateBossHp() {
  if (!boss) return;
  bossHpFill.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100) + '%';
}
function spawnBossBolt() {
  const mesh = createBoltMesh();
  mesh.position.copy(posFromPolar(boss.angle, boss.radius));
  scene.add(mesh);
  enemies.push({ mesh, kind: 'bolt', angle: boss.angle, radius: boss.radius, speed: state.enemySpeed * 1.1, hp: 1, blockedChecked: false, alive: true });
}

function defeatBoss() {
  const p = PLANETS[state.planetIndex];
  disposeObj(boss); boss = null;
  bossHpWrap.classList.add('hidden');
  if (!progress.cleared.includes(p.id)) { progress.cleared.push(p.id); saveProgress(); }
  state.hp = Math.min(MAX_HP, state.hp + MAX_HP * 0.3);
  document.getElementById('sector-clear-name').textContent = p.name + ' SECURED';
  document.getElementById('sector-score').textContent = state.score;
  showScreen('sector-clear-screen');
  state.phase = 'sectorClear';
  hud.style.display = 'none';
  stopDrone();
  sfx.sectorClear();
  checkHighScore();
}

function endGame() {
  state.phase = 'gameover';
  document.getElementById('final-score').textContent = state.score;
  document.getElementById('final-wave').textContent = PLANETS[state.planetIndex].name;
  showScreen('gameover-screen');
  hud.style.display = 'none';
  bossHpWrap.classList.add('hidden');
  sfx.gameOver();
  stopDrone();
  checkHighScore();
}

function checkHighScore() {
  if (state.score > progress.highScore) {
    progress.highScore = state.score;
    saveProgress();
    document.getElementById('hs-score-val').textContent = state.score;
    highscorePopup.classList.remove('hidden');
    sfx.highscore();
    setTimeout(() => highscorePopup.classList.add('hidden'), 3200);
  }
}

function updateHUD() {
  scoreVal.textContent = state.score;
  const pct = Math.max(0, state.hp / MAX_HP);
  const t = THEMES[state.themeKey] || THEMES.neon;
  let ringColor = `#${t.primary.toString(16).padStart(6, '0')}`;
  if (pct < 0.55) ringColor = `#${t.gold.toString(16).padStart(6, '0')}`;
  if (pct < 0.28) ringColor = `#${t.danger.toString(16).padStart(6, '0')}`;
  hpRing.style.background = `conic-gradient(${ringColor} ${pct * 360}deg, transparent ${pct * 360}deg)`;
  hpRing.style.color = ringColor;
  hpText.textContent = Math.round(state.hp);
}
function flashHit() { flashEl.style.opacity = '0.28'; setTimeout(() => { flashEl.style.opacity = '0'; }, 90); }
function sweep(arr) { const alive = []; for (const o of arr) { if (o.alive) alive.push(o); else disposeObj(o); } return alive; }

/* ============================================================
   MAIN UPDATE
   ============================================================ */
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
  starfield.rotation.z += dt * 0.01;
  debris.children.forEach((d) => {
    d.rotation.x += dt * d.userData.spin;
    d.rotation.y += dt * d.userData.spin * 0.6;
    d.userData.driftAngle += dt * d.userData.driftSpeed;
    d.position.x = Math.cos(d.userData.driftAngle) * d.userData.driftRadius;
    d.position.y = Math.sin(d.userData.driftAngle) * d.userData.driftRadius;
  });

  // camera travel: dolly in when entering a level, gentle parallax otherwise
  if (state.camTravel > 0) {
    state.camTravel = Math.max(0, state.camTravel - dt * 0.9);
    const ease = 1 - Math.pow(state.camTravel, 2);
    camera.position.z = 60 - ease * (60 - camBase.z);
    camera.position.x = camBase.x; camera.position.y = camBase.y;
  } else if (state.phase === 'playing' || state.phase === 'boss') {
    const px = (mouse.x / window.innerWidth - 0.5) * 2;
    const py = (mouse.y / window.innerHeight - 0.5) * 2;
    camera.position.x += (camBase.x + px * 1.5 - camera.position.x) * 0.04;
    camera.position.y += (camBase.y - py * 1.0 - camera.position.y) * 0.04;
  } else {
    camera.position.x += (camBase.x - camera.position.x) * 0.03;
    camera.position.y += (camBase.y - camera.position.y) * 0.03;
    camera.position.z += (camBase.z + 6 - camera.position.z) * 0.02;
  }

  if (state.phase !== 'playing' && state.phase !== 'boss') return;

  // spawning (only during regular mini-waves)
  if (state.phase === 'playing' && state.waveSpawned < state.waveTotal) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) { spawnEnemy(); state.waveSpawned++; state.spawnTimer = state.spawnInterval; }
  }
  state.pickupTimer -= dt;
  if (state.pickupTimer <= 0) { spawnPickup(); state.pickupTimer = 16 + Math.random() * 6; }

  // firing
  state.fireCooldown -= dt;
  const fireRate = overcharged ? 0.09 : 0.2;
  if (mouse.down && state.fireCooldown <= 0) { fireProjectile(); sfx.fire(); state.fireCooldown = fireRate; }

  // boss behavior
  if (state.phase === 'boss' && boss && boss.alive) {
    boss.angle += dt * 0.35;
    boss.weakOffset += dt * 0.9;
    boss.mesh.position.copy(posFromPolar(boss.angle, boss.radius));
    boss.mesh.rotation.z = boss.weakOffset;
    boss.fireTimer -= dt;
    if (boss.fireTimer <= 0) { boss.fireTimer = 2.3; spawnBossBolt(); }
  }

  // enemies
  for (const en of enemies) {
    if (!en.alive) continue;
    en.radius -= en.speed * dt;
    en.mesh.position.copy(posFromPolar(en.angle, en.radius));
    en.mesh.rotation.y += dt * 2;
    if (en.mesh.userData && en.mesh.userData.blades) en.mesh.userData.blades.rotation.x += dt * 12;
    if (en.mesh.userData && en.mesh.userData.shell) en.mesh.userData.shell.rotation.y -= dt * 1.4;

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
      state.hp -= (en.kind === 'bolt' ? 8 : 12) + state.planetIndex * 1.2;
      state.shakeTime = 0.25;
      flashHit();
      burst(en.mesh.position, 0xff3a5e, 12);
      sfx.coreHit();
      if (state.hp <= 0) { state.hp = 0; endGame(); }
    }
  }

  // pickups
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

  // projectiles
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
    if (pr.alive && boss && boss.alive && angleDiff(boss.angle, pr.angle) <= HIT_ANGLE_TOL && Math.abs(boss.radius - pr.radius) <= HIT_RADIUS_TOL) {
      pr.alive = false;
      const weakExposed = angleDiff(angleWrap(boss.weakOffset), 0) < 0.4;
      if (weakExposed) {
        boss.hp -= 1;
        updateBossHp();
        burst(boss.mesh.position, 0xffffff, 10);
        spawnDamageNumber(boss.mesh.position, 'WEAK POINT!', '#fff8e0');
        sfx.bossHit();
        state.score += 25;
        if (boss.hp <= 0) { boss.alive = false; defeatBoss(); }
      } else {
        burst(boss.mesh.position, 0x555566, 4);
        spawnDamageNumber(boss.mesh.position, 'BLOCKED');
        sfx.bossMiss();
      }
    }
  }

  // particles
  for (const pt of particles) {
    pt.life -= dt;
    if (pt.life <= 0) { pt.alive = false; continue; }
    pt.mesh.position.addScaledVector(pt.vel, dt);
    pt.vel.multiplyScalar(0.92);
    pt.mesh.material.opacity = Math.max(0, pt.life / pt.maxLife);
  }

  enemies = sweep(enemies); pickups = sweep(pickups); projectiles = sweep(projectiles); particles = sweep(particles);

  if (state.phase === 'playing' && state.waveSpawned >= state.waveTotal && enemies.length === 0) {
    const p = PLANETS[state.planetIndex];
    if (state.sectorWaveIndex < p.sectorWaves) beginNextMiniWave();
    else startBossFight();
  }

  if (state.shakeTime > 0) {
    state.shakeTime -= dt;
    camera.position.z += (Math.random() - 0.5) * 0.3;
  }
  if (state.waveBannerTime > 0) {
    state.waveBannerTime -= dt;
    waveBanner.style.opacity = String(Math.min(1, state.waveBannerTime / 0.5));
  }
  updateHUD();
}

function spawnEnemy() {
  const w = state.sectorWaveIndex;
  const pool = ['drone', 'drone', 'drone'];
  if (w >= 2) pool.push('crawler', 'crawler');
  if (w >= 4) pool.push('sentinel');
  const kind = pool[Math.floor(Math.random() * pool.length)];
  const mesh = kind === 'crawler' ? createCrawlerMesh() : kind === 'sentinel' ? createSentinelMesh() : createDroneMesh();
  const angle = Math.random() * Math.PI * 2;
  mesh.position.copy(posFromPolar(angle, SPAWN_RADIUS));
  scene.add(mesh);
  const speedMul = kind === 'crawler' ? 1.35 : kind === 'sentinel' ? 0.75 : 1;
  enemies.push({ mesh, kind, angle, radius: SPAWN_RADIUS, speed: state.enemySpeed * speedMul * (0.9 + Math.random() * 0.2), hp: mesh.userData.maxHp, blockedChecked: false, alive: true });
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

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  composer.render();
}
applyTheme('neon');
animate();
