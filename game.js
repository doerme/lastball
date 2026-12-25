import {createCabinet, pins, pocketLeft, pocketPitch, radius} from './cabinet.js';
import layout from './assets/playfield-layout.json';
import {createRoundConfig, createSeed, isValidRoundConfig, mulberry32, settleSlot} from './round.js';
import {SKIN_CATALOG, createSkinState, equipSkin, purchaseSkin} from './skins.js';
import {bindDailyRewards} from './daily-rewards.js';
import {openLeaderboard, showAchievements, submitScore, syncProgress, unlockAchievement} from './taptap-bridge.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const el = (id) => document.getElementById(id);
const launch = el('launch');
const chargeBar = document.querySelector('.charge');
const host = el('scene');
const roundStatus = el('round-status');
const maxStock = 10;
const lamps = Array.from({length: maxStock}, () => document.createElement('i'));
document.querySelector('.lamps').append(...lamps);
const settingsDock = document.querySelector('.settings-dock');
const settingsToggle = el('settings-toggle');
const settingsPanel = el('settings-panel');
const skinShop = el('skin-shop');
const skinShopClose = el('skin-shop-close');
const skinPoints = el('skin-points');
const skinList = el('skin-list');

const pocketCount = Number.isInteger(layout.pocketCount) ? layout.pocketCount : 12;

