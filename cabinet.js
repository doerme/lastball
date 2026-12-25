import modelPins from './assets/pins.json';
import layout from './assets/playfield-layout.json';

export const pocketLeft = -2.98,
  pocketPitch = 5.2 / layout.pocketCount,
  radius = 0.125;
// Keep the GLB's authored sizes as the source for the runtime scaling.
const bumperRadius = 0.156;
const bumperScale = bumperRadius / modelPins.find(([, , r]) => r > 0.1)[2];
export const pins = modelPins.map(([x, z, r]) => [x, z, r > 0.1 ? bumperRadius : r]);
const ballY = 0.056 + radius;
const tau = Math.PI * 2;
function canvas(w, h) {
  const sheet = document.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  return sheet;
}
function stops(gradient, colors) {
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  return gradient;
}
function disc(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}
function glow(c, x, y, r, color) {
  disc(c, x, y, r, stops(c.createRadialGradient(x, y, 0, x, y, r), [color, color + '69', color + '00']));
}
function line(c, points, ink, width) {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.lineWidth = width;
  c.strokeStyle = ink;
  c.stroke();
}
function star(c, x, y, r, ink) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      d = i % 2 ? r * 0.47 : r;
    c.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d);
  }
  c.closePath();
  c.fillStyle = ink;
  c.fill();
}

// Repaint the cabinet surround only when its projected bounds change.
function paintSurround(c, width, height, project, theme) {
  c.clearRect(0, 0, width, height);
  if (!height || !width) return;
  const [inset, top] = project(-3.31, -4.89, 0.32);
  const [foot, bottom] = project(-3.31, 4.88, -0.63);
  const middle = width / 2;
  const cap = (y, h, lower) => {
    if (h < 4) return;
    c.save();
    c.translate(middle, y);
    c.fillStyle = stops(c.createLinearGradient(0, 0, 0, h), ['#070917', '#263747', '#07101c', '#091729', '#050712']);
    c.fillRect(-middle, 0, width, h);
    const size = Math.min(h * 0.37, 13);
    for (const dir of [-1, 1]) {
      c.save();
      c.scale(dir, 1);
      const a = middle * 0.32,
        b = middle * 0.88;
      c.shadowColor = theme?.light ?? (lower ? '#ff3928' : '#04dbea');
      c.shadowBlur = 14;
      line(
        c,
        [
          [a, h * 0.45],
          [b - 12, h * 0.45],
          [b, h * 0.68],
          [middle, h * 0.68],
        ],
        theme?.light ?? (lower ? '#ff6347' : '#47ffff'),
        Math.min(2, h * 0.09),
      );
      c.shadowBlur = 0;
      for (let x = a + 3; x < b - 12; x += 6) {
        line(
          c,
          [
            [x, h * 0.16],
            [x - 4, h * 0.8],
          ],
          '#000a16',
          4,
        );
        line(
          c,
          [
            [x + 2, h * 0.16],
            [x - 2, h * 0.8],
          ],
          '#6c899e',
          1,
        );
      }
      for (let i = 0; i < 3; i++) {
        const x = middle * 0.12 + i * size * 0.85;
        disc(c, x, h / 2, size * 0.29, '#704430');
        glow(c, x, h / 2, size * 0.9, '#ff881b');
        disc(c, x, h / 2, size * 0.19, '#fffcbd');
      }
      c.restore();
    }
    star(c, 0, h / 2, size, '#be6831');
    star(c, 0, h / 2, size * 0.84, '#ffeaa3');
    line(
      c,
      [
        [-middle, h - 1],
        [middle, h - 1],
      ],
      '#d9974a',
      1,
    );
    c.restore();
  };
  cap(0, top, false);
  cap(bottom, height - bottom, true);
  const edgeAt = (k) => Math.max(4, inset * (1 - k) + foot * k);
  for (const side of [-1, 1]) {
    c.save();
    if (side === -1) {
      c.translate(width, 0);
      c.scale(-1, 1);
    }
    const edge = (k, p) => [Math.max(0, edgeAt(k) * p), top + (bottom - top) * k];
    const glowColor = theme?.light ?? (side > 0 ? '#02ebff' : '#ff4068');
    const gradient = stops(c.createLinearGradient(0, 0, 0, height), [
      '#1d3851',
      '#091324',
      '#14274a',
      '#030610',
      '#18334f',
    ]);
    c.fillStyle = gradient;
    c.beginPath();
    c.moveTo(0, top);
    c.lineTo(inset + 3, top);
    c.lineTo(foot + 3, bottom);
    c.lineTo(0, bottom);
    c.fill();
    for (let n = 0; n < 3; n++) {
      const k0 = n / 3 + 0.011,
        k1 = (n + 1) / 3 - 0.012;
      line(c, [edge(k0, 0.15), edge(k1, 0.15)], '#486081', 3);
      line(c, [edge(k0, 0.15), edge(k1, 0.15)], '#b2dfef', 0.75);
      c.shadowBlur = 12;
      c.shadowColor = glowColor;
      line(c, [edge(k0, 0.37), edge(k1, 0.37)], glowColor, 3);
      c.shadowBlur = 0;
      line(c, [edge(k0, 0.37), edge(k1, 0.37)], '#fff7e9', 0.8);
    }
    for (let i = 1; i < 28; i++) {
      const k = i / 29;
      if (edgeAt(k) < 14) break;
      line(c, [edge(k, 0.58), edge(k + 0.012, 0.82)], '#44718b', 2);
      line(c, [edge(k + 0.004, 0.58), edge(k + 0.016, 0.82)], '#030716', 2);
    }
    for (const k of [0.01, 0.34, 0.67, 0.99]) {
      const [u, v] = edge(k, 0.46);
      metal(c, u, v, Math.min(3.6, edgeAt(k) * 0.28), true);
    }
    c.restore();
  }
}

