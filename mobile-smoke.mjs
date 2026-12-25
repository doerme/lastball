import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

const types = {
  'index.html': 'text/html',
  'table3d.js': 'text/javascript',
  'icon.png': 'image/png',
  'arcade-hall.webp': 'image/webp',
  'arcade-parts.webp': 'image/webp',
  'playfield.glb': 'model/gltf-binary',
};
const server = createServer(async ({url}, res) => {
  const name = url.replace(/^\/android\/app\//, '');
  if (!Object.hasOwn(types, name)) return res.writeHead(404).end();
  res.writeHead(200, {'Content-Type': types[name]}).end(await readFile('dist/' + name));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const target = 'http://127.0.0.1:' + server.address().port + '/android/app/index.html';
const browser = await chromium.launch({channel: 'chrome', args: ['--enable-unsafe-swiftshader']}).catch((error) => {
  server.close();
  throw error;
});

async function exercise(test) {
  const viewport = test === 'legacy' ? {width: 320, height: 640} : {width: 393, height: 873};
  const page = await browser.newPage({viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1.5});
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  try {
    const has3D = ['3d', 'lite', 'lost'].includes(test);
    await page.addInitScript((test) => {
      Object.defineProperty(navigator, 'deviceMemory', {value: test === 'lite' ? 2 : 8});
      Object.defineProperty(navigator, 'hardwareConcurrency', {value: 8});
      if (test === 'legacy') {
        delete Element.prototype.replaceChildren;
        delete CanvasRenderingContext2D.prototype.roundRect;
        delete window.ResizeObserver;
        window.WebGL2RenderingContext = undefined;
        window.AudioContext = class {
          constructor() {
            throw Error('No audio');
          }
        };
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw Error('No storage');
          },
        });
        Element.prototype.setPointerCapture = () => {
          throw Error('No capture');
        };
      }
      if (test === 'sdk') {
        const unavailable = () => {
          throw Error('bridge not ready');
        };
        window.tap = {
          getLeaderboardManager: unavailable,
          createAchievementManager: unavailable,
          env: {USER_DATA_PATH: 'game'},
          getFileSystemManager: unavailable,
        };
      }
      if (test === 'no-webgl' || test === 'sdk') {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type === '2d' ? get.call(this, type, ...args) : null;
        };
      }
      if (test === 'blank') WebGL2RenderingContext.prototype.readPixels = () => {};
    }, test);
    if (test === 'missing') await page.route('**/playfield.glb', (r) => r.abort());
    if (test === 'script') await page.route('**/table3d.js', (r) => r.abort());
    if (test === 'slow') await page.route('**/playfield.glb', () => {});
    await page.goto(test === 'file' ? new URL('./dist/index.html', import.meta.url).href : target, {
      waitUntil: 'domcontentloaded',
    });
    const start = await page.evaluate(() => ({
      ms: performance.now(),
      ready: !document.getElementById('insert').disabled,
      overlay: document.querySelector('#overlay').hidden,
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    assert.ok(start.ready && start.overlay && !start.overflow, JSON.stringify(start));
    if (has3D) await page.waitForSelector(test === 'lite' ? '[data-renderer="3d-lite"]' : '[data-renderer^="3d-"]');
    if (test === 'blank') {
      await page.waitForEvent('console', {predicate: (msg) => msg.text().includes('Empty WebGL frame')});
    }
    const mode = await page.locator('#scene').getAttribute('data-renderer');
    if (!has3D) assert.equal(mode, '2d');
    await page.tap('#settings-toggle');
    await page.tap('#skin');
    assert.equal(await page.locator('.skin-option').count(), 2);
    await page.tap('#skin-shop-close');
    await page.tap('#settings-close');
    await page.tap('#insert');
    await page.tap('#go');
    assert.match(await page.innerText('#round-status'), /红槽/);
    const box = await page.locator('#launch').boundingBox();
    const client = await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{x: box.x + box.width / 2, y: box.y + box.height / 2}],
    });
    await page.waitForFunction(() => Number(document.querySelector('.charge').getAttribute('aria-valuenow')) > 14);
    await client.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await page.waitForSelector('[data-state="playing"]');
    if (test === 'lost') {
      await page.evaluate(() =>
        document.querySelector('#scene canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
      );
      await page.waitForSelector('[data-renderer="2d"]');
    }
    await page.waitForSelector('[data-state="ready"]', {timeout: 30000});
    assert.equal(await page.innerText('#stock'), '00');
    assert.equal(Number(await page.innerText('#balance')), 199 + Number(await page.innerText('#score')));
    assert.ok(await page.isEnabled('#insert'));
    assert.deepEqual(errors, []);
    console.log(test, mode, Math.round(start.ms) + 'ms to DOMContentLoaded, ready → fired → settled');
  } finally {
    await page.close();
  }
}
try {
  const cases = ['3d', 'lite', 'lost', 'legacy', 'file', 'sdk', 'no-webgl', 'script', 'missing', 'slow', 'blank'];
  for (let i = 0; i < cases.length; i += 2) {
    await Promise.all(cases.slice(i, i + 2).map(exercise));
  }
} finally {
  await browser.close();
  server.close();
}