const turnCenterX = layout.laneX - layout.turnRadius;
const turnTop = layout.turnStart - layout.turnRadius;
const turnArc = (Math.PI / 2) * layout.turnRadius;
const turnLength = turnArc + turnCenterX - layout.turnExitX;
const reduced = !!window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function read(key, fallback = 0) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : Number(value) || 0;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
function readObject(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}
function saveObject(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function readString(key, fallback = '') {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}
let best = read('standard-earned-cards'),
  muted = !!read('bluearc-muted');
let balance = read('standard-balance', 200);
let cards = read('standard-cards'),
  near = false,
  message = '先投入钢珠';
let score = read('standard-earned-balls'),
  stock = 0,
  hits = 0,
  state = 'loading',
  charge = 0,
  started = 0;
let audio,
  x,
  z,
  vx,
  vz,
  channel,
  lastHit = 0,
  widthScale = 1;
let launchDistance, launchSpeed, landingSlot, stalledFor, shotRandom;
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
const daily = bindDailyRewards(el('daily'), {
  read,
  save,
  canShow: () => !settingsPanel.hidden && (state === 'ready' || state === 'armed'),
  grant(amount) {
    balance += amount;
    persist();
    update();
  },
});

function updateRoundStatus() {
  if (!activeRound) {
    roundStatus.textContent = '每轮可投入 1 至 10 颗钢珠';
    return;
  }
  if (activeRound.needsNewRound) {
    roundStatus.textContent = '按 GO 点亮新一轮红槽';
    return;
  }
  const multipliers = activeRound.slots.map(({multiplier}) => multiplier + '×').join(' · ');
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
  updateRoundStatus();
}

function finishRound() {
  if (!activeRound || stock) return;
  activeRound = {...activeRound, needsNewRound: true};
  persistRound();
  updateRoundStatus();
}

function sound(freq, volume, duration, slide = 0.55) {
  if (!audio || muted || audio.state !== 'running') return;
  try {
    const time = audio.currentTime,
      tone = audio.createOscillator(),
      gain = audio.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(freq, time);
    tone.frequency.exponentialRampToValueAtTime(freq * slide, time + duration);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    tone.connect(gain).connect(audio.destination);
    tone.start(time);
    tone.stop(time + duration);
  } catch {
    audio = null;
  }
}
function unlock() {
  if (muted || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    audio.resume()?.catch(() => {});
  } catch {
    audio = null;
  }
}
function digits(value, places = 4) {
  return String(value).padStart(places, '0');
}
function persistSkinState() {
  saveObject(ownedSkinsStorageKey, skinState.ownedIds);
  save(equippedSkinStorageKey, skinState.equippedId);
}

function renderSkinShop() {
  skinPoints.textContent = String(score);
  skinList.textContent = '';
  for (const skin of SKIN_CATALOG.filter((item) => item.type === 'marble')) {
    const owned = skinState.ownedIds.includes(skin.id);
    const equipped = skinState.equippedId === skin.id;
    const option = document.createElement('article');
    option.className = 'skin-option';
    option.setAttribute('aria-current', String(equipped));

    const preview = document.createElement('span');
    preview.className = 'skin-preview part ' + skin.id;
    preview.setAttribute('aria-hidden', 'true');

    const copy = document.createElement('span');
    copy.className = 'skin-option-copy';
    const name = document.createElement('strong');
    name.textContent = skin.name;
    const status = document.createElement('small');
    status.textContent = skin.id === 'gold' ? '琥珀色光轨' : '冰蓝色光轨';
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
  release(true);
  settingsOpen = true;
  el('shade').hidden = false;
  skinShopOpen = false;
  settingsPanel.hidden = false;
  daily.refresh();
  el('settings-close').focus();
  skinShop.hidden = true;
  settingsToggle.setAttribute('aria-expanded', 'true');
  settingsToggle.setAttribute('aria-label', '关闭设置');
}
function closeSkinShop() {
  skinShopOpen = false;
  skinShop.hidden = true;
  if (settingsOpen) {
    settingsPanel.hidden = false;
    daily.refresh();
    el('skin').focus();
  }
}
function openSkinShop() {
  daily.cancelLoad();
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
  daily.cancelLoad();
  settingsOpen = false;
  el('shade').hidden = true;
  skinShopOpen = false;
  settingsPanel.hidden = true;
  skinShop.hidden = true;
  settingsToggle.setAttribute('aria-expanded', 'false');
  settingsToggle.setAttribute('aria-label', '打开设置');
  if (restoreFocus) settingsToggle.focus();
}
function update() {
  el('score').value = digits(score);
  el('score').classList.toggle('compact', score > 99999);
  el('balance').parentElement.querySelector('.part').className = 'part ' + skinState.equippedId;
  el('best').value = best;
  el('stock').value = digits(stock, 2);
  el('balance').textContent = balance;
  el('cards').textContent = cards;
  el('instruction').textContent = message;
  updateRoundStatus();
  el('sound').textContent = muted ? '音效 · 关' : '音效 · 开';
  el('sound').setAttribute('aria-pressed', String(!muted));
  launch.disabled = state !== 'armed' && state !== 'charging';
  el('insert').disabled = state !== 'ready' || balance < 1 || stock >= maxStock;
  el('go').disabled = state !== 'ready' || stock < 1;
  if (!settingsPanel.hidden) daily.refresh();
  el('exchange').disabled = cards < 1;
  lamps.forEach((lamp, i) => lamp.classList.toggle('on', i < stock));
  if (skinShopOpen) renderSkinShop();
  document.querySelector('.arcade').dataset.state = state;
  const next = state === 'ready' ? (stock ? 'go' : 'insert') : state === 'armed' ? 'launch' : '';
  document.querySelector('.controls').dataset.next = next;
  el('launch').firstElementChild.textContent = state === 'charging' ? '松开发射' : '发射';
}
function persist() {
  save('standard-balance', balance);
  save('standard-cards', cards);
  save('standard-earned-balls', score);
  save('standard-earned-cards', best);
  save('standard-loaded', stock);
  persistSkinState();
  persistRound();
  syncProgress({balance, cards, score, best, stock, skinState, activeRound, daily: daily.snapshot()});
}
function ready() {
  state = 'ready';
  x = layout.laneX;
  z = 3.86 - radius; // Front face of the plunger at rest.
  charge = 0;
  el('overlay').hidden = true;
  update();
}
function begin() {
  if (state !== 'armed' || settingsOpen) return;
  unlock();
  state = 'charging';
  message = '蓄力中，松手发射';
  started = performance.now();
  update();
}
function shotVariation(limit) {
  return (shotRandom() * 2 - 1) * limit;
}
function release(cancel = false) {
  if (state !== 'charging') return;
  if (cancel) {
    state = 'armed';
    message = '按住蓄力，松手发射';
    charge = 0;
    update();
    return;
  }
  widthScale = cabinet.widthScale;
  shotRandom = mulberry32(createSeed());
  const power = Math.max(0.13, charge);
  z += charge * 0.2;
  launchDistance = layout.turnStart - z;
  launchSpeed = (8 + 11 * power) * (1 + shotVariation(0.03));
  landingSlot = null;
  stalledFor = 0;
  channel = true;
  hits = 0;
  stock--;
  state = 'playing';
  charge = 0;
  message = '弹珠滚动中';
  persist();
  sound(160, 0.17, 0.25, 0.36);
  update();
}

function impact(px, pz, big, speed) {
  const now = performance.now();
  if (now - lastHit < 34) return;
  lastHit = now;
  hits++;
  sound((big ? 660 : 1150) + (hits % 5) * 105, Math.min(0.1, 0.025 + speed * 0.009), big ? 0.27 : 0.12, 0.82);
  if (big) {
    try {
      navigator.vibrate?.(13);
    } catch {}
  }
  cabinet.impact(px, pz, big);
}
function slotAt(position) {
  return clamp(Math.floor((position - pocketLeft) / pocketPitch), 0, pocketCount - 1);
}
function pocket(index) {
  state = 'settling';
  const {multiplier, reward, card: cardWon} = settleSlot(activeRound, index);
  message = reward ? '命中红槽，奖励已到账' : '本次未命中红槽';
  if (reward > 0) {
    cabinet.award(index);
    balance += reward;
    score += reward;
    if (cardWon) {
      cards++;
      best++;
    }
    if (cardWon) unlockAchievement('card10');
    if (multiplier >= 5) unlockAchievement('multiplier5');
    if (score >= 100) unlockAchievement('score100');
    if (score >= 1000) unlockAchievement('score1000');
    submitScore(score);
    persist();
    const toast = el('toast');
    toast.classList.add('win');
    const prize = document.createElement('strong');
    prize.textContent = '红槽 ' + multiplier + '×';
    const payout = document.createElement('span');
    payout.textContent = '钢珠 +' + reward + (cardWon ? ' · 卡片 +1' : '');
    toast.append(prize, payout);
    el('gain').textContent = '+' + reward;
    document.querySelector('.arcade').classList.add('jackpot');
    sound(cardWon ? 1046 : 783, 0.14, 0.48, 1.33);
  } else {
    el('toast').textContent = '落入黑洞，无奖励';
  }
  update();
  setTimeout(
    () => {
      document.querySelector('.arcade').classList.remove('jackpot');
      el('gain').textContent = '';
      el('toast').classList.remove('win');
      el('toast').textContent = '';
      message = stock ? '按住蓄力，松手发射' : '先投入钢珠';
      if (!stock) finishRound();
      ready();
      if (stock) {
        state = 'armed';
        update();
      }
    },
    reward ? 1350 : 800,
  );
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
        const exitVx = -2.2 - launchSpeed * 0.2;
        const exitVz = 0.7 + launchSpeed * 0.06;
        const angle = shotVariation(1) * Math.PI / 180;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        vx = exitVx * cos - exitVz * sin;
        vz = exitVx * sin + exitVz * cos;
        channel = false;
      }
    }
    return;
  }
  if (landingSlot !== null) {
    const center = pocketLeft + (landingSlot + 0.5) * pocketPitch;
    x = center + (x - center) * Math.exp(-18 * dt);
    z += vz * dt;
    if (z >= 4.36) pocket(landingSlot);
    return;
  }
  const previousX = x,
    previousZ = z;
  vz += 5.4 * dt;
  vx *= Math.exp(-0.21 * dt);
  vz *= Math.exp(-0.12 * dt);
  x += vx * dt;
  z += vz * dt;
  const right = layout.dividerX - 0.07 - radius;
  if (x < -2.86 || x > right) {
    vx = (x < -2.86 ? 1 : -1) * Math.abs(vx) * 0.79;
    x = clamp(x, -2.86, right);
  }
  if (z < -4.34) {
    z = -4.34;
    vz = Math.abs(vz) * 0.74;
  }
  let touchedPin = false;
  for (const [px, pz, pr] of pins) {
    const dx = (x - px) * widthScale,
      dz = z - pz,
      limit = radius + pr;
    const distance = Math.hypot(dx, dz);
    if (distance >= limit || distance < 1e-6) continue;
    touchedPin = true;
    const nx = dx / distance,
      nz = dz / distance,
      normal = vx * widthScale * nx + vz * nz;
    x = px + (nx * limit) / widthScale;
    z = pz + nz * limit;
    if (normal < -0.08) {
      const restitution = (pr > 0.2 ? 0.98 : 0.55) * (1 + shotVariation(0.02));
      const impulse = normal * (1 + restitution);
      vx -= (impulse * nx) / widthScale;
      vz -= impulse * nz;
      impact(px, pz, pr > 0.1, -normal);
    }
  }
  // A second contact can push the ball back inside the first pin in a tight gap.
  if (touchedPin && pins.some(([px, pz, pr]) => Math.hypot((x - px) * widthScale, z - pz) < radius + pr - 1e-6)) {
    x = previousX;
    z = previousZ;
  }
  // Only nudge a nearly stationary ball, with all contacts still active.
  const travel = Math.hypot(x - previousX, z - previousZ);
  stalledFor = travel < 0.15 * dt ? stalledFor + dt : 0;
  if (stalledFor > 0.4) {
    // A diagonal pair can trap the ball below the upper bumper. Back out over the lower one.
    const upper = pins.find(([px, pz, pr]) =>
      pz < z && Math.hypot((x - px) * widthScale, z - pz) < radius + pr + 0.01,
    );
    if (upper) {
      vx = (x < upper[0] ? -0.9 : 0.9) / widthScale;
      vz = -0.65;
    } else {
      vx = vx < 0 ? -0.3 : 0.3;
    }
    stalledFor = 0;
  }
  if (z >= layout.pocketMouth) {
    landingSlot = slotAt(x);
    vz = clamp(vz, 2.5, 4.5);
  }
}
let previous = performance.now(),
  accumulator = 0,
  lastPaint = 0;
