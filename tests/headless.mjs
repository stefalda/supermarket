// Harness headless: esegue il gioco con un DOM finto e verifica logica + assenza di errori.
import fs from 'node:fs';
import vm from 'node:vm';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HTML_PATH = (() => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const rel of ['../docs/index.html', '../index.html', './index.html']) {
    const p = path.resolve(here, rel);
    if (fs.existsSync(p)) return p;
  }
  throw new Error('index.html non trovato');
})();
const html = fs.readFileSync(HTML_PATH, 'utf8');
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) throw new Error('script non trovato');
const code = m[1];

/* ---------- DOM finto ---------- */
function makeCtx2d() {
  const grad = { addColorStop() {} };
  const t = {
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    measureText: () => ({ width: 10 }),
  };
  return new Proxy(t, {
    get(o, p) { if (p in o) return o[p]; return (...a) => { void a; }; },
    set(o, p, v) { o[p] = v; return true; },
  });
}

function makeEl(id) {
  const el = {
    id, _html: '', className: '', textContent: '', onclick: null, style: {},
    handlers: {},
    classList: {
      set: new Set(),
      toggle(c, v) { if (v) this.set.add(c); else this.set.delete(c); },
      add(c) { this.set.add(c); },
      remove() { this.set.delete(c); },
      contains(c) { return this.set.has(c); },
    },
    querySelector() { return null; },
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = v; },
  };
  return el;
}

function makeBtn(dir) {
  return {
    dataset: { dir },
    handlers: {},
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); },
    setPointerCapture() {},
  };
}
const padButtons = ['u', 'l', 'r', 'd'].map(makeBtn);

const els = new Map();
const canvas = {
  id: 'cv', width: 1000, height: 640, clientWidth: 1000, clientHeight: 640,
  getContext: () => makeCtx2d(),
  addEventListener() {},
  style: {},
};
function getEl(id) {
  if (id === 'cv') return canvas;
  if (!els.has(id)) els.set(id, makeEl(id));
  return els.get(id);
}

const winListeners = {};
const windowObj = {
  devicePixelRatio: 1, innerWidth: 1000, innerHeight: 640,
  screen: { orientation: { angle: 0 } },
  DeviceOrientationEvent: function DeviceOrientationEvent() {},
  matchMedia: () => ({ matches: false }),
  addEventListener(type, fn) { (winListeners[type] ||= []).push(fn); },
  removeEventListener(type, fn) {
    const arr = winListeners[type];
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  },
  __error: undefined,
};
const storage = new Map();
const localStorageObj = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
};

const bodyEl = {
  classList: {
    set: new Set(),
    add(c) { this.set.add(c); },
    contains(c) { return this.set.has(c); },
  },
};

let rafCb = null;
const ctx = vm.createContext({
  window: windowObj,
  document: {
    getElementById: getEl,
    querySelectorAll: (sel) => (sel === '#pad button' ? padButtons : []),
    body: bodyEl,
  },
  localStorage: localStorageObj,
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  setTimeout: () => 0,
  clearTimeout: () => {},
  console,
  Math, Date, JSON, Number, String, Array, Object, Boolean, Set, Map,
});

let clock = 0;
function step(n = 1, ms = 16.67) {
  for (let i = 0; i < n; i++) {
    clock += ms;
    const cb = rafCb;
    if (!cb) throw new Error('nessun requestAnimationFrame registrato');
    cb(clock);
  }
}

const results = [];
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  if (!cond) console.log('FAIL', name, extra);
}

/* ---------- boot ---------- */
let bootErr = null;
try { vm.runInContext(code, ctx, { filename: 'game.js' }); }
catch (e) { bootErr = e; }
check('boot senza errori', !bootErr, bootErr ? bootErr.stack : '');
if (bootErr) { console.log(bootErr.stack); process.exit(1); }

const game = windowObj.__game;
check('window.__game esposto', !!game);
check('mode iniziale = title', game.state.mode === 'title', 'mode=' + game.state.mode);

step(20);
check('20 frame in title senza errori', !windowObj.__error, String(windowObj.__error));

/* ---------- avvio partita ---------- */
getEl('btnStart').onclick();
check('click Inizia -> playing', game.state.mode === 'playing', 'mode=' + game.state.mode);
step(10);
const t0 = game.state.timeLeft;
step(60);
check('il timer scorre', game.state.timeLeft < t0, `${t0.toFixed(2)} -> ${game.state.timeLeft.toFixed(2)}`);

/* ---------- input movimento ---------- */
const G = () => game.state;
function keyDown(k) {
  const e = { key: k, preventDefault() {} };
  (winListeners['keydown'] || []).forEach((f) => f(e));
}
function keyUp(k) {
  const e = { key: k };
  (winListeners['keyup'] || []).forEach((f) => f(e));
}

const p = G().player;
const startCell = { x: p.cx, y: p.cy };
keyDown('ArrowRight');
step(60);
keyUp('ArrowRight');
step(5);
check('muove con ArrowRight', p.cx !== startCell.x || p.cy !== startCell.y,
  `da ${startCell.x},${startCell.y} a ${p.cx},${p.cy}`);
