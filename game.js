import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import pins from './assets/pins.json';
import layout from './assets/playfield-layout.json';
import {
  createRoundConfig,
  createSeed,
  isValidRoundConfig,
  settleSlot,
} from './round.js';
import {
  SKIN_CATALOG,
  createSkinState,
  equipSkin,
  getSkin,
  purchaseSkin,
} from './skins.js';
import {openLeaderboard, showAchievements, submitScore, syncProgress, unlockAchievement} from './taptap-bridge.js';

const el = id => document.getElementById(id);
const launch = el('launch');
const chargeBar = document.querySelector('.charge');
const host = el('scene');
const roundStatus = el('round-status');
const settingsDock = document.querySelector('.settings-dock');
const settingsToggle = el('settings-toggle');
const settingsPanel = el('settings-panel');
const skinShop = el('skin-shop');
const skinShopClose = el('skin-shop-close');
const skinPoints = el('skin-points');
const skinList = el('skin-list');
const today = new Date().toLocaleDateString('en-CA');

const pocketCount = Number.isInteger(layout.pocketCount) ? layout.pocketCount : 12;
const radius = .147;
const pocketLeft = -2.98, pocketPitch = 5.2 / pocketCount;
const turnCenterX = layout.laneX - layout.turnRadius;
const turnTop = layout.turnStart - layout.turnRadius;
const turnArc = Math.PI / 2 * layout.turnRadius;
const turnLength = turnArc + turnCenterX - layout.turnExitX;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
function read(key, fallback = 0) { try { const value = localStorage.getItem(key); return value === null ? fallback : Number(value) || 0; } catch { return fallback; } }
function save(key, value) { try { localStorage.setItem(key, value); } catch {} }
function readObject(key, fallback = null) { try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); } catch { return fallback; } }
function saveObject(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
function readString(key, fallback = '') { try { const value = localStorage.getItem(key); return value === null ? fallback : value; } catch { return fallback; } }
let best = read('standard-earned-cards'), muted = !!read('bluearc-muted');
let balance = read('standard-balance', 200);
let cards = read('standard-cards'), near = false, message = '先投入钢珠';
let score = read('standard-earned-balls'), stock = 0, hits = 0, state = 'loading', charge = 0, started = 0;
let audio, x, z, vx, vz, channel, renderer, lastHit = 0;
let plunger, spring, plungerRest;
let launchDistance, launchSpeed, landingSlot, stalledFor;
const roundStorageKey = 'standard-round-config';
const ownedSkinsStorageKey = 'standard-owned-skins';
const equippedSkinStorageKey = 'standard-equipped-skin';
let skinState = createSkinState({
  ownedIds: readObject(ownedSkinsStorageKey, ['silver']),
  equippedId: readString(equippedSkinStorageKey, 'silver'),
});
let settingsOpen = false;
let skinShopOpen = false;
const storedRound = readObject(roundStorageKey);
let activeRound = isValidRoundConfig(storedRound, pocketCount) ? storedRound : null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, .5, 50);
const cabinetBounds = new THREE.Box3();
scene.environmentIntensity = .36;
scene.environmentRotation.x = .34;
scene.add(new THREE.HemisphereLight(0xfff4e1, 0x514267, .55));
const key = new THREE.DirectionalLight(0xfff1d6, 3.05);
key.position.set(-5, 6, -4);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, {left:-6, right:6, top:5.5, bottom:-5.5, near:.5, far:18});
key.shadow.camera.updateProjectionMatrix();
key.shadow.normalBias = .018;
key.shadow.radius = 1.6;
scene.add(key);
const rim = new THREE.PointLight(0xcfeaff, 36);
rim.position.set(3.9, 3.65, -3.2);
scene.add(rim);
const initialBallSkin = getSkin(skinState.equippedId) ?? getSkin('silver');
const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.MeshStandardMaterial({
  color: initialBallSkin.material.color,
  metalness: .95,
  roughness: .16,
  envMapIntensity: 1.45,
}));
scene.add(ball);
ball.castShadow = true;
applyBallSkin();
const flashes = [];
const pinMeshes = [];
const pocketLensGeometry = new THREE.CylinderGeometry(.092, .092, .025, 32);
const pocketLensMaterial = new THREE.MeshBasicMaterial({
  color: 0xff174d,
  depthTest: false,
  depthWrite: false,
});
const pocketDarkMaterial = new THREE.MeshStandardMaterial({
  color: 0x130e13,
  emissive: 0x030204,
  emissiveIntensity: .15,
  metalness: .35,
  roughness: .38,
});
const dynamicPocketLenses = new THREE.Group();
const dynamicPocketLabels = new THREE.Group();
scene.add(dynamicPocketLenses, dynamicPocketLabels);
const labelTextures = new Map();
let widthScale = 1;