function frame(now) {
  const dt = clamp((now - previous) / 1000, 0, 0.08);
  previous = now;
  if (state === 'charging') charge = clamp((now - started) / 1050, 0, 1);
  chargeBar.firstElementChild.style.transform = 'scaleX(' + charge + ')';
  const percent = String(Math.round(charge * 100));
  if (chargeBar.getAttribute('aria-valuenow') !== percent) chargeBar.setAttribute('aria-valuenow', percent);
  accumulator += dt;
  while (accumulator >= 1 / 180) {
    if (state === 'playing') step(1 / 180);
    accumulator -= 1 / 180;
  }

  if (pending && (state === 'ready' || state === 'armed')) {
    cabinet.attach(pending);
    pending = null;
    lastPaint = -Infinity;
  }
  if (state === 'playing' || state === 'charging' || state === 'settling' || now - lastPaint >= 65) {
    draw(now);
    lastPaint = now;
  }
  requestAnimationFrame(frame);
}
function draw(now) {
  cabinet.draw(now, {
    x,
    z,
    travel: charge * 0.2,
    gold: skinState.equippedId === 'gold',
    slots: activeRound && !activeRound.needsNewRound ? activeRound.slots : [],
    playing: state === 'playing',
    settling: state === 'settling',
  });
}

launch.addEventListener('pointerdown', (event) => {
  if (event.isPrimary === false || settingsOpen) return;
  try {
    launch.setPointerCapture(event.pointerId);
  } catch {}
  begin();
});
window.addEventListener('pointerup', (event) => {
  if (event.isPrimary !== false) release();
});
launch.addEventListener('pointercancel', () => release(true));
launch.addEventListener('lostpointercapture', () => release(true));
function shortcut(event) {
  return event.code === 'Space' && (event.target === launch || event.target === document.body);
}
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (skinShopOpen) closeSkinShop();
    else if (settingsOpen) closeSettings();
    return;
  }
  if (shortcut(event)) {
    event.preventDefault();
    if (!event.repeat) begin();
  }
});
window.addEventListener('keyup', (event) => {
  if (shortcut(event)) {
    event.preventDefault();
    release();
  }
});
window.addEventListener('blur', () => release(true));
launch.addEventListener('click', () => {
  if (state === 'armed') {
    begin();
    charge = 0.5;
    release();
  }
});
el('sound').addEventListener('click', () => {
  muted = !muted;
  save('bluearc-muted', Number(muted));
  unlock();
  update();
});
el('again').addEventListener('click', () => location.reload());
settingsToggle.addEventListener('click', () => {
  if (settingsOpen) closeSettings();
  else openSettings();
});
el('shade').addEventListener('click', () => closeSettings());
el('settings-close').addEventListener('click', () => closeSettings());
skinShopClose.addEventListener('click', closeSkinShop);
skinList.addEventListener('click', (event) => {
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
  }
  persist();
  update();
});
settingsDock.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab' || !settingsOpen) return;
  const focusable = [...(skinShopOpen ? skinShop : settingsPanel).querySelectorAll('button:not([disabled])')];
  if (!focusable.length) return;
  const first = focusable[0],
    last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
