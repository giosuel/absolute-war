import './style.css';
import * as B from './game/balance';
import type { Level, Mode } from './game/level';
import { generate } from './game/generator';
import { createGame, footprint, step, type GameEvent, type GameState } from './game/sim';
import { decide } from './game/bot';
import { weaponName } from './game/weapons';
import { format } from './core/num';
import { Input } from './core/input';
import { Renderer } from './render/renderer';
import { Stage } from './render/stage';
import { clock } from './render/soldiers';
import { loadTroops } from './render/vat';
import { MAP_NAMES } from './render/maps';
import { load, store, type Save } from './app/save';
import { Sound } from './app/audio';
import { showIntro } from './app/intro';

/*
 * The app: menus, the HUD and the loop that steps the simulation at a fixed 60 Hz and draws it.
 * Behind the menus the balance bot plays a level, so the title screen shows the game itself.
 */

type Screen = 'menu' | 'levels' | 'settings' | 'play' | 'pause' | 'result' | 'loading';

const canvas = document.querySelector('#game') as HTMLCanvasElement;
const hudRoot = document.querySelector('#hud') as HTMLElement;
const ui = document.querySelector('#ui') as HTMLElement;

const save: Save = load();
const renderer = new Renderer(canvas);
const stage = new Stage(renderer, hudRoot, { unitCap: 1000, enemyCap: 800, boltCap: 600, reducedMotion: false });
const input = new Input(canvas);
const sound = new Sound();

let screen: Screen = 'loading';
let game: GameState;
let target = 0;
let botTarget = 0;
let attract = true;
let ended = false;

// ---- Settings ----

function applySettings(): void {
  const s = save.settings;
  sound.enabled = s.sound;
  renderer.bloomEnabled = s.quality === 'high';
  renderer.maxPixelRatio = s.quality === 'high' ? 2 : 1;
  renderer.resize();
  stage.options.unitCap = s.quality === 'high' ? 1000 : 450;
  stage.options.enemyCap = s.quality === 'high' ? 800 : 350;
  stage.options.boltCap = s.quality === 'high' ? 600 : 220;
  stage.options.reducedMotion = s.reducedMotion;
  stage.effects.reduced = s.reducedMotion;
}

function buzz(ms: number): void {
  if (save.settings.vibration) navigator.vibrate?.(ms);
}

// ---- HUD ----

const hud = document.createElement('div');
hud.className = 'play-hud';
hud.innerHTML = `
  <div class="top">
    <div class="title"><b></b><span></span></div>
    <button class="pause" aria-label="Pause">II</button>
  </div>
  <div class="bossbar"><div class="name"></div><div class="bar"><i></i></div></div>
  <div class="weapon"></div>
  <div class="toast"></div>
  <div class="hint">Drag to steer</div>`;
ui.appendChild(hud);
const hudTitle = hud.querySelector('.title b') as HTMLElement;
const hudSub = hud.querySelector('.title span') as HTMLElement;
const bossBar = hud.querySelector('.bossbar') as HTMLElement;
const bossName = hud.querySelector('.bossbar .name') as HTMLElement;
const bossFill = hud.querySelector('.bossbar i') as HTMLElement;
const weaponChip = hud.querySelector('.weapon') as HTMLElement;
const toastEl = hud.querySelector('.toast') as HTMLElement;
const hint = hud.querySelector('.hint') as HTMLElement;
hud.querySelector('.pause')!.addEventListener('click', () => pause());

let toastTimer = 0;
function toast(text: string, kind = ''): void {
  toastEl.textContent = text;
  toastEl.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastEl.className = 'toast'), 1400);
}

function updateHud(): void {
  const b = game.boss;
  bossBar.classList.toggle('show', !!b && !b.dead && !attract);
  if (b) {
    const phases = b.spec.phases.length;
    bossName.textContent = b.spec.name + (phases > 1 ? `  ·  phase ${b.phase + 1}/${phases}` : '');
    bossFill.style.width = `${Math.max(0, (b.hp / b.maxHp) * 100)}%`;
  }
  const text = weaponName(game.squad.weapon);
  if (weaponChip.textContent !== text) weaponChip.textContent = text;
}

// ---- Screens ----

const panel = document.createElement('div');
panel.className = 'screen';
ui.appendChild(panel);

function show(s: Screen, html = ''): void {
  screen = s;
  ui.dataset.screen = s;
  panel.innerHTML = html;
  panel.classList.toggle('open', html !== '');
  hud.classList.toggle('show', s === 'play' || s === 'pause');
  // The floating counts belong to the game; over menus they're clutter.
  hudRoot.style.visibility = s === 'play' ? 'visible' : 'hidden';
}

