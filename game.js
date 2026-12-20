import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import pins from './assets/pins.json';
import layout from './assets/playfield-layout.json';

const el = id => document.getElementById(id);
const launch = el('launch');
const chargeBar = document.querySelector('.charge');
const host = el('scene');
const today = new Date().toLocaleDateString('en-CA');

const values = [2, 2, 4, 4, 6, 10, 8, 6, 4, 4, 2, 2];
const radius = .147;
const pocketLeft = -2.98, pocketPitch = 5.2 / values.length;
const turnCenterX = layout.laneX - layout.turnRadius;
const turnTop = layout.turnStart - layout.turnRadius;
const turnArc = Math.PI / 2 * layout.turnRadius;
const turnLength = turnArc + turnCenterX - layout.turnExitX;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
function read(key, fallback = 0) { try { const value = localStorage.getItem(key); return value === null ? fallback : Number(value) || 0; } catch { return fallback; } }
function save(key, value) { try { localStorage.setItem(key, value); } catch {} }
let best = read('standard-earned-cards'), muted = !!read('bluearc-muted');
let balance = read('standard-balance', 200);
let cards = read('standard-cards'), near = false, gold = false, message = '先投入钢珠';
let score = read('standard-earned-balls'), stock = 0, hits = 0, state = 'loading', charge = 0, started = 0;
let audio, x, z, vx, vz, elapsed, channel, renderer, lastHit = 0;
let plunger, spring, plungerRest;
let launchDistance, launchSpeed, landingSlot, furthestZ, lastProgress, liftUntil;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera();
camera.position.set(0, 13, 4.5);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xfff4e1, 0x594434, 1.15));
const key = new THREE.DirectionalLight(0xfff2d9, 2.5);
key.position.set(-3, 8, -4);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, {left:-4.2, right:4.2, top:5.8, bottom:-5.8, near:.5, far:18});
key.shadow.camera.updateProjectionMatrix();
key.shadow.normalBias = .012;
scene.add(key);
const rim = new THREE.DirectionalLight(0xe4edff, 1.1);
rim.position.set(5, 3, 3);
scene.add(rim);
const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.MeshStandardMaterial({color:0xe2f4ff, metalness:.95, roughness:.16, envMapIntensity:1.45}));
scene.add(ball);
ball.castShadow = true;
const flashes = [];
function resize() {
  const width = host.clientWidth, height = host.clientHeight;
  const aspect = width / height, span = (near ? .91 : 1) * Math.max(9.75, 6.75 / aspect);
  camera.left = -span * aspect / 2; camera.right = -camera.left;
  camera.top = span / 2; camera.bottom = -camera.top;
  camera.near = .1; camera.far = 40;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);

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
function update() {
  el('score').value = digits(score); el('best').value = best; el('stock').value = digits(stock, 2);
  el('balance').textContent = balance; el('cards').textContent = cards;
  el('instruction').textContent = message;
  el('sound').textContent = muted ? '音效 · 关' : '音效 · 开';
  el('sound').setAttribute('aria-pressed', String(!muted));
  launch.disabled = state !== 'armed' && state !== 'charging';
  el('insert').disabled = state !== 'ready' || balance < 1 || stock >= 10;
  el('go').disabled = state !== 'ready' || stock < 1;
  el('daily').disabled = !!read('standard-daily-' + today);
  el('daily').querySelector('small').textContent = el('daily').disabled ? '今日已领取' : '+200 白球';
  el('exchange').disabled = cards < 1;
  document.querySelectorAll('.lamps i').forEach(lamp => lamp.classList.toggle('on', stock >= Number(lamp.textContent)));
}
function persist() {
  save('standard-balance', balance); save('standard-cards', cards);
  save('standard-earned-balls', score); save('standard-earned-cards', best);
  save('standard-loaded', stock);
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
  furthestZ = -Infinity;
  lastProgress = 0;
  liftUntil = 0;
  channel = true; elapsed = 0; hits = 0;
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
  return THREE.MathUtils.clamp(Math.floor((position - pocketLeft) / pocketPitch), 0, values.length - 1);
}
function pocket(index) {
  state = 'settling';
  const won = values[index], cardWon = won === 10;
  balance += won; score += won;
  if (cardWon) { cards++; best++; }
  persist();
  el('toast').textContent = '奖励 +' + won + ' 珠' + (cardWon ? ' · +1 卡' : '');
  sound(cardWon ? 1046 : 783, .14, .48, 1.33);
  update();
  setTimeout(() => {
    el('toast').textContent = '';
    message = stock ? '按住拉杆，松手发射' : '先投入钢珠';
    ready();
    if (stock) { state = 'armed'; update(); }
  }, 800);
}
function step(dt) {
  elapsed += dt;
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
  vz += 5.4 * dt; vx *= Math.exp(-.21 * dt); vz *= Math.exp(-.12 * dt);
  x += vx * dt; z += vz * dt;
  const right = layout.dividerX - .07 - radius;
  if (x < -2.86 || x > right) {
    vx = (x < -2.86 ? 1 : -1) * Math.abs(vx) * .79;
    x = THREE.MathUtils.clamp(x, -2.86, right);
  }
  if (z < -4.34) { z = -4.34; vz = Math.abs(vz) * .74; }
  if (elapsed - lastProgress > 1.4 && elapsed >= liftUntil) {
    // Briefly lift a stalled ball clear of the peg before resuming collisions.
    liftUntil = elapsed + .6;
    lastProgress = elapsed;
    vx = x < -.4 ? 1.1 : -1.1;
    vz = Math.max(vz, 2.7);
  }
  for (const [px, pz, pr] of elapsed < liftUntil ? [] : pins) {
    const dx = x - px, dz = z - pz, limit = radius + pr;
    const distance = Math.hypot(dx,dz);
    if (distance >= limit || distance < 1e-6) continue;
    const nx = dx / distance, nz = dz / distance, normal = vx * nx + vz * nz;
    x = px + nx * limit; z = pz + nz * limit;
    if (normal < -.08) {
      const impulse = normal * (pr > .2 ? 1.98 : 1.67);
      vx -= impulse * nx; vz -= impulse * nz;
      impact(px, pz, pr > .2, -normal);
    }
  }

  if (z > furthestZ + .12) {
    furthestZ = z;
    lastProgress = elapsed;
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
  const lift = state === 'playing' && elapsed < liftUntil
    ? .30 * Math.sin(Math.PI * (liftUntil - elapsed) / .6) : 0;
  ball.position.set(x, channel && state === 'playing' ? .185 : .20 + lift, z + travel);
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
window.addEventListener('keydown', event => { if (shortcut(event)) { event.preventDefault(); if (!event.repeat) begin(); } });
window.addEventListener('keyup', event => { if (shortcut(event)) { event.preventDefault(); release(); } });
window.addEventListener('blur', () => release(true));
launch.addEventListener('click', event => { if (event.detail === 0 && state === 'armed') { begin(); charge = .5; release(); } });
el('sound').addEventListener('click', () => { muted = !muted; save('bluearc-muted', Number(muted)); unlock(); update(); });
el('again').addEventListener('click', () => location.reload());
el('insert').addEventListener('click', () => {
  if (state !== 'ready' || balance < 1 || stock >= 10) return;
  unlock(); balance--; stock++; persist(); sound(640,.08,.14,.8);
  message = '按 GO 确认开始'; update();
});
el('go').addEventListener('click', () => {
  if (state !== 'ready' || stock < 1) return;
  state = 'armed'; message = '按住拉杆，松手发射'; update();
});
el('daily').addEventListener('click', () => {
  if (read('standard-daily-' + today)) return;
  balance += 200; save('standard-daily-' + today, 1); persist(); update();
});
el('exchange').addEventListener('click', () => {
  if (!cards) return;
  cards--; balance += 5; persist(); update();
});
el('skin').addEventListener('click', () => {
  gold = !gold; ball.material.color.setHex(gold ? 0xe9b651 : 0xe2f4ff);
  el('skin').setAttribute('aria-pressed', String(gold));
});
el('view').addEventListener('click', () => {
  near = !near; if (renderer) resize();
  el('view').setAttribute('aria-pressed', String(near));
});
stock = Math.min(10, read('standard-loaded'));
if (stock) message = '按 GO 确认开始';
update();
try {
  renderer = new THREE.WebGLRenderer({alpha:true, antialias:true});
  renderer.setPixelRatio(Math.min(1.8,devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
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
  scene.add(model.scene);
  new ResizeObserver(resize).observe(host);
  resize(); ready(); renderer.setAnimationLoop(frame);
} catch (error) {
  console.error(error);
  el('again').hidden = false; el('overlay-title').textContent = '球台加载失败';
  el('overlay-copy').textContent = '请刷新页面，或使用支持 WebGL 2 的浏览器。';
}


