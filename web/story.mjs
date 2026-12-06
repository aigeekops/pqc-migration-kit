import { writeText } from './language-ui.mjs';
import { translate } from './i18n.mjs';
import { stories } from './stories.mjs';

const canvas = document.getElementById('order-art');
const ctx = canvas.getContext('2d');
const css = getComputedStyle(canvas);
const paint = (name) => css.getPropertyValue(name).trim();
const colors = {
  background: paint('--story-bg'),
  grid: paint('--story-grid'),
  line: paint('--story-line'),
  caption: paint('--secondary-on-dark'),
  label: paint('--on-dark'),
  signal: paint('--signal'),
  risk: paint('--risk-light')
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let area = 'https',
  step = 0,
  playing = false,
  frame,
  began = 0;
const duration = 4800;
const $ = (id) => document.getElementById(id);
function rect(x, y, w, h, fill, r = 0) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}
function line(points, color, width = 2, dash = []) {
  ctx.beginPath();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
}
function circle(x, y, r, color) {
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
function text(label, x, y, size, color, align = 'left', weight = 600) {
  ctx.font = weight + ' ' + size + 'px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(translate(label), x, y, align === 'center' ? 180 : 350);
}
function board(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.17);
  rect(-80, -46, 168, 99, '#0c2937', 12);
  rect(-86, -54, 168, 99, '#54a7ad', 11);
  rect(-83, -51, 162, 93, '#19697b', 9);
  for (let i = 0; i < 13; i++)
    for (const yy of [-42, 32]) {
      circle(-64 + i * 10, yy, 3.7, '#e2c990');
      circle(-64 + i * 10, yy, 1.9, '#1a394b');
    }
  for (let i = 0; i < 6; i++) {
    line(
      [
        [-52, -28 + i * 5],
        [-23, -28 + i * 5],
        [-14, -18 + i * 5],
        [11, -18 + i * 5]
      ],
      '#86c4c7',
      1.4
    );
  }
  rect(-13, -27, 63, 49, '#a7c2d2', 4);
  rect(-9, -23, 55, 41, '#dfedf4', 3);
  text('ESP-32', 18, -6, 12, '#24485d', 'center', 750);
  for (let i = 0; i < 4; i++) {
    rect(59, -24 + i * 10, 9, 4, '#c5cbd0', 1);
    rect(-45 + i * 8, 16, 4, 7, '#d9c68f', 1);
  }
  rect(-94, -17, 25, 28, '#dae5ed', 4);
  rect(-96, -13, 8, 20, '#92a9bc', 2);
  circle(58, 20, 3, '#7aeee0');
  ctx.restore();
}
function objectIcon(kind, x, y) {
  ctx.save();
  ctx.translate(x, y);
  const light = '#c8e9f2',
    ink = '#183c53',
    gold = '#f1c581';
  if (kind === 'browser') {
    rect(-69, -52, 138, 101, '#8caec7', 7);
    rect(-66, -49, 132, 91, '#eff8fb', 5);
    rect(-66, -49, 132, 15, '#c5dce9', 4);
    for (let i = 0; i < 3; i++) circle(-57 + i * 7, -42, 2, '#58778f');
    ctx.save();
    ctx.translate(-18, -1);
    ctx.scale(0.36, 0.36);
    board(0, 0);
    ctx.restore();
    rect(22, -15, 31, 4, '#607d92', 1);
    rect(22, -5, 24, 3, '#9ebbc9', 1);
    rect(19, 6, 36, 13, '#006d76', 3);
    text('下单', 37, 12, 8, '#f6ffff', 'center');
    rect(-48, 28, 96, 3, '#c4d5df', 1);
  }
  if (kind === 'shop') {
    rect(-51, -22, 100, 70, '#d2e5ef', 4);
    rect(-57, -39, 112, 28, '#3f98a4', 3);
    for (let i = 0; i < 6; i++) rect(-55 + i * 18, -37, 9, 26, '#bdede6', 2);
    rect(-40, 0, 49, 33, '#204c65', 3);
    rect(18, -2, 22, 49, '#60849b', 2);
    text('网店', -15, 16, 14, '#f2fcfe', 'center');
  }
  if (kind === 'packet') {
    rect(-57, -33, 113, 66, '#7baec0', 8);
    rect(-52, -28, 103, 56, '#23465e', 5);
    for (let i = 0; i < 3; i++)
      text(i % 2 ? '1010 0110' : '0110 1001', 0, -14 + i * 14, 11, '#c3ecf2', 'center');
  }
  if (kind === 'pqkey') {
    ctx.save();
    ctx.scale(0.92, 0.92);
    objectIcon('key', 0, 0);
    ctx.restore();
    text('ML-KEM', 0, 35, 11, '#b0eee6', 'center');
  }

  if (kind === 'receipt' || kind === 'certificate') {
    ctx.rotate(0.085);
    rect(-57, -52, 115, 105, '#819daf', 4);
    rect(-62, -57, 115, 105, '#f7f5e9', 4);
    text(kind === 'receipt' ? '订单 #042' : '网站证书', -48, -37, 14, ink);
    for (let i = 0; i < 3; i++) rect(-48, -15 + i * 10, i === 2 ? 32 : 73, 3, '#738a99', 1);
    if (kind === 'receipt') {
      for (let i = 0; i < 19; i++) rect(-48 + i * 4, 21, i % 3 ? 1 : 3, 12, ink);
    } else {
      circle(29, 18, 15, '#a07037');
      circle(29, 18, 10, gold);
      text('✓', 29, 18, 15, ink, 'center');
    }
  }
  if (kind === 'vault') {
    for (let i = 2; i >= 0; i--) {
      const h = i * 19;
      rect(-48, -34 + h, 96, 20, '#537f9a', 3);
      ctx.beginPath();
      ctx.ellipse(0, -33 + h, 48, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = i ? '#7cb6c8' : '#b6dde5';
      ctx.fill();
      circle(32, -24 + h, 2.3, '#6de4d9');
    }
  }
  if (kind === 'key' || kind === 'shield') {
    if (kind === 'key') {
      ctx.rotate(-0.35);
      circle(-24, 0, 20, gold);
      circle(-24, 0, 9, ink);
      rect(-9, -6, 52, 12, gold, 2);
      rect(25, 4, 7, 12, gold);
      rect(37, 4, 7, 9, gold);
    } else {
      line(
        [
          [-31, -28],
          [0, -38],
          [31, -28],
          [27, 9],
          [15, 27],
          [0, 38],
          [-15, 27],
          [-27, 9],
          [-31, -28]
        ],
        light,
        5
      );
      line(
        [
          [-14, 0],
          [-3, 13],
          [18, -12]
        ],
        gold,
        6
      );
    }
  }
  if (kind === 'wallet') {
    rect(-53, -31, 105, 65, '#a58365', 9);
    rect(-55, -36, 104, 65, '#ead0aa', 9);
    rect(14, -15, 42, 25, '#9e6e52', 6);
    circle(41, -2, 4, light);
    line(
      [
        [-43, -22],
        [-3, -22]
      ],
      '#86674f',
      2
    );
  }
  if (kind === 'lock') {
    ctx.beginPath();
    ctx.strokeStyle = gold;
    ctx.lineWidth = 7;
    ctx.arc(0, -11, 18, Math.PI, 0);
    ctx.stroke();
    rect(-26, -10, 52, 42, gold, 6);
    circle(0, 6, 5, ink);
    rect(-2, 9, 4, 11, ink);
  }
  ctx.restore();
}
const visuals = {
  https: [
    ['browser', 'shop'],
    ['packet', 'lock'],
    ['key', 'pqkey']
  ],
  identity: [
    ['browser', 'shop'],
    ['certificate', 'shop'],
    ['certificate', 'browser']
  ],
  storage: [
    ['receipt', 'vault'],
    ['vault', 'key'],
    ['vault', 'key']
  ],
  bitcoin: [
    ['wallet', 'receipt'],
    ['receipt', 'key'],
    ['receipt', 'wallet']
  ]
};
function draw(progress = 0.56) {
  if (!ctx) return;
  const width = canvas.getBoundingClientRect().width;
  if (!width) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1),
    h = 234;
  const w = Math.round(width * dpr),
    height = Math.round(((width * h) / 520) * dpr);
  if (canvas.width !== w || canvas.height !== height) {
    canvas.width = w;
    canvas.height = height;
  }
  ctx.setTransform(canvas.width / 520, 0, 0, canvas.height / h, 0, 0);
  const st = stories[area],
    copy = st.steps[step],
    accent = step === 1 ? colors.risk : colors.signal;
  rect(0, 0, 520, h, colors.background);
  ctx.fillStyle = colors.grid;
  for (let x = 9; x < 520; x += 16) for (let y = 10; y < h; y += 16) ctx.fillRect(x, y, 1.2, 1.2);
  text('开发板网店  /  ' + st.scene, 20, 23, 12, colors.caption);
  text('0' + (step + 1) + ' / 03', 500, 23, 12, accent, 'right');
  const l = 116,
    r = 404,
    cy = 112;
  line(
    [
      [l + 45, cy],
      [r - 48, cy]
    ],
    colors.line,
    2,
    [3, 5]
  );
  const t = reduced.matches ? 0.55 : Math.min(0.96, Math.max(0.04, progress));
  const px = l + 68 + (r - l - 134) * t;
  circle(px, cy, 7, accent);
  circle(px, cy, 3, colors.label);
  objectIcon(visuals[area][step][0], l, cy);
  objectIcon(visuals[area][step][1], r, cy);
  text(copy[2], l, 194, 16, colors.label, 'center');
  text(copy[4], r, 194, 16, colors.label, 'center');
  text(copy[3], 260, 80, 14, accent, 'center');
  line(
    [
      [20, 215],
      [500, 215]
    ],
    colors.grid,
    1
  );
  line(
    [
      [20, 215],
      [20 + (480 * (step + t)) / 3, 215]
    ],
    accent,
    3
  );
}
function show() {
  const s = stories[area],
    current = s.steps[step];
  writeText($('story-caption'), current[1]);
  writeText($('story-title'), s.title);
  writeText($('story-intro'), s.intro);
  writeText($('story-owner'), s.owner);
  writeText($('story-action'), s.action);
  writeText($('story-check'), s.verify);
  writeText($('story-play'), playing ? '暂停演示' : step === 2 ? '重播演示' : '播放演示');
  const buttons = [...$('story-steps').children];
  buttons.forEach((b, i) => {
    writeText(b, s.steps[i][0]);
    b.setAttribute('aria-pressed', String(i === step));
  });
  draw();
}
function stop() {
  playing = false;
  cancelAnimationFrame(frame);
}
function tick(now) {
  if (!playing) return;
  const t = (now - began) / duration;
  if (t >= 1) {
    if (step === 2) {
      stop();
      show();
      return;
    }
    step++;
    began = now;
    show();
  }
  if (!reduced.matches) draw(Math.min(1, (now - began) / duration));
  frame = requestAnimationFrame(tick);
}
export function selectStory(page) {
  stop();
  area = page;
  step = 0;
  show();
}
export function pauseStory() {
  stop();
  show();
}
for (let i = 0; i < 3; i++) {
  const b = document.createElement('button');
  b.type = 'button';
  if (i === 1) b.dataset.phase = 'risk';
  b.addEventListener('click', () => {
    stop();
    step = i;
    show();
  });
  $('story-steps').append(b);
}
$('story-play').addEventListener('click', () => {
  if (playing) {
    stop();
    show();
    return;
  }
  if (step === 2) step = 0;
  playing = true;
  began = performance.now();
  show();
  frame = requestAnimationFrame(tick);
});
new ResizeObserver(() => draw()).observe(canvas);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) pauseStory();
});
new IntersectionObserver((entries) => {
  if (!entries[0].isIntersecting && playing) pauseStory();
}).observe(canvas);
reduced.addEventListener('change', () => draw());

window.addEventListener('pqc:language', () => draw());