function on(selector: string, fn: () => void): void {
  panel.querySelectorAll<HTMLElement>(selector).forEach((el) =>
    el.addEventListener('click', () => {
      sound.unlock();
      sound.click();
      fn();
    }),
  );
}

function menu(): void {
  const endlessOpen = save.unlocked > B.ENDLESS_UNLOCK;
  const done = save.current > B.CAMPAIGN_LEVELS;
  const endlessLabel = endlessOpen
    ? `Endless${save.endlessBest ? ` &middot; best stage ${save.endlessBest}` : ''}`
    : `Endless &middot; clear level ${B.ENDLESS_UNLOCK}`;
  show(
    'menu',
    `<div class="menu">
      <h1>ABSOLUTE<br><span>WAR</span></h1>
      <button class="big" data-play>${done ? 'Campaign complete' : `Play &middot; Level ${save.current}`}</button>
      <button data-levels>Levels</button>
      <button data-endless ${endlessOpen ? '' : 'disabled'}>${endlessLabel}</button>
      <button data-settings>Settings</button>
      <footer>Open source &middot; no ads &middot; no tracking &middot; MIT</footer>
    </div>`,
  );
  on('[data-play]', () => (done ? levels() : start(save.current, 'campaign')));
  on('[data-levels]', levels);
  on('[data-endless]', () => endlessOpen && start(1, 'endless'));
  on('[data-settings]', () => settings());
}

function levels(): void {
  let html = '<div class="levels"><h2>Levels</h2>';
  for (let m = 0; m < B.MAPS; m++) {
    html += `<section><h3>${m + 1}. ${MAP_NAMES[m]}</h3><div class="grid">`;
    for (let i = 1; i <= B.LEVELS_PER_MAP; i++) {
      const n = m * B.LEVELS_PER_MAP + i;
      const locked = n > save.unlocked;
      const cls = [i === B.LEVELS_PER_MAP ? 'boss' : '', n < save.unlocked ? 'done' : '', n === save.current ? 'current' : ''].join(' ');
      html += `<button class="${cls}" data-level="${n}" ${locked ? 'disabled' : ''}>${n}</button>`;
    }
    html += '</div></section>';
  }
  html += '<button class="back" data-back>Back</button></div>';
  show('levels', html);
  panel.querySelectorAll<HTMLElement>('[data-level]').forEach((el) =>
    el.addEventListener('click', () => {
      sound.unlock();
      sound.click();
      start(Number(el.dataset.level), 'campaign');
    }),
  );
  on('[data-back]', menu);
}

function settings(armedReset = false): void {
  const s = save.settings;
  const row = (key: string, label: string, value: string) =>
    `<button class="row" data-set="${key}"><span>${label}</span><b>${value}</b></button>`;
  show(
    'settings',
    `<div class="settings"><h2>Settings</h2>
      ${row('sound', 'Sound', s.sound ? 'On' : 'Off')}
      ${row('vibration', 'Vibration', s.vibration ? 'On' : 'Off')}
      ${row('quality', 'Graphics', s.quality === 'high' ? 'High' : 'Battery saver')}
      ${row('reducedMotion', 'Reduce motion', s.reducedMotion ? 'On' : 'Off')}
      <button class="row danger" data-reset><span>${armedReset ? 'Tap again to erase all progress' : 'Reset progress'}</span></button>
      <button class="back" data-back>Back</button>
      <p class="about">Absolute War is free and open source (MIT). It runs offline and keeps nothing but your progress, on this device.</p>
    </div>`,
  );
  panel.querySelectorAll<HTMLElement>('[data-set]').forEach((el) =>
    el.addEventListener('click', () => {
      sound.unlock();
      const k = el.dataset.set as keyof Save['settings'];
      if (k === 'quality') s.quality = s.quality === 'high' ? 'low' : 'high';
      else s[k] = !s[k];
      store(save);
      applySettings();
      sound.click();
      settings();
    }),
  );
  on('[data-reset]', () => {
    if (!armedReset) return settings(true);
    Object.assign(save, { unlocked: 1, current: 1, endlessBest: 0 });
    store(save);
    settings();
  });
  on('[data-back]', menu);
}