function inlay(c) {
  // Faceted winged star, with an inset dark edge to separate the playfield pins.
  for (let i = 0; i < 48; i++) {
    const angle = (i * tau) / 48;
    c.save();
    c.rotate(angle);
    line(
      c,
      [
        [0, -154],
        [0, -(i % 4 ? 163 : 175)],
      ],
      i % 4 ? '#6defff70' : '#fbb55399',
      i % 4 ? 2 : 4,
    );
    c.restore();
  }
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    for (let j = 0; j < 3; j++) {
      const x = 225 - j * 20,
        y = -64 + j * 30;
      c.fillStyle = stops(c.createLinearGradient(0, y, 0, y + 62), ['#b36b2b', '#ffdb7a', '#7b3d18', '#eda849']);
      c.beginPath();
      c.moveTo(74, y + 46);
      c.lineTo(132, y + 46);
      c.lineTo(x, y);
      c.lineTo(x - 8, y + 22);
      c.lineTo(133, y + 61);
      c.lineTo(74, y + 61);
      c.fill();
    }
    c.restore();
  }
  star(c, 0, 0, 126, '#081226');
  star(c, 0, 0, 117, '#69f3ee');
  star(c, 0, 0, 110, '#15243c');
  c.save();
  c.globalAlpha = 0.84;
  for (let i = 0; i < 10; i++) {
    const angle = (i * tau) / 10,
      next = ((i + 1) * tau) / 10;
    const r1 = i % 2 ? 47 : 100,
      r2 = i % 2 ? 100 : 47;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.sin(angle) * r1, -Math.cos(angle) * r1);
    c.lineTo(Math.sin(next) * r2, -Math.cos(next) * r2);
    c.closePath();
    c.fillStyle = stops(
      c.createLinearGradient(0, 0, Math.sin(angle) * 92, -Math.cos(angle) * 92),
      i % 2 ? ['#bc622b', '#e99d40', '#71381c'] : ['#9e491c', '#fff0a0', '#bf6327'],
    );
    c.fill();
  }
  c.restore();
  star(c, 0, 0, 54, '#082442');
  star(c, 0, 0, 44, '#1f8998');
  star(c, 0, 0, 34, '#0b344c');
}

// A single enamel print in playfield coordinates for both renderers.
function classicPrint(c) {
  c.fillStyle = stops(c.createLinearGradient(0, 0, 0, 841), [
    '#080e27',
    '#07415a',
    '#0b223e',
    '#0a1835',
    '#301535',
    '#091028',
  ]);
  c.fillRect(0, 0, 520, 841);
  c.save();
  c.translate(260, 433);
  for (let i = 0; i < 36; i++) {
    c.rotate(tau / 36);
    c.fillStyle = '#66e7f40a';
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(45, 540);
    c.lineTo(-6, 540);
    c.fill();
  }
  for (const r of [112, 123, 142, 150, 181, 191]) {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.strokeStyle = r === 142 ? '#37cfe36b' : '#54ced039';
    c.lineWidth = r === 181 ? 5 : 2;
    c.stroke();
  }
  inlay(c);
  c.restore();
}