check('cella raggiunta camminabile', G().walk[p.cy][p.cx] === true,
  `walk=${G().walk[p.cy][p.cx]}`);

/* ---------- raccolta prodotto ---------- */
function teleportAndArrive(nx, ny) {
  const pl = G().player;
  pl.moving = true; pl.tx = nx; pl.ty = ny; pl.t = 0.999; pl.stagger = 0;
  step(2);
}
const item = G().items.find((i) => !i.done);
let adj = null;
for (const c of item.cells) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (G().walk[c.y + dy] && G().walk[c.y + dy][c.x + dx]) { adj = { x: c.x + dx, y: c.y + dy }; break; }
  }
  if (adj) break;
}
check('cella adiacente al prodotto trovata', !!adj, JSON.stringify(item.cells));
const scoreBefore = G().score;
teleportAndArrive(adj.x, adj.y);
check('prodotto raccolto per adiacenza', item.done === true);
check('punti prodotto +150', G().score === scoreBefore + 150, `score ${scoreBefore} -> ${G().score}`);

/* ---------- evento pollo ---------- */
function freeCellAwayFrom(pCells, minDist) {
  for (let y = 1; y < G().H - 1; y++) for (let x = 1; x < G().W - 1; x++) {
    if (!G().walk[y][x]) continue;
    const near = pCells.some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) <= minDist);
    if (!near) return { x, y };
  }
  return null;
}
const away = freeCellAwayFrom(G().pCells, 4);
G().player.moving = false; G().player.cx = away.x; G().player.cy = away.y;
G().player.tx = away.x; G().player.ty = away.y;
G().schedule.forEach((s) => { if (s.type === 'pollo') s.t = G().elapsed; });
step(3);
check('evento pollo partito', !!G().pollo, 'pollo=' + JSON.stringify(G().pollo));
check('runner pollo generati', G().npcs.filter((n) => n.kind === 'runner').length >= 4,
  'runner=' + G().npcs.filter((n) => n.kind === 'runner').length);
step(120);
const tPreReward = G().timeLeft, sPreReward = G().score;
const polloAdj = G().pCells.map((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })))
  .flat().find((c) => G().walk[c.y] && G().walk[c.y][c.x]);
teleportAndArrive(polloAdj.x, polloAdj.y);
check('bonus offerta pollo ritirato', G().pollo === null, 'pollo=' + JSON.stringify(G().pollo));
check('bonus pollo: +10s e +500', G().timeLeft >= tPreReward + 8 && G().score === sPreReward + 500,
  `t ${tPreReward.toFixed(1)}->${G().timeLeft.toFixed(1)} score ${sPreReward}->${G().score}`);

/* ---------- vittoria ---------- */
for (const it of G().items) {
  if (it.done) continue;
  const pl = G().player;
  let found = null;
  for (const c of it.cells) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (G().walk[c.y + dy] && G().walk[c.y + dy][c.x + dx]) { found = { x: c.x + dx, y: c.y + dy }; break; }
    }
    if (found) break;
  }
  teleportAndArrive(found.x, found.y);
}
check('tutti i prodotti raccolti', G().items.every((i) => i.done));
teleportAndArrive(G().goal.x, G().goal.y);
check('vittoria alla cassa', G().mode === 'win', 'mode=' + G().mode);
step(10);
check('schermata vittoria mostrata', getEl('screen').className === 'show');

/* ---------- evento rifornimento (livello 2) ---------- */
game.startLevel(1, true);
step(5);
G().schedule.forEach((s) => { if (s.type === 'pallet') s.t = G().elapsed; });
step(3);
check('evento rifornimento partito', !!G().pallet, 'pallet=' + JSON.stringify(G().pallet && G().pallet.phase));
const firstCrateCell = G().pallet ? G().pallet.run.cells[0] : null;
check('corsia del rifornimento valida', !!firstCrateCell && G().walk[firstCrateCell.y][firstCrateCell.x] === true);
step(240);
check('nessun errore durante il rifornimento', !windowObj.__error, String(windowObj.__error));