function pause(): void {
  if (screen !== 'play') return;
  show(
    'pause',
    `<div class="dialog"><h2>Paused</h2>
      <button class="big" data-resume>Resume</button>
      <button data-restart>Restart</button>
      <button data-quit>Quit to menu</button></div>`,
  );
  on('[data-resume]', () => show('play'));
  on('[data-restart]', () => start(game.level.number, game.level.mode));
  on('[data-quit]', quit);
}

function quit(): void {
  startAttract();
  menu();
}

// ---- Running levels ----

function title(level: Level): [string, string] {
  if (level.mode === 'endless') return [`Endless · Stage ${level.number}`, MAP_NAMES[level.map]];
  const boss = level.mapLevel === B.LEVELS_PER_MAP - 1 ? ' · Map boss' : '';
  return [`Level ${level.number}`, MAP_NAMES[level.map] + boss];
}

function begin(level: Level, isAttract: boolean): void {
  game = createGame(level, 1);
  stage.load(level);
  target = 0;
  botTarget = 0;
  ended = false;
  attract = isAttract;
  ui.classList.toggle('attract', isAttract);
  const [t, sub] = title(level);
  hudTitle.textContent = t;
  hudSub.textContent = sub;
}

let attractNext = 0;
function startAttract(): void {
  // The title screen shows an early level of each map in turn.
  const n = (attractNext % B.MAPS) * B.LEVELS_PER_MAP + 3;
  attractNext++;
  begin(generate(n, 'campaign'), true);
}

function start(number: number, mode: Mode): void {
  show('loading', '<div class="dialog"><h2>Deploying…</h2></div>');
  // Generating a level can take a few hundred ms (it plays it once); let the overlay paint first.
  setTimeout(() => {
    const level = generate(number, mode);
    if (mode === 'campaign') {
      save.current = number;
      store(save);
    }
    begin(level, false);
    show('play');
    hint.classList.toggle('show', number === 1 && mode === 'campaign');
    if (level.mapLevel === B.LEVELS_PER_MAP - 1 && mode === 'campaign') toast('A map boss waits at the end', 'boss');
  }, 40);
}

function finish(won: boolean): void {
  const level = game.level;
  if (attract) {
    startAttract();
    return;
  }
  if (won) sound.win();
  else sound.lose();
  const left = format(game.squad.n);
  if (level.mode === 'endless') {
    if (won) {
      save.endlessBest = Math.max(save.endlessBest, level.number);
      store(save);
      toast(`Stage ${level.number} cleared`, 'good');
      setTimeout(() => start(level.number + 1, 'endless'), 900);
      return;
    }
    const best = Math.max(save.endlessBest, level.number - 1);
    show(
      'result',
      `<div class="dialog lost"><h2>Squad lost</h2>
        <p>You reached stage <b>${level.number}</b>. Best: stage ${best}.</p>
        <button class="big" data-retry>Start again</button>
        <button data-quit>Menu</button></div>`,
    );
    on('[data-retry]', () => start(1, 'endless'));
    on('[data-quit]', quit);
    return;
  }
  if (won) {
    const next = level.number + 1;
    save.unlocked = Math.max(save.unlocked, next);
    save.current = next;
    store(save);
    if (level.number === B.CAMPAIGN_LEVELS) return ending();
    const lastOfMap = level.mapLevel === B.LEVELS_PER_MAP - 1;
    show(
      'result',
      `<div class="dialog won"><h2>Level ${level.number} cleared</h2>
        <p><b>${left}</b> soldiers made it.</p>
        ${level.number === B.ENDLESS_UNLOCK ? '<p class="new">Endless mode unlocked</p>' : ''}
        ${lastOfMap ? `<p class="new">Next map: ${MAP_NAMES[level.map + 1]}</p>` : ''}
        <button class="big" data-next>Next level</button>
        <button data-quit>Menu</button></div>`,
    );
    on('[data-next]', () => start(next, 'campaign'));
    on('[data-quit]', quit);
  } else {
    const b = game.boss;
    show(
      'result',
      `<div class="dialog lost"><h2>Squad lost</h2>
        <p>Level ${level.number}${b ? ` &middot; ${b.spec.name} had ${Math.ceil((b.hp / b.maxHp) * 100)}% left` : ''}</p>
        <button class="big" data-retry>Retry</button>
        <button data-quit>Menu</button></div>`,
    );
    on('[data-retry]', () => start(level.number, 'campaign'));
    on('[data-quit]', quit);
  }
}