function enamel(image, theme, art) {
  const c = image.getContext('2d');
  c.setTransform(2, 0, 0, 2, 0, 0);
  if (art) {
    c.drawImage(art, 0, 0, 520, 841);
    c.fillStyle = stops(c.createLinearGradient(0, 0, 0, 841), ['#02031b99', '#02031b40', '#02031b77', '#02031be6']);
    c.fillRect(0, 0, 520, 841);
  } else classicPrint(c);
  // Soft reflected light inside the lacquered perimeter.
  c.fillStyle = stops(c.createLinearGradient(0, 0, 520, 0), [
    '#030310ab',
    '#126a7e20',
    '#00101a00',
    '#4a99cf19',
    '#000311bc',
  ]);
  c.fillRect(0, 0, 520, 841);
  c.lineJoin = 'round';
  for (let i = 0; !art && i < 39; i++) {
    const x = i * 14,
      h = 20 + ((i * 53) % 81);
    c.fillStyle = '#08162c';
    c.fillRect(x, 780 - h, 13, h);
    for (let j = 0; j < h - 8; j += 10) {
      c.fillStyle = (i + j) % 3 ? '#ffb4555c' : '#0e455b';
      c.fillRect(x + 4, 784 - h + j, 4, 4);
    }
  }
  for (const side of [1, -1]) {
    c.save();
    if (side < 0) {
      c.translate(520, 0);
      c.scale(-1, 1);
    }
    const rail = (color) => stops(c.createLinearGradient(0, 602, 0, 663), [color, color + '00']);
    c.shadowBlur = 17;
    c.shadowColor = theme?.light ?? '#12f4ed';
    line(
      c,
      [
        [3, 92],
        [15, 126],
        [15, 663],
      ],
      rail(theme?.light ?? '#00d6de'),
      4,
    );
    c.shadowBlur = 0;
    line(
      c,
      [
        [6, 125],
        [6, 663],
      ],
      rail('#ce8744'),
      3,
    );
    for (let i = 0; i < 13; i++) {
      const y = 173 + i * 37;
      c.globalAlpha = Math.min(1, (663 - y) / 61);
      glow(c, 15, y, 16, theme?.light ?? '#00eceb');
      disc(c, 15, y, 3.5, '#e7ffff');
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 3; i++)
      line(
        c,
        [
          [0, 45 + i * 13],
          [78 + i * 8, 64 + i * 13],
          [112 + i * 8, 64 + i * 13],
        ],
        '#ffb641',
        6,
      );
    c.restore();
  }
  for (let i = 0; i < 5; i++) {
    star(c, 260 + (i - 2) * 32, 34 - Math.sin((i * Math.PI) / 4) * 10, i === 2 ? 14 : 9, '#ffc765');
    star(c, 260 + (i - 2) * 40, 723, i === 2 ? 18 : 11, i === 2 ? '#fff6bc' : '#dc8f44');
  }
  c.save();
  c.translate(260, 86);
  c.transform(1, 0, -0.13, 1, 0, 0);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '1000 59px "Microsoft YaHei UI",sans-serif';
  c.lineWidth = 10;
  c.strokeStyle = '#070e23';
  c.strokeText('弹珠机大师', 0, 4);
  c.lineWidth = 4;
  c.strokeStyle = theme?.base ?? '#cf3a22';
  c.strokeText('弹珠机大师', 0, 4);
  c.fillStyle = stops(c.createLinearGradient(0, -26, 0, 29), ['#fffcdb', '#fff0b7', theme?.light ?? '#ff9d22']);
  c.fillText('弹珠机大师', 0, 0);
  c.restore();
  for (const [x, z, r] of pins) {
    const px = (x + 2.98) * 100,
      py = (z + 4.628) * 100;
    c.save();
    c.translate(px + r * 55, py + r * 85);
    c.rotate(-0.54);
    c.scale(1, 1.45);
    glow(c, 0, 0, r * 183, '#000210');
    c.restore();
    const shadowScale = r > 0.1 ? bumperScale : 1;
    disc(c, px + 3 * shadowScale, py + 5 * shadowScale, r * 119, '#010412bd');
    disc(c, px, py, r * 119, r > 0.1 ? '#ff6d28' : '#309699');
    disc(c, px, py, r * 101, '#030c22');
  }
}