/* ---------- livello 2 e 3 ---------- */
for (const li of [1, 2]) {
  game.startLevel(li, true);
  check(`livello ${li + 1} avviato`, game.state.li === li && game.state.mode === 'playing');
  for (let i = 0; i < 8; i++) { keyDown(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'][i % 4]); step(30); }
  ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].forEach(keyUp);
  step(120);
  check(`livello ${li + 1} gira senza errori`, !windowObj.__error, String(windowObj.__error));
  check(`livello ${li + 1} ha ${game.state.items.length} prodotti`, game.state.items.length === game.state.level.items,
    `${game.state.items.length} vs ${game.state.level.items}`);
}

/* ---------- sconfitta ---------- */
game.startLevel(0, true);
step(5);
G().timeLeft = 0.05;
step(20);
check('sconfitta per tempo', G().mode === 'lose', 'mode=' + G().mode);

/* ---------- fuzz ---------- */
game.startLevel(0, true);
step(5);
const dirs = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'];
let fuzzErr = null;
try {
  for (let i = 0; i < 900; i++) {
    if (i % 7 === 0) keyDown(dirs[(Math.random() * dirs.length) | 0]);
    if (i % 23 === 0) { keyUp(dirs[(Math.random() * dirs.length) | 0]); }
    step(1);
    if (G().mode !== 'playing') { game.startLevel(0, true); }
  }
} catch (e) { fuzzErr = e; }
dirs.forEach((k) => keyUp(k));   // il fuzz lascia tasti premuti: ripulisco prima dei test successivi
step(2);
check('fuzz 900 frame senza eccezioni', !fuzzErr, fuzzErr ? fuzzErr.stack : '');
check('nessun window.__error', !windowObj.__error, String(windowObj.__error));

/* ---------- touch: d-pad ---------- */
game.startLevel(0, true);
step(3);
const padTest = (() => {
  const p0 = { x: G().player.cx, y: G().player.cy };
  const btn = padButtons[0]; // 'u'
  btn.handlers.pointerdown.forEach((f) => f({ preventDefault() {}, pointerId: 1 }));
  step(25);
  btn.handlers.pointerup.forEach((f) => f({ preventDefault() {}, pointerId: 1 }));
  step(8);
  const p1 = G().player;
  return { p0, p1: { x: p1.cx, y: p1.cy } };
})();
check('d-pad: il player si muove col tocco',
  padTest.p1.x !== padTest.p0.x || padTest.p1.y !== padTest.p0.y,
  JSON.stringify(padTest));
check('d-pad "su": la cella sale sullo schermo (cx+cy cala)',
  (padTest.p1.x + padTest.p1.y) < (padTest.p0.x + padTest.p0.y),
  JSON.stringify(padTest));
check('d-pad: il rilascio ferma il movimento',
  (() => { const a = { x: G().player.cx, y: G().player.cy }; step(20);
    return G().player.cx === a.x && G().player.cy === a.y; })(),
  `player ${G().player.cx},${G().player.cy}`);
check('body riceve la classe touch', bodyEl.classList.contains('touch'));

/* ---------- tilt: accelerometro ---------- */
game.startLevel(0, true);
step(3);
const tiltBtnEl = getEl('tiltBtn');
check('bottone tilt registrato', (tiltBtnEl.handlers.click || []).length === 1);
tiltBtnEl.handlers.click.forEach((f) => f());
check('listener deviceorientation attivo', (winListeners['deviceorientation'] || []).length === 1);

function fireOrient(beta, gamma) {
  (winListeners['deviceorientation'] || []).slice().forEach((f) => f({ beta, gamma }));
}
function tiltMove(beta, gamma) {
  const p0 = { x: G().player.cx, y: G().player.cy };
  fireOrient(beta, gamma);
  step(40);
  const p = G().player;
  return { d: (p.cx - p.cy) - (p0.x - p0.y), s: (p.cx + p.cy) - (p0.x + p0.y), from: p0, to: { x: p.cx, y: p.cy } };
}

fireOrient(90, 0);   // baseline (device in verticale)
step(2);
const tRight = tiltMove(90, 28);
check('tilt a destra: muove a destra', tRight.d > 0, JSON.stringify(tRight) + ' tilt=' + JSON.stringify(game.tilt));
fireOrient(90, 0); step(2);
const tUp = tiltMove(58, 0);   // top del device inclinato in avanti
check('tilt in avanti: muove in alto', tUp.s < 0, JSON.stringify(tUp));
fireOrient(90, 0); step(2);
const tNone = tiltMove(92, 3); // sotto la soglia: nessun movimento
check('tilt sotto soglia: fermo', tNone.d === 0 && tNone.s === 0, JSON.stringify(tNone));

/* rotazione schermo: in landscape gli assi ruotano */
windowObj.screen.orientation.angle = 90;
tiltBtnEl.handlers.click.forEach((f) => f());   // off (azzera base)
tiltBtnEl.handlers.click.forEach((f) => f());   // on
fireOrient(90, 0); step(2);                     // nuova baseline in landscape
const tLand = tiltMove(90, -28);                // stesso tilt, schermo ruotato
check('tilt in landscape: gli assi sono ruotati', tLand.s < 0 || tLand.d > 0, JSON.stringify(tLand));
windowObj.screen.orientation.angle = 0;
tiltBtnEl.handlers.click.forEach((f) => f());   // spegne
check('tilt spento: listener rimosso', (winListeners['deviceorientation'] || []).length === 0);

/* ---------- report ---------- */
const failed = results.filter((r) => !r.ok);
for (const r of results) console.log((r.ok ? 'ok  ' : 'FAIL') + '  ' + r.name + (r.ok ? '' : '  ' + r.extra));
console.log(`\n${results.length - failed.length}/${results.length} check superati`);
process.exit(failed.length ? 1 : 0);
