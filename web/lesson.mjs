import { captionFor, lessons, secondsPerStep } from './lesson-content.mjs';
import { colors, drawLesson } from './lesson-drawing.mjs';

const lesson = document.getElementById('method');
const get = id => document.getElementById(id);
const chapters = Array.from(lesson.querySelectorAll('[data-chapter]'));
const choices = lessons.map(() => 0);
const total = lessons.reduce((n, scene) => n + scene.steps.length, 0);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const seek = get('lesson-seek');
const canvas = get('lesson-canvas');
let position = 0, playing = false, started = 0, startingPosition = 0;
let animation = 0, timer = 0, lastStep = -1, lastChapter = -1, lastWidth = 0;

function cancelTick() {
  cancelAnimationFrame(animation);
  clearTimeout(timer);
}

function updateChoices(chapter) {
  const group = get('lesson-options');
  group.replaceChildren();
  lessons[chapter].options.forEach((name, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.setAttribute('aria-pressed', String(choices[chapter] === index));
    button.addEventListener('click', () => {
      choices[chapter] = index;
      for (const [i, other] of Array.from(group.children).entries()) other.setAttribute('aria-pressed', String(i === index));
      const step = Math.min(2, Math.floor(position) - chapter * 3);
      go(chapter * 3 + Math.max(chapter === 0 ? 1 : 2, step) + .65);
    });
    group.append(button);
  });
}

function render(force = false) {
  const index = Math.min(total - 1, Math.floor(position));
  const chapter = Math.floor(index / 3), step = index % 3;
  const scene = lessons[chapter];
  if (chapter !== lastChapter) {
    lesson.style.setProperty('--signal', colors[chapter]);
    chapters.forEach((b,i) => b.setAttribute('aria-pressed', String(chapter === i)));
    get('lesson-scene-name').textContent = scene.slate;
    get('lesson-counter').textContent = String(chapter + 1).padStart(2, '0') + ' / 04';
    get('lesson-basis').replaceChildren(...scene.links.map(([name, href]) => {
      const a = document.createElement('a'); a.textContent = name; a.href = href; a.target = '_blank'; a.rel = 'noreferrer'; return a;
    }));
    updateChoices(chapter);
  }
  if (force || index !== lastStep) {
    const [heading, copy] = captionFor(chapter, step, choices[chapter]);
    get('lesson-line').textContent = heading;
    get('lesson-text').textContent = copy;
    get('lesson-step').textContent = '第 ' + (step + 1) + ' 步 / 共 3 步';
    seek.setAttribute('aria-valuetext', scene.name + '，第 ' + (step + 1) + ' 步，' + heading);
  }
  seek.value = String(position);
  get('lesson-prev').disabled = position < 1;
  get('lesson-next').disabled = position >= total;
  const playLabel = playing ? '暂停' : position >= total ? '重播' : '播放';
  get('lesson-play-icon').textContent = playing ? 'Ⅱ' : '▶';
  get('lesson-play-text').textContent = playLabel;
  get('lesson-play').setAttribute('aria-label', playLabel + '动画');
  const width = canvas.clientWidth;
  if (!reduced.matches || force || index !== lastStep || width !== lastWidth) {
    drawLesson(canvas, chapter, step, reduced.matches ? 1 : Math.min(1,position-index), choices[chapter], width, Math.min(2,window.devicePixelRatio || 1));
  }
  lastWidth = width; lastStep = index; lastChapter = chapter;
}

function go(value) {
  playing = false; cancelTick();
  position = Math.max(0, Math.min(total,value));
  get('lesson-caption').setAttribute('aria-live','polite');
  render(true);
}

function tick(now) {
  if (!playing) return;
  position = Math.min(total, startingPosition + (now - started) / (secondsPerStep * 1000));
  if (position >= total) { go(total); return; }
  render();
  if (reduced.matches) timer = setTimeout(() => tick(performance.now()), Math.max(16, (Math.floor(position) + 1 - position) * secondsPerStep * 1000));
  else animation = requestAnimationFrame(tick);
}

function toggle() {
  if (playing) { go(startingPosition + (performance.now() - started) / (secondsPerStep * 1000)); return; }
  if (position >= total) position = 0;
  started = performance.now(); startingPosition = position; playing = true;
  get('lesson-caption').setAttribute('aria-live','off');
  tick(started);
}

function jump(delta) {
  const dest = Math.max(0, Math.min(total, Math.floor(position) + delta));
  go(dest === total ? total : dest + .65);
}

get('lesson-play').addEventListener('click', toggle);
get('lesson-prev').addEventListener('click', () => jump(-1));
get('lesson-next').addEventListener('click', () => jump(1));
chapters.forEach((button, i) => button.addEventListener('click', () => go(i * 3 + .35)));
seek.addEventListener('input', () => go(Number(seek.value)));
seek.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault(); jump(event.key === 'ArrowLeft' ? -1 : 1);
});
reduced.addEventListener('change', () => { cancelTick(); if (playing) tick(performance.now()); else render(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) toggle(); });
new ResizeObserver(() => render(true)).observe(canvas.parentElement);
new IntersectionObserver(entries => { if (!entries[0].isIntersecting && playing) toggle(); }).observe(lesson);
render(true);