function metal(c, x, y, r, gold, skin) {
  disc(c, x + 1, y + r * 0.36, r * 1.1, '#020513ae');
  disc(c, x, y, r * 1.1, skin?.highlight ?? (gold ? '#ffcc78' : '#89edff'));
  const metalColors = gold
    ? ['#ffffff', '#fff8b2', '#efaf44', '#b06221', '#74300c', '#ffd275']
    : ['#ffffff', '#f5ffff', '#a5cae5', '#334560', '#152348', '#a9f6ff'];
  const gradient = c.createRadialGradient(x - r * 0.29, y - r * 0.5, r * 0.04, x, y, r);
  const fill = stops(gradient, skin ? ['#ffffff', skin.highlight, skin.ink, skin.shade, skin.trail] : metalColors);
  disc(c, x, y, r, fill);
  disc(c, x - r * 0.29, y - r * 0.46, r * 0.2, '#ffffff');
  c.beginPath();
  c.arc(x, y, r * 0.76, 0.38, 2.18);
  c.strokeStyle = skin?.highlight ?? (gold ? '#ffab28' : '#bfefff');
  c.lineWidth = r * 0.12;
  c.stroke();
}

function drawSpring(c, project, travel) {
  const [x, start] = project(2.68, 3.91 + travel);
  const end = project(2.68, 4.48)[1],
    r = project(2.87, 4.1)[0] - x;
  const finish = stops(c.createLinearGradient(x - r, 0, x + r, 0), [
    '#705344',
    '#ffde96',
    '#764931',
    '#ffd979',
    '#fff8d4',
    '#c57227',
  ]);
  const gap = (end - start) / 6;
  for (let i = 0; i < 6; i++) {
    const y = start + i * gap;
    const coil = [
      [x - r, y],
      [x + r, y + gap * 0.6],
    ];
    line(c, coil, '#150d1b', gap * 0.96);
    line(c, coil, finish, gap * 0.68);
  }
  c.fillStyle = finish;
  c.fillRect(x - r, start - gap, r * 2, gap);
}
function flatCabinet(image, print, theme) {
  const c = image.getContext('2d');
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.translate(335, 492.5);
  c.fillStyle = stops(c.createLinearGradient(-335, 0, 335, 0), theme ? [theme.base, theme.metal, theme.base, theme.light, theme.base] : [
    '#6e3218',
    '#ffce65',
    '#8e4720',
    '#fff5ab',
    '#71330e',
  ]);
  c.fillRect(-335, -492, 670, 984);
  c.fillStyle = '#0a1226';
  c.fillRect(-307, -472, 614, 944);
  c.drawImage(print, -298, -462.8, 520, 841);
  c.fillStyle = '#080f22';
  c.fillRect(223, -344, 73, 790);
  for (const x of [-313, 226, 306]) {
    const top = x === 226 ? -347 : -465;
    c.fillStyle = stops(c.createLinearGradient(x - 6, 0, x + 7, 0), theme ? [theme.base, theme.metal, theme.base] : ['#63290e', '#ffecaa', '#b2641e']);
    c.fillRect(x - 6, top, 13, 460 - top);
  }
  for (let i = 0; i < layout.pocketCount; i++) {
    const center = (pocketLeft + (i + 0.5) * pocketPitch) * 100;
    c.fillStyle = stops(c.createLinearGradient(0, 376, 0, 441), ['#46647e', '#162739', '#030b16']);
    c.fillRect(center - 18, 376, 36, 65);
    c.fillStyle = '#e7ad54';
    c.fillRect(center - 22, 362, 4, 91);
    disc(c, center, 352, 10, '#ab7b45');
    disc(c, center, 352, 7, '#000615');
  }
  for (const [x, z, r] of pins) metal(c, x * 100, z * 100, r * 100, r < 0.1);
  line(
    c,
    [
      [268, 381],
      [268, 451],
    ],
    '#7b8ca3',
    8,
  );
  line(
    c,
    [
      [268, 389],
      [268, 451],
    ],
    '#17172e',
    3,
  );
  for (const rail of [242, 291])
    line(
      c,
      [
        [rail, -320],
        [rail, 450],
      ],
      '#926330',
      4,
    );
  for (const x of [-319, 319]) for (const y of [-470, -221, 0, 221, 470]) metal(c, x, y, 6, false);
}