function preparePinMesh(mesh) {
  // The GLB batches parts by material, so store a pivot for each pin vertex.
  const partBounds = {
    'Satin stainless steel': [.102, .207, .046, .253],
    'Satin brass': [.053, .207, .039, .206],
    'Turned brass pin': [.076, 0, .059, .201],
    'Bumper rubber': [0, .195, .073, .175],
    'Polished bumper cap': [0, .175, .168, .322],
  }[mesh.material.name];
  if (!partBounds || mesh.name === 'PlungerHead' || mesh.name === 'LauncherSpring') return;

  const positions = mesh.geometry.attributes.position;
  const vertices = [];
  const point = new THREE.Vector3();
  const [pegRadius, bumperRadius, minY, maxY] = partBounds;
  for (let i = 0; i < positions.count; i++) {
    const originalX = positions.getX(i);
    point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
    if (point.y < minY || point.y > maxY) continue;
    const pin = pins.find(([px, pz, pr]) => {
      const partRadius = pr > .1 ? bumperRadius : pegRadius;
      return partRadius && Math.hypot(point.x - px, point.z - pz) < partRadius + .001;
    });
    if (pin) vertices.push([i, originalX, (pin[0] - mesh.matrixWorld.elements[12]) / mesh.matrixWorld.elements[0]]);
  }
  if (vertices.length) pinMeshes.push({positions, vertices});
}

function getMultiplierTexture(multiplier) {
  if (labelTextures.has(multiplier)) return labelTextures.get(multiplier);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c31342';
  ctx.strokeStyle = '#ffe9a8';
  ctx.lineWidth = 7;
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(3, 3, canvas.width - 6, canvas.height - 6, 14);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(3, 3, canvas.width - 6, canvas.height - 6);
  }
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#5b061c';
  ctx.shadowBlur = 4;
  ctx.font = '900 54px Consolas, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(multiplier + 'x', canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  labelTextures.set(multiplier, texture);
  return texture;
}

function updatePocketIndicatorScale() {
  for (const lens of dynamicPocketLenses.children) lens.scale.x = 1 / widthScale;
  for (const label of dynamicPocketLabels.children) {
    label.scale.x = .38 / widthScale;
    label.scale.y = .17;
  }
}

function renderPocketIndicators() {
  for (const label of dynamicPocketLabels.children) label.material.dispose();
  dynamicPocketLenses.clear();
  dynamicPocketLabels.clear();
  if (!activeRound || activeRound.needsNewRound) return;
  for (const {index, multiplier} of activeRound.slots) {
    const center = pocketLeft + (index + .5) * pocketPitch;
    const lens = new THREE.Mesh(pocketLensGeometry, pocketLensMaterial);
    lens.position.set(center, .25, 3.52);
    lens.castShadow = false;
    lens.receiveShadow = true;
    lens.renderOrder = 5;
    dynamicPocketLenses.add(lens);

    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getMultiplierTexture(multiplier),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }));
    label.position.set(center, .40, 3.52);
    label.renderOrder = 10;
    dynamicPocketLabels.add(label);
  }
  updatePocketIndicatorScale();
}

function updateRoundStatus() {
  if (!activeRound) {
    roundStatus.hidden = true;
    roundStatus.textContent = '';
    return;
  }
  roundStatus.hidden = false;
  if (activeRound.needsNewRound) {
    roundStatus.textContent = '下一轮待生成 · 按 GO 点亮新红槽';
    return;
  }
  const multipliers = activeRound.slots.map(({multiplier}) => multiplier + 'x').join(' · ');
  roundStatus.textContent = `第 ${activeRound.roundId} 轮 · 红槽 ${activeRound.slots.length} 个 · ${multipliers}`;
}

