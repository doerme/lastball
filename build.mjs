import {build} from 'vite';
import {readFile, writeFile, mkdir, copyFile, cp} from 'node:fs/promises';

// The playable entry point must also work inside a subdirectory or a file:// WebView.
async function bundle(entry, name) {
  const result = await build({
    configFile: false,
    publicDir: false,
    build: {
      lib: {entry, formats: ['iife'], name},
      target: 'chrome70',
      write: false,
      minify: 'oxc',
    },
  });
  const [{output}] = Array.isArray(result) ? result : [result];
  if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('Unexpected build dependencies');
  return output[0].code;
}

const core = await bundle('game.js', 'Lastball');
const three = await bundle('table3d.js', 'Lastball3D');
const css = await readFile('style.css', 'utf8');
const html = (await readFile('index.html', 'utf8'))
  .replace('<link rel="stylesheet" href="./style.css">', () => '<style>' + css + '</style>')
  .replace(
    '<script type="module" src="./game.js"></script>',
    () => '<script>' + core.replace(/<\/script/gi, '<\\/script') + '</script>',
  );
if (/type="module"|href="\/|src="\//.test(html)) throw new Error('Non-portable entry');
await mkdir('dist', {recursive: true});
await Promise.all([
  writeFile('dist/index.html', html),
  writeFile('dist/table3d.js', three),
  copyFile('public/playfield.glb', 'dist/playfield.glb'),
  copyFile('public/icon.png', 'dist/icon.png'),
  copyFile('public/arcade-hall.webp', 'dist/arcade-hall.webp'),
  copyFile('public/arcade-parts.webp', 'dist/arcade-parts.webp'),
  cp('public/themes', 'dist/themes', {recursive: true}),
]);