document.addEventListener('pointerdown', (event) => {
  if (settingsOpen && !settingsDock.contains(event.target)) closeSettings(false);
});
el('insert').addEventListener('click', () => {
  if (state !== 'ready' || balance < 1 || stock >= maxStock) return;
  unlock();
  balance--;
  stock++;
  persist();
  sound(640, 0.08, 0.14, 0.8);
  message = '按 GO 确认开始';
  update();
});
el('go').addEventListener('click', () => {
  if (state !== 'ready' || stock < 1) return;
  startRound();
  state = 'armed';
  message = '按住蓄力，松手发射';
  update();
});
for (const [id, open] of [
  ['leaderboard', openLeaderboard],
  ['achievements', showAchievements],
]) {
  el(id).addEventListener('click', () => {
    if (!open()) el(id).querySelector('small').textContent = '请在 TapTap 打开';
  });
}
el('exchange').addEventListener('click', () => {
  if (!cards) return;
  cards--;
  balance += 5;
  persist();
  update();
});
el('skin').addEventListener('click', openSkinShop);
el('view').addEventListener('click', () => {
  near = !near;
  resize();
  closeSettings();
  el('view').setAttribute('aria-pressed', String(near));
  el('view').querySelector('small').textContent = near ? '当前近景' : '当前全景';
});