function particle(c, theme, x, y, size, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = c.strokeStyle = theme.light;
  c.lineWidth = 1;
  switch (theme.id) {
    case 'sakura':
      c.beginPath();
      c.ellipse(0, 0, size, size * 0.52, 0, 0, tau);
      c.fill();
      break;
    case 'ocean':
      c.beginPath();
      c.arc(0, 0, size, 0, tau);
      c.stroke();
      disc(c, 0, -size / 2, 0.8, '#fff');
      break;
    case 'cyber':
      line(c, [[-size, 0], [1, -size], [0, 0], [size, -size]], theme.light, 1.5);
      break;
    case 'ice':
      for (let i = 0; i < 3; i++) {
        c.rotate(tau / 6);
        line(c, [[0, -size], [0, size]], '#edfaff', 1);
      }
      break;
    case 'lava':
      c.scale(1, 2);
      glow(c, 0, 0, size, '#ff6111');
      disc(c, 0, 0, size / 3, '#fff98c');
      break;
    default:
      star(c, 0, 0, size, theme.light);
  }
  c.restore();
}

function ambient(c, theme, project, now, lite) {
  const [left, top] = project(-2.94, -4.45);
  const [right, bottom] = project(2.1, 2.65);
  const w = right - left, h = bottom - top;
  const time = now / 1000;
  c.save();
  c.beginPath();
  c.rect(left, top, w, h);
  c.clip();
  c.globalCompositeOperation = 'lighter';
  const {id, light} = theme;
  if (id === 'empire' || id === 'ice') {
    const offset = left + w * (id === 'ice' ? 0.5 + Math.sin(time) * 0.42 : (time % 5) / 3 - 0.4);
    c.fillStyle = stops(c.createLinearGradient(offset - w / 4, top, offset, top + h / 5), [light + '00', light + '33', light + '00']);
    c.fillRect(left, top, w, h);
  } else if (id === 'lava') {
    c.globalAlpha = 0.15 + Math.sin(time * 2) * 0.09;
    glow(c, left + w / 2, top + h * 0.4, w * 0.65, '#fa4209');
  } else if (id === 'ocean') {
    c.globalAlpha = 0.18;
    for (let i = 0; i < 3; i++) {
      const y = top + h * 0.25 + Math.sin(time + i) * 14;
      c.beginPath();
      c.moveTo(left, y);
      c.bezierCurveTo(left + w / 3, y - 40, right - w / 3, y + 32, right, y);
      c.strokeStyle = light;
      c.stroke();
    }
  }
  const rising = id === 'ocean' || id === 'lava';
  for (let i = 0; i < (lite ? 7 : 19); i++) {
    const phase = (time * (0.09 + (i % 5) * 0.013) + i * 0.381) % 1;
    const x = left + w * ((i * 0.719 + 0.1) % 1) + Math.sin(time + i) * 7;
    let y = top + h * (rising ? 1 - phase : phase);
    c.globalAlpha = Math.sin(phase * Math.PI) * 0.7;
    if (id === 'cosmos') y = top + h * ((i * 0.381) % 1);
    if (id === 'cyber') glow(c, i % 2 ? left + 6 : right - 5, y, 13, light);
    else particle(c, theme, x, y, 2 + (i % 3), time + i);
  }
  c.restore();
}

function celebration(c, theme, x, y, unit, t, lite) {
  c.save();
  c.globalAlpha = 1 - t * t;
  if (theme.id === 'cosmos' || theme.id === 'ocean') {
    for (let j = 1; j <= 3; j++) {
      c.beginPath();
      c.ellipse(x, y, unit * t * (2 + j), unit * t * j, -0.3, 0, tau);
      c.strokeStyle = j === 2 ? '#fff' : theme.light;
      c.lineWidth = 3 - 2 * t;
      c.stroke();
    }
  }
  const count = lite ? 12 : 25;
  for (let i = 0; i < count; i++) {
    const angle = Math.PI * (i + 0.5) / count;
    const reach = unit * (2 + i % 4) * t;
    const dx = Math.cos(angle) * reach * (theme.id === 'lava' ? 0.26 : 0.76);
    const dy = -Math.sin(angle) * reach + unit * t * t;
    if (theme.id === 'cyber') {
      line(c, [[x, y], [x + dx / 2 + 8, y + dy / 2], [x + dx / 2 - 6, y + dy / 2], [x + dx, y + dy]], theme.light, 1.6);
    } else particle(c, theme, x + dx, y + dy, unit * 0.13, angle * 3 + t * 4);
  }
  c.restore();
}