function persistRound() {
  if (activeRound) saveObject(roundStorageKey, activeRound);
}

function startRound() {
  const wasNewRound = !activeRound || activeRound.needsNewRound;
  if (!activeRound || activeRound.needsNewRound) {
    const nextRoundId = activeRound ? activeRound.roundId + 1 : 1;
    activeRound = createRoundConfig({roundId: nextRoundId, seed: createSeed(), pocketCount});
  }
  if (wasNewRound && activeRound.roundId === 1) unlockAchievement('firstRound');
  persistRound();
  renderPocketIndicators();
  updateRoundStatus();
}

function finishRound() {
  if (!activeRound || stock) return;
  activeRound = {...activeRound, needsNewRound: true};
  persistRound();
  renderPocketIndicators();
  updateRoundStatus();
}

function neutralizeStaticPocketLenses(root) {
  root.traverse(object => {
    if (!object.isMesh || Array.isArray(object.material)) return;
    if (object.material?.name === 'Red pocket lens') object.material = pocketDarkMaterial;
  });
}

// Print the lettering on the enamel so the ball and bumpers pass in front of it.
function addTableMark() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 224;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#24314a';
  ctx.font = '900 138px "Microsoft YaHei UI", sans-serif';
  ctx.fillText('弹珠机大师', 384, 131);
  ctx.font = 'bold 60px Consolas, monospace';
  ctx.fillText('MARBLE MASTER', 384, 210);

  const print = new THREE.CanvasTexture(canvas);
  print.colorSpace = THREE.SRGBColorSpace;
  const mark = new THREE.Mesh(
    new THREE.PlaneGeometry(2.95, .86),
    new THREE.MeshBasicMaterial({ map: print, transparent: true, depthWrite: false }),
  );
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(-.38, .054, -3.87);
  scene.add(mark);
}