stock = Math.min(maxStock, Math.max(0, read('standard-loaded')));
if (stock) message = '按 GO 确认开始';

let cabinet, pending;
function resize() {
  cabinet.resize(near);
}
function loadRenderer() {
  if (import.meta.env.DEV) return import('./table3d.js');
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.onload = () => resolve(window.Lastball3D);
    script.onerror = () => reject(new Error('3D renderer unavailable'));
    script.src = './table3d.js';
    document.head.appendChild(script);
  });
}

async function enhance() {
  try {
    if (!window.WebGL2RenderingContext || location.protocol === 'file:') return;
    const module = await loadRenderer();
    pending = await cabinet.enhance(module);
  } catch (error) {
    console.warn('继续使用兼容台面', error.message);
  }
}

try {
  cabinet = createCabinet(host, reduced);
  ready();
  draw(performance.now());
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(host);
  requestAnimationFrame(frame);
  // The optional GLB request and shader compilation can never hold the start button.
  requestAnimationFrame(() => setTimeout(enhance, 100));
} catch (error) {
  console.error(error);
  el('overlay').hidden = false;
  el('overlay-title').textContent = '台面启动失败';
  el('overlay-copy').textContent = '请重新打开游戏或更新系统浏览器';
  el('again').hidden = false;
}