function ending(): void {
  show(
    'result',
    `<div class="dialog ending"><h2>The war is over.</h2>
      <p>Absolutely.</p>
      <p>All ${B.CAMPAIGN_LEVELS} levels cleared. Endless mode is waiting if you want more.</p>
      <button class="big" data-endless>Endless</button>
      <button data-quit>Menu</button></div>`,
  );
  on('[data-endless]', () => start(1, 'endless'));
  on('[data-quit]', quit);
}

// ---- Events ----

function handle(e: GameEvent): void {
  stage.handle(e, game);
  if (attract) return;
  switch (e.type) {
    case 'gate':
      sound.gate(e.good);
      break;
    case 'weapon':
      sound.pickup();
      toast(e.source === 'upgrade' ? `Upgrade: ${weaponName(e.weapon)}` : `${weaponName(e.weapon)}!`, 'weapon');
      break;
    case 'explode':
      sound.explosion();
      buzz(40);
      break;
    case 'loss':
      sound.hit();
      buzz(25);
      break;
    case 'boss':
      if (e.what === 'appear') {
        sound.boss();
        toast(game.boss?.spec.name ?? 'Boss', 'boss');
      }
      if (e.what === 'phase') toast('The boss is enraged', 'boss');
      if (e.what === 'charge') toast('It charges!', 'boss');
      if (e.what === 'down') sound.explosion();
      break;
    default:
      break;
  }
}

// ---- Loop ----

let last = performance.now();
let acc = 0;
let tick = 0;
let endDelay = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const running = attract || screen === 'play';
  if (game && running) {
    // Steering: drags move the target point; arrow keys move it at the squad's own speed.
    const half = B.LANE_HALF - footprint(game.squad.n) / 2;
    const drag = input.takeDrag();
    if (!attract) {
      target += drag * B.LANE_WIDTH * 1.6 + input.keyAxis() * B.STEER_SPEED * dt;
      target = Math.max(-half, Math.min(half, target));
      if (target !== 0) hint.classList.remove('show');
    }
    acc += dt;
    while (acc >= B.TICK) {
      acc -= B.TICK;
      if (attract && tick++ % 6 === 0) botTarget = decide(game);
      step(game, attract ? botTarget : target);
      for (const e of game.events) handle(e);
      game.events.length = 0;
    }
    if ((game.phase === 'won' || game.phase === 'lost') && !ended) {
      ended = true;
      endDelay = game.phase === 'won' ? 1.4 : 1.1;
    }
    if (ended && endDelay > 0) {
      endDelay -= dt;
      if (endDelay <= 0) finish(game.phase === 'won');
    }
    if (!attract && !ended) sound.shot();
  } else {
    input.takeDrag();
    acc = 0;
  }
  if (game) {
    clock.value = now / 1000;
    const zoom = game.boss?.spec.kind === 'map' ? 1.2 : game.phase === 'boss' ? 1.08 : 1;
    renderer.follow(game.squad.x, stage.crowdDepth, zoom, dt, save.settings.reducedMotion);
    renderer.camera.updateMatrixWorld();
    stage.frame(game, running ? dt : 0);
    updateHud();
    renderer.render();
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p') {
    if (screen === 'play') pause();
    else if (screen === 'pause') show('play');
  }
});
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

// Offline play: only in production builds, so the dev server never serves stale code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => undefined));
}

applySettings();
show('loading', '<div class="dialog"><h2>Deploying…</h2></div>');
requestAnimationFrame(frame);
// The soldier models load before the first level; without them the built-in trooper runs.
await loadTroops();
startAttract();
menu();

const params = new URLSearchParams(location.search);
if (!save.seenIntro && !params.has('nointro')) {
  void showIntro(ui).then(() => {
    save.seenIntro = true;
    store(save);
  });
}

// For the headless playthrough: `?bot=N` starts level N and lets the bot steer.
const botLevel = params.get('bot');
// `__skip(d)` fast-forwards the running level with the bot steering, up to distance d (or the boss).
function skip(d: number): void {
  let k = 0;
  while (game.phase === 'run' && game.dist < d && k++ < 60 * 120) {
    if (k % 6 === 1) target = decide(game);
    step(game, target);
    for (const e of game.events) handle(e);
    game.events.length = 0;
  }
}
Object.assign(window, { __game: () => game, __screen: () => screen, __start: start, __skip: skip, __stats: () => stage.stats() });
if (botLevel !== null) {
  setTimeout(() => start(Number(botLevel) || 1, 'campaign'), 100);
  setInterval(() => {
    if (screen === 'play' && game) target = decide(game);
  }, 100);
}