function resize() {
  const width = host.clientWidth, height = host.clientHeight;
  if (!width || !height || cabinetBounds.isEmpty()) return;

  const tilt = THREE.MathUtils.degToRad(near ? 36 : 30);
  const distance = near ? 19 : 22;
  camera.position.set(0, Math.cos(tilt) * distance, Math.sin(tilt) * distance);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.aspect = width / height;
  camera.zoom = 1;
  camera.clearViewOffset();

  // Fit the projected cabinet corners, including the deeper front edge.
  const projection = new THREE.Matrix4().multiplyMatrices(
    camera.projectionMatrix, camera.matrixWorldInverse,
  );
  const bounds = cabinetBounds.clone().applyMatrix4(projection);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  // The close view can crop the outer casting, but keeps both rails in frame.
  const widthFill = near ? 1.045 : .97;
  const maxZoomX = 2 * widthFill / size.x;
  camera.zoom = Math.min(maxZoomX, 2 * .98 / size.y);

  // Widen the projection up to the rail limit, keeping the ball round.
  const targetScaleX = parseFloat(getComputedStyle(host).getPropertyValue('--cabinet-width-scale')) || 1;
  widthScale = Math.min(targetScaleX, maxZoomX / camera.zoom);
  const viewWidth = width / widthScale;
  camera.setViewOffset(width, height, (width - viewWidth) / 2, -center.y * camera.zoom * height / 2, viewWidth, height);
  ball.scale.x = 1 / widthScale;
  for (const {positions, vertices} of pinMeshes) {
    for (const [i, x, pivot] of vertices) positions.setX(i, pivot + (x - pivot) / widthScale);
    positions.needsUpdate = true;
  }
  renderer.setSize(width, height, false);
  updatePocketIndicatorScale();
}
function sound(freq, volume, duration, slide = .55) {
  if (!audio || muted || audio.state !== 'running') return;
  const time = audio.currentTime, tone = audio.createOscillator(), gain = audio.createGain();
  tone.type = 'sine'; tone.frequency.setValueAtTime(freq, time);
  tone.frequency.exponentialRampToValueAtTime(freq * slide, time + duration);
  gain.gain.setValueAtTime(volume, time);
  gain.gain.exponentialRampToValueAtTime(.001, time + duration);
  tone.connect(gain).connect(audio.destination);
  tone.start(time); tone.stop(time + duration);
}
function unlock() {
  if (muted || !window.AudioContext) return;
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
}
function digits(value, places = 4) { return String(value).padStart(places, '0'); }
function persistSkinState() {
  saveObject(ownedSkinsStorageKey, skinState.ownedIds);
  save(equippedSkinStorageKey, skinState.equippedId);
}
function applyBallSkin(skinId = skinState.equippedId) {
  const skin = getSkin(skinId);
  if (!skin || skin.type !== 'marble' || !skinState.ownedIds.includes(skin.id)) return false;
  const material = skin.material ?? {};
  if (Number.isFinite(material.color)) ball.material.color.setHex(material.color);
  if (Number.isFinite(material.metalness)) ball.material.metalness = material.metalness;
  if (Number.isFinite(material.roughness)) ball.material.roughness = material.roughness;
  if (Number.isFinite(material.envMapIntensity)) ball.material.envMapIntensity = material.envMapIntensity;
  return true;
}
function renderSkinShop() {
  skinPoints.textContent = String(score);
  skinList.replaceChildren();
  for (const skin of SKIN_CATALOG.filter(item => item.type === 'marble')) {
    const owned = skinState.ownedIds.includes(skin.id);
    const equipped = skinState.equippedId === skin.id;
    const option = document.createElement('article');
    option.className = 'skin-option';
    option.setAttribute('aria-current', String(equipped));

    const preview = document.createElement('span');
    preview.className = 'skin-preview';
    preview.style.setProperty('--skin-color', '#' + skin.material.color.toString(16).padStart(6, '0'));
    preview.setAttribute('aria-hidden', 'true');

    const copy = document.createElement('span');
    copy.className = 'skin-option-copy';
    const name = document.createElement('strong');
    name.textContent = skin.name;
    const status = document.createElement('small');
    status.textContent = equipped ? '当前使用' : owned ? '已拥有' : `${skin.price} 积分`;
    copy.append(name, status);

    const action = document.createElement('button');
    action.dataset.skinId = skin.id;
    if (equipped) {
      action.textContent = '使用中';
      action.disabled = true;
      action.setAttribute('aria-label', `${skin.name} 使用中`);
    } else if (owned) {
      action.textContent = '使用';
      action.dataset.skinAction = 'equip';
      action.setAttribute('aria-label', `使用${skin.name}弹珠皮肤`);
    } else {
      action.textContent = `兑换 ${skin.price}`;
      action.dataset.skinAction = 'purchase';
      action.disabled = score < skin.price;
      if (action.disabled) action.title = `还需要 ${skin.price - score} 积分`;
      action.setAttribute('aria-label', `兑换${skin.name}弹珠皮肤，需要 ${skin.price} 积分`);
    }
    option.append(preview, copy, action);
    skinList.append(option);
  }
}
function openSettings() {
  settingsOpen = true;
  skinShopOpen = false;
  settingsPanel.hidden = false;
  skinShop.hidden = true;
  settingsToggle.setAttribute('aria-expanded', 'true');
  settingsToggle.setAttribute('aria-label', '关闭设置');
}
function closeSkinShop() {
  skinShopOpen = false;
  skinShop.hidden = true;
  if (settingsOpen) {
    settingsPanel.hidden = false;
    el('skin').focus();
  }
}
function openSkinShop() {
  settingsOpen = true;
  skinShopOpen = true;
  settingsPanel.hidden = true;
  skinShop.hidden = false;
  settingsToggle.setAttribute('aria-expanded', 'true');
  settingsToggle.setAttribute('aria-label', '关闭设置');
  renderSkinShop();
  skinShopClose.focus();
}
function closeSettings(restoreFocus = true) {
  settingsOpen = false;
  skinShopOpen = false;
  settingsPanel.hidden = true;
  skinShop.hidden = true;
  settingsToggle.setAttribute('aria-expanded', 'false');
  settingsToggle.setAttribute('aria-label', '打开设置');
  if (restoreFocus) settingsToggle.focus();
}
function update() {
  el('score').value = digits(score); el('best').value = best; el('stock').value = digits(stock, 2);
  el('balance').textContent = balance; el('cards').textContent = cards;
  el('instruction').textContent = message;
  updateRoundStatus();
  el('sound').textContent = muted ? '音效 · 关' : '音效 · 开';
  el('sound').setAttribute('aria-pressed', String(!muted));
  launch.disabled = state !== 'armed' && state !== 'charging';
  el('insert').disabled = state !== 'ready' || balance < 1 || stock >= 10;
  el('go').disabled = state !== 'ready' || stock < 1;
  el('daily').disabled = !!read('standard-daily-' + today);
  el('daily').querySelector('small').textContent = el('daily').disabled ? '今日已领取' : '+200 白球';
  el('exchange').disabled = cards < 1;
  document.querySelectorAll('.lamps i').forEach(lamp => lamp.classList.toggle('on', stock >= Number(lamp.textContent)));
  renderSkinShop();
}
function persist() {
  save('standard-balance', balance); save('standard-cards', cards);
  save('standard-earned-balls', score); save('standard-earned-cards', best);
  save('standard-loaded', stock);
  persistSkinState();
  persistRound();
  syncProgress({balance, cards, score, best, stock, skinState, activeRound});
}
function ready() {
  state = 'ready'; x = layout.laneX; z = 3.69; charge = 0;
  el('overlay').hidden = true;
  update();
}
function begin() {
  if (state !== 'armed') return;
  unlock(); state = 'charging'; started = performance.now(); update();
}
function release(cancel = false) {
  if (state !== 'charging') return;
  if (cancel) { state = 'armed'; charge = 0; update(); return; }
  const power = Math.max(.13, charge);
  z += charge * .20;
  launchDistance = layout.turnStart - z;
  launchSpeed = 8 + 11 * power;
  landingSlot = null;
  stalledFor = 0;
  channel = true; hits = 0;
  stock--; state = 'playing'; charge = 0; message = '弹珠滚动中'; persist();
  sound(160, .17, .25, .36); update();
}
function impact(px, pz, big, speed) {
  const now = performance.now();
  if (now - lastHit < 34) return;
  lastHit = now; hits++;
  sound((big ? 660 : 1150) + (hits % 5) * 105, Math.min(.1, .025 + speed * .009), big ? .27 : .12, .82);
  if (big) navigator.vibrate?.(13);
  if (reduced) return;
  const ripple = new THREE.Mesh(new THREE.RingGeometry(.22,.26,24), new THREE.MeshBasicMaterial({color:big ? 0xffba5a : 0x67eaff, transparent:true, depthWrite:false}));
  ripple.rotation.x = -Math.PI / 2; ripple.position.set(px,.41,pz);
  scene.add(ripple); flashes.push({ripple, life:1});
}
function slotAt(position) {
  return THREE.MathUtils.clamp(Math.floor((position - pocketLeft) / pocketPitch), 0, pocketCount - 1);
}
function pocket(index) {
  state = 'settling';
  const {multiplier, reward, card: cardWon} = settleSlot(activeRound, index);
  if (reward > 0) {
    balance += reward;
    score += reward;
    if (cardWon) { cards++; best++; }
    if (cardWon) unlockAchievement('card10');
    if (multiplier >= 5) unlockAchievement('multiplier5');
    if (score >= 100) unlockAchievement('score100');
    if (score >= 1000) unlockAchievement('score1000');
    submitScore(score);
    persist();
    el('toast').textContent = '奖励 +' + multiplier + ' 珠 · ' + multiplier + 'x' + (cardWon ? ' · +1 卡' : '');
    sound(cardWon ? 1046 : 783, .14, .48, 1.33);
  } else {
    el('toast').textContent = '落入黑洞，无奖励';
  }
  update();
  setTimeout(() => {
    el('toast').textContent = '';
    message = stock ? '按住拉杆，松手发射' : '先投入钢珠';
    if (!stock) finishRound();
    ready();
    if (stock) { state = 'armed'; update(); }
  }, 800);
}
function step(dt) {
  if (channel) {
    launchDistance += launchSpeed * dt;
    if (launchDistance < 0) {
      z = layout.turnStart - launchDistance;
    } else if (launchDistance < turnArc) {
      const angle = launchDistance / layout.turnRadius;
      x = turnCenterX + layout.turnRadius * Math.cos(angle);
      z = layout.turnStart - layout.turnRadius * Math.sin(angle);
    } else {
      x = turnCenterX - (Math.min(launchDistance, turnLength) - turnArc);
      z = turnTop;
      if (launchDistance >= turnLength) {
        vx = -2.2 - launchSpeed * .20;
        vz = .7 + launchSpeed * .06;
        channel = false;
      }
    }
    return;
  }
  if (landingSlot !== null) {
    const center = pocketLeft + (landingSlot + .5) * pocketPitch;
    x = THREE.MathUtils.lerp(x, center, 1 - Math.exp(-18 * dt));
    z += vz * dt;
    if (z >= 4.36) pocket(landingSlot);
    return;
  }
  const previousX = x, previousZ = z;
  vz += 5.4 * dt; vx *= Math.exp(-.21 * dt); vz *= Math.exp(-.12 * dt);
  x += vx * dt; z += vz * dt;
  const right = layout.dividerX - .07 - radius;
  if (x < -2.86 || x > right) {
    vx = (x < -2.86 ? 1 : -1) * Math.abs(vx) * .79;
    x = THREE.MathUtils.clamp(x, -2.86, right);
  }
  if (z < -4.34) { z = -4.34; vz = Math.abs(vz) * .74; }
  let touchedPin = false;
  for (const [px, pz, pr] of pins) {
    const dx = (x - px) * widthScale, dz = z - pz, limit = radius + pr;
    const distance = Math.hypot(dx,dz);
    if (distance >= limit || distance < 1e-6) continue;
    touchedPin = true;
    const nx = dx / distance, nz = dz / distance, normal = vx * widthScale * nx + vz * nz;
    x = px + nx * limit / widthScale; z = pz + nz * limit;
    if (normal < -.08) {
      const impulse = normal * (pr > .2 ? 1.98 : 1.55);
      vx -= impulse * nx / widthScale; vz -= impulse * nz;
      impact(px, pz, pr > .2, -normal);
    }
  }
  // A second contact can push the ball back inside the first pin in a tight gap.
  if (touchedPin && pins.some(([px, pz, pr]) => Math.hypot((x - px) * widthScale, z - pz) < radius + pr - 1e-6)) {
    x = previousX;
    z = previousZ;
  }
  // Only nudge a nearly stationary ball sideways, with all contacts still active.
  const travel = Math.hypot(x - previousX, z - previousZ);
  stalledFor = travel < .15 * dt ? stalledFor + dt : 0;
  if (stalledFor > .4) {
    vx = vx < 0 ? -.3 : .3;
    stalledFor = 0;
  }
  if (z >= layout.pocketMouth) {
    landingSlot = slotAt(x);
    vz = THREE.MathUtils.clamp(vz, 2.5, 4.5);
  }
}
let previous = performance.now(), accumulator = 0;
function frame(now) {
  const dt = Math.min(.04, (now - previous) / 1000);
  previous = now;
  if (state === 'charging') charge = Math.min(1, (now - started) / 1050);
  chargeBar.firstElementChild.style.transform = 'scaleX(' + charge + ')';
  const percent = String(Math.round(charge * 100));
  if (chargeBar.getAttribute('aria-valuenow') !== percent) chargeBar.setAttribute('aria-valuenow', percent);
  accumulator += dt;
  while (accumulator >= 1/180) {
    if (state === 'playing') step(1/180);
    accumulator -= 1/180;
  }
  const travel = charge * .20;
  ball.position.set(x, channel && state === 'playing' ? .185 : .20, z + travel);
  if (plunger) plunger.position.z = plungerRest + travel;
  if (spring) spring.scale.z = 1 - travel / .43;
  for (let i = flashes.length-1; i >= 0; i--) {
    const flash = flashes[i]; flash.life -= dt * 3;
    flash.ripple.material.opacity = Math.max(0, flash.life);
    flash.ripple.scale.setScalar(1 + 1.8 * (1 - flash.life));
    if (flash.life <= 0) { scene.remove(flash.ripple); flash.ripple.geometry.dispose(); flash.ripple.material.dispose(); flashes.splice(i,1); }
  }
  renderer.render(scene,camera);
}
launch.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  launch.setPointerCapture(event.pointerId); begin();
});
launch.addEventListener('pointerup', event => { if (event.isPrimary) release(); });
launch.addEventListener('pointercancel', () => release(true));
launch.addEventListener('lostpointercapture', () => release(true));
function shortcut(event) { return event.code === 'Space' && (event.target === launch || event.target === document.body); }
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (skinShopOpen) closeSkinShop();
    else if (settingsOpen) closeSettings();
    return;
  }
  if (shortcut(event)) { event.preventDefault(); if (!event.repeat) begin(); }
});
window.addEventListener('keyup', event => { if (shortcut(event)) { event.preventDefault(); release(); } });
window.addEventListener('blur', () => release(true));
launch.addEventListener('click', event => { if (event.detail === 0 && state === 'armed') { begin(); charge = .5; release(); } });
el('sound').addEventListener('click', () => { muted = !muted; save('bluearc-muted', Number(muted)); unlock(); update(); });
el('again').addEventListener('click', () => location.reload());
settingsToggle.addEventListener('click', () => { if (settingsOpen) closeSettings(); else openSettings(); });
skinShopClose.addEventListener('click', closeSkinShop);
skinList.addEventListener('click', event => {
  const action = event.target.closest('button[data-skin-action]');
  if (!action) return;
  const skinId = action.dataset.skinId;
  if (action.dataset.skinAction === 'purchase') {
    const result = purchaseSkin(skinState, skinId, score);
    if (!result.changed) return;
    skinState = result.state;
    score = result.points;
  } else {
    const result = equipSkin(skinState, skinId);
    if (!result.changed) return;
    skinState = result.state;
    applyBallSkin();
  }
  persist();
  update();
});
skinShop.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const focusable = [...skinShop.querySelectorAll('button:not([disabled])')];
  if (!focusable.length) return;
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
document.addEventListener('pointerdown', event => {
  if (settingsOpen && !settingsDock.contains(event.target)) closeSettings(false);
});
el('insert').addEventListener('click', () => {
  if (state !== 'ready' || balance < 1 || stock >= 10) return;
  unlock(); balance--; stock++; persist(); sound(640,.08,.14,.8);
  message = '按 GO 确认开始'; update();
});
el('go').addEventListener('click', () => {
  if (state !== 'ready' || stock < 1) return;
  startRound();
  state = 'armed'; message = '按住拉杆，松手发射'; update();
});
el('daily').addEventListener('click', () => {
  if (read('standard-daily-' + today)) return;
  balance += 200; save('standard-daily-' + today, 1); persist(); update();
});
el('leaderboard')?.addEventListener('click', openLeaderboard);
el('achievements')?.addEventListener('click', showAchievements);
el('exchange').addEventListener('click', () => {
  if (!cards) return;
  cards--; balance += 5; persist(); update();
});
el('skin').addEventListener('click', openSkinShop);
el('view').addEventListener('click', () => {
  near = !near; if (renderer) resize();
  el('view').setAttribute('aria-pressed', String(near));
});
stock = Math.min(10, read('standard-loaded'));
if (stock) message = '按 GO 确认开始';
update();
try {
  renderer = new THREE.WebGLRenderer({alpha:true, antialias:true});
  renderer.setPixelRatio(THREE.MathUtils.clamp(devicePixelRatio, 1.5, 1.8));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .88;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  host.append(renderer.domElement);
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, .04).texture;
  environment.dispose(); pmrem.dispose();
  const model = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'playfield.glb');
  model.scene.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
  plunger = model.scene.getObjectByName('PlungerHead');
  plungerRest = plunger?.position.z;
  spring = model.scene.getObjectByName('LauncherSpring');
  neutralizeStaticPocketLenses(model.scene);
  scene.add(model.scene);
  cabinetBounds.setFromObject(model.scene, true);
  model.scene.traverse(object => { if (object.isMesh) preparePinMesh(object); });
  addTableMark();
  renderPocketIndicators();
  new ResizeObserver(resize).observe(host);
  resize(); ready(); renderer.setAnimationLoop(frame);
} catch (error) {
  console.error(error);
  el('again').hidden = false; el('overlay-title').textContent = '球台加载失败';
  el('overlay-copy').textContent = '请刷新页面，或使用支持 WebGL 2 的浏览器。';
}