export function createCabinet(host, reduced) {
  const print = canvas(1040, 1682);
  const flat = canvas(1340, 1970);
  let theme = null;
  enamel(print);
  flatCabinet(flat, print);
  function setTheme(next, art) {
    theme = art ? next : null;
    enamel(print, theme, art);
    flatCabinet(flat, print, theme);
    table?.setTheme(theme);
    decorate();
  }
  const surround = canvas(1, 1);
  surround.className = 'surround';
  host.before(surround);
  const layer = canvas(1, 1),
    c = layer.getContext('2d');
  host.appendChild(layer);
  const flashes = [],
    trail = [];
  let width, height, scale, near, table, winningSlot;
  function resize(close = near) {
    near = close;
    width = host.clientWidth;
    height = host.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    layer.width = Math.max(1, Math.round(width * ratio));
    layer.height = Math.max(1, Math.round(height * ratio));
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    scale = Math.min(width / (near ? 6.56 : 6.76), height / (near ? 9.62 : 10));
    if (table) {
      try {
        table.resize(near);
      } catch (error) {
        fallback(error);
      }
    }
    decorate();
  }
  function decorate() {
    surround.width = layer.width;
    surround.height = layer.height;
    const ctx = surround.getContext('2d');
    if (!width || !height) return;
    ctx.setTransform(layer.width / width, 0, 0, layer.height / height, 0, 0);
    paintSurround(ctx, width, height, project, theme);
  }
  function project(x, z, y = 0.15) {
    return table ? table.project(x, z, y) : [width / 2 + x * scale, height / 2 + z * scale];
  }
  function fallback(error) {
    host.dataset.renderer = '2d';
    if (table) {
      const previous = table;
      table = null;
      previous.canvas.remove();
      decorate();
      try {
        previous.dispose();
      } catch {}
    }
    if (error) console.warn('保持兼容台面', error.message);
  }
  function enhance(module) {
    return module.createTable({host, print, pins, radius, ballY, bumperScale});
  }
  function attach(next) {
    table = next;
    table.setTheme(theme);
    resize();
    if (!table) return;
    host.insertBefore(table.canvas, layer);
    host.dataset.renderer = '3d-' + table.profile;
  }
  function impact(x, z, big = false, prize = false) {
    if (!reduced) flashes.push({x, z, big, prize, start: performance.now()});
  }
  function award(index) {
    winningSlot = index;
    impact(pocketLeft + (index + 0.5) * pocketPitch, 3.76, true, true);
  }
  function draw(now, {x, z, travel, skin, slots, playing, settling}) {
    const gold = skin.id === 'gold';
    const custom = !gold && skin.id !== 'silver';
    if (!settling) winningSlot = null;
    c.clearRect(0, 0, width, height);
    if (table) {
      try {
        table.draw(x, z, travel, skin.material, now, playing);
      } catch (error) {
        fallback(error);
      }
    }
    if (!table) c.drawImage(flat, (width - 6.7 * scale) / 2, (height - 9.85 * scale) / 2, 6.7 * scale, 9.85 * scale);
    const unit = project(1, 3.6)[0] - project(0, 3.6)[0];
    // Inlaid guides run up the spring lane, and fill as the plunger is held.
    const ink = custom ? skin.trail : gold ? '#ffbe48' : '#57faff';
    const lite = table?.profile !== 'high';
    if (theme && !reduced) ambient(c, theme, project, now, lite);
    for (let i = 0; i < 12; i++) {
      const [a, b] = project(layout.laneX, 3.12 - i * 0.54, 0.09);
      const active = travel * 60 > i || (!playing && !reduced && Math.floor(now / 132) % 15 === i);
      const d = unit * 0.116;
      c.globalAlpha = active ? 1 : 0.36;
      if (active) glow(c, a, b, d * 2.8, ink);
      line(
        c,
        [
          [a - d, b + d * 0.53],
          [a, b - d * 0.45],
          [a + d, b + d * 0.53],
        ],
        ink,
        Math.max(1.2, d * 0.36),
      );
    }
    c.globalAlpha = 1;
    // Seat the silver payout ramps below the brass dividers.
    for (let i = 0; i < layout.pocketCount; i++) {
      const center = pocketLeft + (i + 0.5) * pocketPitch;
      const [x1, y1] = project(center, 3.79, 0.06);
      const [x2, y2] = project(center, 4.42, 0.06);
      const half = unit * 0.17;
      c.fillStyle = stops(c.createLinearGradient(0, y1, 0, y2), ['#e3fbff80', '#34639390', '#020f29cf', '#000616']);
      c.beginPath();
      c.moveTo(x1 - half, y1);
      c.lineTo(x1 + half, y1);
      c.lineTo(x2 + half, y2);
      c.lineTo(x2 - half, y2);
      c.fill();
    }
    // Running lamps sit on the cast side rails, clear of the play area.
    for (const side of [-1, 1])
      for (let i = 0; i < 17; i++) {
        const [u, v] = project(side * 3.13, -4.14 + i * 0.51, 0.37);
        const lit = !reduced && (i + Math.floor(now / 155)) % 6 < 2;
        if (lit) glow(c, u, v, unit * 0.15, '#ff9814');
        disc(c, u, v, unit * 0.036, lit ? '#ffffd8' : '#ffe097');
      }
    for (const {index, multiplier} of slots) {
      const center = pocketLeft + (index + 0.5) * pocketPitch;
      const [u, v] = project(center, 3.46, 0.2),
        [bx, by] = project(center, 4.36, 0.13);
      const w = unit * pocketPitch,
        h = by - v,
        won = settling && index === winningSlot;
      const pulse = reduced ? 0.85 : 0.85 + 0.15 * Math.cos(now * 0.008 + index);
      c.save();
      c.globalAlpha = winningSlot != null && !won ? 0.36 : won ? 1 : pulse;
      glow(c, u, v, w * (won ? 2.4 : 1.3), '#ff1428');
      c.fillStyle = stops(c.createLinearGradient(0, v - h, 0, by), ['#ff202000', '#ff2b33', '#ffe789', '#ff1625']);
      c.beginPath();
      c.moveTo(u - 0.39 * w, v - h);
      c.lineTo(u + 0.39 * w, v - h);
      c.lineTo(bx + 0.38 * w, by);
      c.lineTo(bx - 0.38 * w, by);
      c.fill();
      if (won) {
        const beam = stops(c.createLinearGradient(0, v - 5 * w, 0, v), ['#ffaf0600', '#ff471980', '#ffe49b']);
        c.fillStyle = beam;
        c.beginPath();
        c.moveTo(u - 1.65 * w, v - 5 * w);
        c.lineTo(u + 1.65 * w, v - 5 * w);
        c.lineTo(u + w * 0.42, v);
        c.lineTo(u - w * 0.42, v);
        c.fill();
        c.shadowColor = '#ffb414';
        c.shadowBlur = 12;
        line(
          c,
          [
            [u - w * 0.48, v],
            [bx - w * 0.48, by],
            [bx + w * 0.48, by],
            [u + w * 0.48, v],
          ],
          '#fff69c',
          2.3,
        );
        c.shadowBlur = 0;
      }
      line(
        c,
        [
          [bx - w * 0.26, by - h * 0.45],
          [bx, by - h * 0.3],
          [bx + w * 0.26, by - h * 0.45],
        ],
        '#fffab3',
        w * 0.09,
      );
      c.fillStyle = '#ffdb76';
      c.fillRect(u - w * 0.49, v - w * 0.42, w * 0.98, w * 0.84);
      c.fillStyle = stops(
        c.createLinearGradient(0, v - w * 0.36, 0, v + w * 0.36),
        won ? ['#fff9d8', '#ffef88', '#ff8a21'] : ['#ff4437', '#ed001a', '#8f031d'],
      );
      c.fillRect(u - w * 0.44, v - w * 0.36, w * 0.88, w * 0.72);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = won ? '#7d040a' : 'white';
      c.font = '900 ' + Math.max(10, w * 0.56) + 'px Arial';
      c.fillText(multiplier + '×', u, v + 0.5, w * 0.84);
      c.restore();
    }
    const [u, v] = project(x, z + travel, ballY),
      r = (radius * (project(x + 1, z + travel, ballY)[0] - u)) / (table?.widthScale || 1);
    if (!playing) trail.length = 0;
    if (playing && !reduced) {
      trail.push([u, v]);
      if (trail.length > 8) trail.shift();
      const trailInk = skin.trail;
      for (let i = 1; i < trail.length; i++) {
        c.globalAlpha = i * 0.085;
        const color = skin.id === 'galaxy' ? 'hsl(' + (now / 8 + i * 42) + ',100%,68%)' : trailInk;
        line(c, [trail[i - 1], trail[i]], color, r * i * 0.23);
        const [a, b] = trail[i];
        if (skin.id === 'frost') star(c, a, b, r * 0.52, '#dafbff');
        if (skin.id === 'flame') glow(c, a + Math.sin(i * 4) * r * 0.46, b, r * 0.87, i % 2 ? '#fff834' : '#ff3409');
        if (skin.id === 'violet') line(c, [trail[i - 1], [a + (i % 2 ? -r : r), b], trail[i]], '#efdfff', 1.3);
      }
      trail.forEach(([a, b], i) => {
        c.globalAlpha = (i + 1) / 30;
        disc(c, a, b, (r * (i + 1)) / 9, trailInk);
      });
      c.globalAlpha = 1;
    }
    if (!table) {
      drawSpring(c, project, travel);
      metal(c, u, v, r, gold, custom ? skin : null);
    }
    c.beginPath();
    c.arc(u, v, r * 1.08, 0, tau);
    c.lineWidth = Math.max(0.75, r * 0.12);
    c.strokeStyle = custom ? skin.highlight : gold ? '#ffdb53' : '#96ffff';
    c.shadowColor = custom ? skin.trail : gold ? '#ffc413' : '#16ffff';
    c.shadowBlur = r;
    c.stroke();
    c.shadowBlur = 0;
    if (skin.id === 'void' || skin.id === 'galaxy') {
      const angle = reduced ? -0.45 : Math.sin(now / 700) * 0.65;
      c.beginPath();
      c.ellipse(u, v, r * 1.55, r * 0.53, angle, 0, tau);
      c.strokeStyle = skin.trail;
      c.stroke();
      if (skin.id === 'galaxy') star(c, u + r * Math.cos(angle * 4), v - r * 0.6, r * 0.6, '#fff');
    }
    if (gold) {
      c.save();
      c.translate(u, v);
      c.rotate(playing ? (x + z) / radius : -0.62);
      line(
        c,
        [
          [-r * 0.9, 0],
          [r * 0.9, 0],
        ],
        '#99450a',
        r * 0.28,
      );
      line(
        c,
        [
          [-r * 0.9, -r * 0.07],
          [r * 0.9, -r * 0.07],
        ],
        '#fff1a8',
        r * 0.1,
      );
      c.restore();
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i],
        t = Math.max(0, (now - f.start) / (f.prize ? 1050 : f.big ? 510 : 315));
      if (t >= 1) {
        flashes.splice(i, 1);
        continue;
      }
      const [a, b] = project(f.x, f.z, 0.23),
        d = unit * (f.big ? 0.88 : 0.56);
      if (f.prize && theme) {
        celebration(c, theme, a, b, unit, t, lite);
        continue;
      }
      if (f.prize) {
        c.globalAlpha = 1 - t * t;
        for (let k = 0; k < 18; k++) {
          const vx = Math.cos(k * 5.1) * 1.65,
            vy = 2.8 + (k % 5) * 0.63;
          star(
            c,
            a + unit * vx * t,
            b - unit * t * (vy - 3 * t),
            unit * (0.06 + (k % 3) * 0.025),
            k % 2 ? '#ffb728' : '#fff7cd',
          );
        }
      }
      c.globalAlpha = 1 - t;
      glow(c, a, b, d * 0.72, f.big ? '#ff7814' : '#32e9ff');
      for (let j = 0; j < 10; j++) {
        const angle = (tau * j) / 10 + i,
          length = d * (0.4 + 0.7 * t) * (j % 2 ? 0.72 : 1);
        const dx = length * Math.cos(angle),
          dy = length * Math.sin(angle);
        line(
          c,
          [
            [a + dx * 0.56, b + dy * 0.56],
            [a + dx, b + dy],
          ],
          j % 2 ? '#ffffff' : '#ffcf54',
          2 * (1 - t) + 0.5,
        );
      }
      c.globalAlpha = 1;
    }
  }
  fallback();
  resize(false);
  return {
    resize,
    setTheme,
    draw,
    enhance,
    attach,
    impact,
    award,
    get widthScale() {
      return table?.widthScale || 1;
    },
  };
}
